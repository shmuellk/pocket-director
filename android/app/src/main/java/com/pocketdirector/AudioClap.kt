package com.pocketdirector

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

internal data class AudioAnalysis(val clapMs: Long?, val waveform: DoubleArray)

private const val BUCKET_US = 10_000L
private const val MAX_WAVEFORM_BARS = 512

/** Analyze the initial 15 seconds in 10 ms buckets and the full track at timeline resolution. */
private class PeakCollector(durationMs: Long) {
    private val durationUs = durationMs * 1_000L
    private val onsetPeaks = DoubleArray(1500)
    private val bars = DoubleArray(minOf(MAX_WAVEFORM_BARS.toLong(), durationMs / 10 + 1).toInt())

    fun collect(buffer: ByteBuffer, startUs: Long, rate: Int, channels: Int, encoding: Int) {
        val floatingPoint = encoding == AudioFormat.ENCODING_PCM_FLOAT
        val bytesPerFrame = channels * (if (floatingPoint) 4 else 2)
        var frame = 0L
        while (buffer.remaining() >= bytesPerFrame) {
            val timeUs = startUs + frame * 1_000_000L / rate
            frame++
            var amplitude = 0.0
            repeat(channels) {
                val sample = if (floatingPoint) buffer.float.toDouble() else buffer.short / 32768.0
                amplitude = maxOf(amplitude, abs(sample))
            }
            if (timeUs !in 0 until durationUs) continue
            val bar = (timeUs * bars.size / durationUs).toInt()
            bars[bar] = maxOf(bars[bar], amplitude)
            val bucket = (timeUs / BUCKET_US).toInt()
            if (bucket in onsetPeaks.indices) {
                onsetPeaks[bucket] = maxOf(onsetPeaks[bucket], amplitude)
            }
        }
    }

    fun result(): AudioAnalysis {
        var bestScore = 0.1
        var clapMs: Long? = null
        for (i in 2 until onsetPeaks.size - 10) {
            if (onsetPeaks[i] <= 0.13) continue
            val before = (maxOf(0, i - 10) until i).map { onsetPeaks[it] }.average()
            val after = (i + 5..i + 10).map { onsetPeaks[it] }.average()
            val score = onsetPeaks[i] - maxOf(before * 2.0, after * 1.4)
            if (score > bestScore) {
                bestScore = score
                clapMs = i * BUCKET_US / 1_000L
            }
        }
        val highest = bars.maxOrNull() ?: 0.0
        if (highest > 0) {
            for (index in bars.indices) bars[index] /= highest
        }
        return AudioAnalysis(clapMs, bars)
    }
}

internal fun analyzeAudio(context: Context, uri: Uri, durationMs: Long): AudioAnalysis? {
    val extractor = MediaExtractor()
    var decoder: MediaCodec? = null
    try {
        extractor.setDataSource(context, uri, null)
        val track = (0 until extractor.trackCount).firstOrNull {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        } ?: return null
        extractor.selectTrack(track)
        val inputFormat = extractor.getTrackFormat(track)
        val codec = MediaCodec.createDecoderByType(requireNotNull(inputFormat.getString(MediaFormat.KEY_MIME)))
        decoder = codec
        codec.configure(inputFormat, null, null, 0)
        codec.start()
        val peaks = PeakCollector(durationMs)
        val info = MediaCodec.BufferInfo()
        var inputEnded = false
        var rate = inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        var channels = inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        var encoding = AudioFormat.ENCODING_PCM_16BIT
        while (!Thread.currentThread().isInterrupted) {
            if (!inputEnded) {
                val index = codec.dequeueInputBuffer(10_000)
                if (index >= 0) {
                    // A priming packet can have a negative timestamp. Only an exhausted track signals EOS.
                    val timeUs = extractor.sampleTime
                    val size = extractor.readSampleData(requireNotNull(codec.getInputBuffer(index)), 0)
                    inputEnded = size < 0
                    if (inputEnded) {
                        codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    } else {
                        codec.queueInputBuffer(index, 0, size, timeUs, 0)
                        extractor.advance()
                    }
                }
            }
            val index = codec.dequeueOutputBuffer(info, 10_000)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val format = codec.outputFormat
                rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                    encoding = format.getInteger(MediaFormat.KEY_PCM_ENCODING)
                }
                if (encoding != AudioFormat.ENCODING_PCM_16BIT && encoding != AudioFormat.ENCODING_PCM_FLOAT) return null
            }
            if (index >= 0) {
                if (info.size > 0) {
                    val buffer = requireNotNull(codec.getOutputBuffer(index)).order(ByteOrder.nativeOrder())
                    buffer.position(info.offset)
                    buffer.limit(info.offset + info.size)
                    peaks.collect(buffer, info.presentationTimeUs, rate, channels, encoding)
                }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
            }
        }
        return peaks.result()
    } finally {
        decoder?.release()
        extractor.release()
    }
}
