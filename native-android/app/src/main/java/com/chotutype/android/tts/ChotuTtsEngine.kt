package com.chotutype.android.tts

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.FloatBuffer
import java.nio.LongBuffer

/**
 * On-device Chotu-TTS runner backed by ONNX Runtime Android.
 *
 * Expected asset layout (copied from https://github.com/zhu-j-faceonlive/Chotu-TTS):
 *   app/src/main/assets/chotu/chotu_tts_int8_all.onnx
 *   app/src/main/assets/chotu/voices/ (speaker vector .bin files)
 *
 * Run scripts/inspect_chotu_onnx.py against your cloned graph to confirm the exact
 * input/output tensor names if upstream revises the graph signature.
 */
class ChotuTtsEngine(
    private val context: Context,
    private val modelAssetPath: String = "chotu/chotu_tts_int8_all.onnx"
) {
    companion object {
        const val SAMPLE_RATE = 24000
        const val STREAM_CHUNK_SAMPLES = 2048
    }

    private var ortEnv: OrtEnvironment? = null
    private var session: OrtSession? = null
    private var activeVoiceVector: FloatArray? = null
    private var audioTrack: AudioTrack? = null

    val isReady: Boolean
        get() = session != null

    suspend fun initialize(
        primary: ChotuVoice = ChotuVoice.DEFAULT_PRIMARY,
        secondary: ChotuVoice = ChotuVoice.DEFAULT_SECONDARY,
        blendRatio: Float = ChotuVoice.DEFAULT_BLEND_RATIO
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val env = OrtEnvironment.getEnvironment()
            ortEnv = env

            val modelFile = copyAssetIfNeeded(modelAssetPath)
            val opts = OrtSession.SessionOptions().apply {
                setIntraOpNumThreads(1) // Chotu-TTS runs ~100x RT on a single CPU core
                setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
            }
            session = env.createSession(modelFile.absolutePath, opts)

            val vecA = ChotuVoiceLoader.loadVector(context, primary)
            val vecB = ChotuVoiceLoader.loadVector(context, secondary)
            activeVoiceVector = ChotuVoiceLoader.blend(vecA, vecB, blendRatio)

            val inputs = session!!.inputNames.joinToString(", ")
            val outputs = session!!.outputNames.joinToString(", ")
            "Loaded $modelAssetPath | inputs=[$inputs] | outputs=[$outputs]"
        }
    }

    /**
     * Synthesizes phoneme token IDs and streams 24 kHz mono float32 PCM to AudioTrack.
     * Wire your G2P tokenizer (matching chotu_tts.py / misaki[en] vocab) to produce [tokenIds].
     */
    suspend fun speakTokens(tokenIds: LongArray) = withContext(Dispatchers.IO) {
        val env = ortEnv ?: error("ChotuTtsEngine is not initialized.")
        val ortSession = session ?: error("ONNX session is not ready.")
        val speaker = activeVoiceVector ?: error("Voice vector is not loaded.")

        val inputs = mutableMapOf<String, OnnxTensor>()
        val created = mutableListOf<OnnxTensor>()

        try {
            val inputNames = ortSession.inputNames
            val tokenKey = inputNames.firstOrNull { it.contains("token", true) || it.contains("id", true) }
                ?: inputNames.first()
            val tokenTensor = OnnxTensor.createTensor(
                env,
                LongBuffer.wrap(tokenIds),
                longArrayOf(1L, tokenIds.size.toLong())
            )
            inputs[tokenKey] = tokenTensor
            created += tokenTensor

            val styleKey = inputNames.firstOrNull {
                it.contains("style", true) || it.contains("voice", true) || it.contains("speaker", true)
            }
            if (styleKey != null) {
                val styleTensor = OnnxTensor.createTensor(
                    env,
                    FloatBuffer.wrap(speaker),
                    longArrayOf(1L, speaker.size.toLong())
                )
                inputs[styleKey] = styleTensor
                created += styleTensor
            }

            // Initialize remaining stateful cache inputs with zero tensors if present
            for ((name, info) in ortSession.inputInfo) {
                if (inputs.containsKey(name)) continue
                val tensorInfo = info.info as? ai.onnxruntime.TensorInfo ?: continue
                val shape = tensorInfo.shape.map { if (it <= 0L) 1L else it }.toLongArray()
                val total = shape.fold(1L) { acc, d -> acc * d }.toInt()
                val zeros = OnnxTensor.createTensor(
                    env,
                    FloatBuffer.wrap(FloatArray(total)),
                    shape
                )
                inputs[name] = zeros
                created += zeros
            }

            ortSession.run(inputs).use { result ->
                val audioOutput = result[0].value
                val pcm: FloatArray = when (audioOutput) {
                    is FloatArray -> audioOutput
                    is Array<*> -> flattenFloatArray(audioOutput)
                    else -> error("Unexpected ONNX audio output type: ${audioOutput?.javaClass}")
                }
                playFloatPcm(pcm)
            }
        } finally {
            created.forEach { it.close() }
        }
    }

    private fun playFloatPcm(samples: FloatArray) {
        val minBuf = AudioTrack.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_FLOAT
        )
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                    .setSampleRate(SAMPLE_RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(maxOf(minBuf, STREAM_CHUNK_SAMPLES * 4))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()

        audioTrack?.release()
        audioTrack = track
        track.play()

        var offset = 0
        while (offset < samples.size) {
            val count = minOf(STREAM_CHUNK_SAMPLES, samples.size - offset)
            track.write(samples, offset, count, AudioTrack.WRITE_BLOCKING)
            offset += count
        }
        track.stop()
    }

    private fun copyAssetIfNeeded(assetPath: String): File {
        val outFile = File(context.filesDir, assetPath)
        if (!outFile.exists()) {
            outFile.parentFile?.mkdirs()
            context.assets.open(assetPath).use { input ->
                outFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
        }
        return outFile
    }

    private fun flattenFloatArray(nested: Array<*>): FloatArray {
        val collected = ArrayList<Float>()
        fun walk(node: Any?) {
            when (node) {
                is FloatArray -> node.forEach { collected.add(it) }
                is Array<*> -> node.forEach(::walk)
            }
        }
        walk(nested)
        return collected.toFloatArray()
    }

    fun release() {
        audioTrack?.release()
        audioTrack = null
        session?.close()
        session = null
        activeVoiceVector = null
    }
}
