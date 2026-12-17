package com.pocketdirector

import android.app.Activity
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import androidx.media3.common.MimeTypes
import androidx.media3.transformer.Composition
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

private const val PICK_VIDEO = 6722
private const val TAG = "DirectorMedia"
private const val DEMO_FRAME_COUNT = 16
// Use new paths so existing drafts still read their original files from filesDir.
private val demoNames = listOf("Ramp-A-Wide.mp4", "Ramp-B-Low.mp4")

class DirectorMedia(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private data class ActiveExport(val transformer: Transformer, val output: File)

    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var picker: Promise? = null
    private var exporting = false
    private var activeExport: ActiveExport? = null
    // Only the two bundled videos are immutable. Documents always get fresh metadata.
    private val demoCache = mutableMapOf<String, WritableMap>()

    private val listener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != PICK_VIDEO) return
            val promise = picker ?: return
            picker = null
            val uri = data?.data
            if (resultCode != Activity.RESULT_OK || uri == null) {
                promise.resolve(null)
                return
            }
            load(promise) {
                try {
                    context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (e: SecurityException) {
                    // A provider can grant access only for this session. Reopening will check it again.
                    Log.w(TAG, "Provider did not grant persistent access", e)
                }
                inspect(uri)
            }
        }
    }

    init {
        context.addActivityEventListener(listener)
    }

    override fun getName() = TAG

    override fun invalidate() {
        main.post {
            val job = activeExport ?: return@post
            activeExport = null
            exporting = false
            try {
                job.transformer.cancel()
            } catch (e: Exception) {
                Log.w(TAG, "Unable to cancel export during teardown", e)
            } finally {
                job.output.delete()
            }
        }
        super.invalidate()
    }

    @ReactMethod
    fun pick(promise: Promise) {
        main.post {
            try {
                val activity = context.currentActivity ?: error("No active screen")
                check(picker == null) { "Picker is already open" }
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .setType("video/*")
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                activity.startActivityForResult(intent, PICK_VIDEO)
                picker = promise
            } catch (e: Exception) {
                promise.reject("PICK", e)
            }
        }
    }

    @ReactMethod
    fun restore(uri: String, promise: Promise) {
        load(promise) {
            val source = Uri.parse(uri)
            val demoName = demoNames.find { source == Uri.fromFile(File(context.filesDir, it)) }
            if (demoName != null) demoClip(demoName) else inspect(source)
        }
    }

    @ReactMethod
    fun demo(promise: Promise) {
        load(promise) {
            val clips = Arguments.createArray()
            for (name in demoNames) clips.pushMap(demoClip(name))
            clips
        }
    }

    private fun demoClip(name: String): WritableMap {
        val file = File(context.filesDir, name)
        if (!file.exists()) {
            val temp = File.createTempFile("demo-", ".mp4", context.filesDir)
            try {
                context.assets.open(name).use { source ->
                    temp.outputStream().use { source.copyTo(it) }
                }
                check(temp.renameTo(file)) { "Cannot store demo clip" }
            } finally {
                temp.delete()
            }
        }
        // The bridge consumes the returned map, so retain the original on the media worker.
        return demoCache.getOrPut(name) {
            val key = "${file.nameWithoutExtension}-${file.length()}-${file.lastModified()}"
            inspect(Uri.fromFile(file), File(context.cacheDir, "demo-frames-v1/$key"))
        }.copy()
    }

    private fun load(promise: Promise, operation: () -> Any) {
        worker.execute {
            try {
                promise.resolve(operation())
            } catch (e: Exception) {
                promise.reject("IMPORT", e)
            }
        }
    }

    // Android may reclaim individual files. Never let a cache miss block the editor.
    private fun readFrame(file: File): ByteArray? {
        if (!file.isFile) return null
        return try {
            file.readBytes().takeIf { bytes ->
                // A JPEG interrupted during a write is missing its end marker.
                bytes.size >= 4 && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() &&
                    bytes[bytes.lastIndex - 1] == 0xff.toByte() && bytes.last() == 0xd9.toByte()
            }
        } catch (_: IOException) {
            null
        }
    }

    private fun sampleThumbnails(
        meta: MediaMetadataRetriever,
        durationMs: Long,
        frameDir: File?
    ): WritableArray {
        val demo = frameDir != null
        val frames = if (demo) DEMO_FRAME_COUNT else (durationMs / 700).toInt().coerceIn(8, 20)
        val width = if (demo) 256 else 224
        val quality = if (demo) 85 else 72
        val thumbnails = Arguments.createArray()
        val out = ByteArrayOutputStream()
        frameDir?.mkdirs()
        var hits = 0
        for (i in 0 until frames) {
            val target = frameDir?.let { File(it, "$i.jpg") }
            var jpeg = target?.let(::readFrame)
            if (jpeg == null) {
                val timeUs = (2 * i + 1) * durationMs * 500 / frames
                val bitmap = meta.getScaledFrameAtTime(
                    timeUs, MediaMetadataRetriever.OPTION_CLOSEST, width, 144
                ) ?: continue
                out.reset()
                try {
                    if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)) continue
                } finally {
                    bitmap.recycle()
                }
                jpeg = out.toByteArray()
                try {
                    target?.writeBytes(jpeg)
                } catch (_: IOException) {
                    // Keep the in-memory preview usable even when the cache is full.
                }
            } else {
                hits++
            }
            thumbnails.pushString("data:image/jpeg;base64," + Base64.encodeToString(jpeg, Base64.NO_WRAP))
        }
        if (demo) Log.d(TAG, "Demo thumbnails: ${thumbnails.size()} loaded, $hits cached")
        return thumbnails
    }

    private fun inspect(uri: Uri, frameDir: File? = null): WritableMap {
        val meta = MediaMetadataRetriever()
        try {
            meta.setDataSource(context, uri)
            check(meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes") {
                "Missing video track"
            }
            val duration = requireNotNull(meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)).toLong()
            require(duration > 0)
            val count = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toDoubleOrNull()
            val fps = count?.let { it * 1000 / duration }?.takeIf { it in 1.0..240.0 } ?: 30.0
            val thumbnails = sampleThumbnails(meta, duration, frameDir)
            val hasAudio = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
            val analysis = if (hasAudio) {
                runCatching { analyzeAudio(context, uri, duration) }
                    .onFailure { Log.w(TAG, "Audio analysis unavailable", it) }.getOrNull()
            } else null
            val waveform = Arguments.createArray()
            analysis?.waveform?.forEach { waveform.pushDouble(it) }
            val width = requireNotNull(meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)).toInt()
            val height = requireNotNull(meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)).toInt()
            val rotation = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            val rotated = rotation % 180 != 0
            return Arguments.createMap().apply {
                putString("uri", uri.toString())
                putDouble("duration", duration.toDouble())
                putDouble("fps", fps)
                putArray("thumbnails", thumbnails)
                putArray("waveform", waveform)
                putBoolean("hasAudio", hasAudio)
                putInt("width", if (rotated) height else width)
                putInt("height", if (rotated) width else height)
                val clap = analysis?.clapMs
                if (clap == null) putNull("clap") else putDouble("clap", clap.toDouble())
            }
        } finally {
            meta.release()
        }
    }

    @ReactMethod
    fun share(uri: String, promise: Promise) {
        main.post {
            try {
                val activity = context.currentActivity ?: error("No active screen")
                val stream = Uri.parse(uri)
                require(stream.scheme == "content")
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "video/mp4"
                    putExtra(Intent.EXTRA_STREAM, stream)
                    clipData = ClipData.newRawUri("Pocket Director", stream)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(send, null))
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("SHARE", e)
            }
        }
    }

    @ReactMethod
    fun exportProgress(promise: Promise) {
        // Media3 requires the same looper used to build and start the transformer.
        main.post {
            val holder = ProgressHolder()
            val state = activeExport?.transformer?.getProgress(holder)
            promise.resolve(
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress.coerceIn(0, 100)
                else null
            )
        }
    }

    @ReactMethod
    fun exportClip(options: ReadableMap, promise: Promise) {
        main.post {
            if (exporting) {
                promise.reject("BUSY", "Export in progress")
                return@post
            }
            exporting = true
            var temp: File? = null
            try {
                val composition = buildComposition(options)
                val file = File.createTempFile("director-", ".mp4", context.cacheDir)
                temp = file
                val transformer = Transformer.Builder(context)
                    .setVideoMimeType(MimeTypes.VIDEO_H264)
                    .setAudioMimeType(MimeTypes.AUDIO_AAC)
                    .setPortraitEncodingEnabled(true)
                    .addListener(exportListener(file, promise))
                    .build()
                activeExport = ActiveExport(transformer, file)
                transformer.start(composition, file.absolutePath)
            } catch (e: Exception) {
                activeExport = null
                temp?.delete()
                exporting = false
                promise.reject("EXPORT", e)
            }
        }
    }

    private fun exportListener(file: File, promise: Promise) = object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
            if (activeExport?.output !== file) return
            activeExport = null
            worker.execute {
                val saved = runCatching { saveToGallery(file).toString() }
                file.delete()
                main.post {
                    exporting = false
                    saved.onSuccess { promise.resolve(it) }.onFailure { promise.reject("SAVE", it) }
                }
            }
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
            if (activeExport?.output !== file) return
            activeExport = null
            file.delete()
            exporting = false
            promise.reject("EXPORT", exportException)
        }
    }

    private fun saveToGallery(file: File): Uri {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, "PocketDirector-" + System.currentTimeMillis() + ".mp4")
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/PocketDirector")
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: error("Gallery unavailable")
        try {
            val output = resolver.openOutputStream(uri) ?: error("Cannot save clip")
            output.use { dest -> file.inputStream().use { it.copyTo(dest) } }
            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            check(resolver.update(uri, values, null, null) == 1)
            return uri
        } catch (e: Exception) {
            resolver.delete(uri, null, null)
            throw e
        }
    }
}
