package com.pocketdirector

import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import com.facebook.react.bridge.ReadableMap
import kotlin.math.roundToLong

private data class Source(val uri: Uri, val offsetUs: Long) {
    fun clip(startUs: Long, endUs: Long): EditedMediaItem.Builder {
        val clipping = MediaItem.ClippingConfiguration.Builder()
            .setStartPositionUs(offsetUs + startUs)
            .setEndPositionUs(offsetUs + endUs)
            .build()
        val item = MediaItem.Builder().setUri(uri).setClippingConfiguration(clipping).build()
        return EditedMediaItem.Builder(item)
    }
}

private fun ReadableMap.micros(key: String): Long {
    val millis = getDouble(key)
    require(millis.isFinite() && millis >= 0 && millis < Long.MAX_VALUE / 2000.0) {
        "Invalid time for $key"
    }
    return (millis * 1000).roundToLong()
}

private fun outputSize(options: ReadableMap, aspect: String): Pair<Int, Int> {
    val resolution = options.getInt("resolution")
    require(resolution == 720 || resolution == 1080)
    val wide = resolution * 16 / 9
    return when (aspect) {
        "16:9" -> wide to resolution
        "9:16" -> resolution to wide
        "1:1" -> resolution to resolution
        "source" -> {
            val w = options.getInt("width")
            val h = options.getInt("height")
            require(w > 0 && h > 0)
            val scale = minOf(wide.toDouble() / maxOf(w, h), resolution.toDouble() / minOf(w, h))
            fun even(pixels: Int) = maxOf(2, (pixels * scale / 2).toInt() * 2)
            even(w) to even(h)
        }
        else -> error("Unknown aspect ratio")
    }
}

/** All cuts and trims are absolute on a common clock. Add the chosen source offset once per item. */
internal fun buildComposition(options: ReadableMap): Composition {
    val a = Source(Uri.parse(requireNotNull(options.getString("a"))), options.micros("startA"))
    val b = Source(Uri.parse(requireNotNull(options.getString("b"))), options.micros("startB"))
    fun source(angle: String?) = when (angle) {
        "A" -> a
        "B" -> b
        else -> error("Invalid source angle")
    }

    val start = options.micros("trimStart")
    val end = options.micros("trimEnd")
    require(end > start)
    val aspect = requireNotNull(options.getString("aspect"))
    val (width, height) = outputSize(options, aspect)
    val layout = if (aspect == "source") Presentation.LAYOUT_SCALE_TO_FIT
        else Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
    val segments = requireNotNull(options.getArray("segments"))
    val video = EditedMediaItemSequence.Builder()
    var cursor = start
    for (i in 0 until segments.size()) {
        val segment = requireNotNull(segments.getMap(i))
        val next = segment.micros("end")
        require(segment.micros("start") == cursor && next > cursor && next <= end) {
            "Video segments must cover the trimmed timeline without gaps or overlaps"
        }
        val framing = Presentation.createForWidthAndHeight(width, height, layout)
        val clip = source(segment.getString("angle")).clip(cursor, next)
            .setRemoveAudio(true)
            .setEffects(Effects(emptyList(), listOf(framing)))
            .build()
        video.addItem(clip)
        cursor = next
    }
    require(cursor == end) { "Incomplete video sequence" }
    val composition = mutableListOf(video.build())

    // Keep a single uninterrupted recording through all camera changes.
    val audio = options.getString("audio")
    if (audio != "") {
        val clip = source(audio).clip(start, end).setRemoveVideo(true).build()
        composition.add(EditedMediaItemSequence.Builder(clip).build())
    }
    return Composition.Builder(composition).build()
}
