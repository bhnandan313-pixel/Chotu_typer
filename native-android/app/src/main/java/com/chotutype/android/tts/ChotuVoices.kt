package com.chotutype.android.tts

import android.content.Context
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Built-in voices from zhu-j-faceonlive/Chotu-TTS v0.3.
 * Each .bin file holds 224 little-endian float32 values (896 bytes).
 */
enum class ChotuVoice(
    val id: String,
    val displayName: String,
    val accent: String,
    val assetPath: String
) {
    AF_HEART(
        id = "af_heart",
        displayName = "Heart",
        accent = "US English",
        assetPath = "chotu/voices/af_heart.bin"
    ),
    AF_BELLA(
        id = "af_bella",
        displayName = "Bella",
        accent = "US English",
        assetPath = "chotu/voices/af_bella.bin"
    ),
    AF_NICOLE(
        id = "af_nicole",
        displayName = "Nicole",
        accent = "US English",
        assetPath = "chotu/voices/af_nicole.bin"
    ),
    AM_MICHAEL(
        id = "am_michael",
        displayName = "Michael",
        accent = "US English",
        assetPath = "chotu/voices/am_michael.bin"
    ),
    AM_ADAM(
        id = "am_adam",
        displayName = "Adam",
        accent = "US English",
        assetPath = "chotu/voices/am_adam.bin"
    ),
    AM_FENRIR(
        id = "am_fenrir",
        displayName = "Fenrir",
        accent = "US English",
        assetPath = "chotu/voices/am_fenrir.bin"
    ),
    BF_EMMA(
        id = "bf_emma",
        displayName = "Emma",
        accent = "UK English",
        assetPath = "chotu/voices/bf_emma.bin"
    ),
    BM_LEWIS(
        id = "bm_lewis",
        displayName = "Lewis",
        accent = "UK English",
        assetPath = "chotu/voices/bm_lewis.bin"
    );

    companion object {
        const val VECTOR_DIMS = 224
        const val VECTOR_BYTES = VECTOR_DIMS * 4

        val DEFAULT_PRIMARY = AF_HEART
        val DEFAULT_SECONDARY = AM_MICHAEL
        const val DEFAULT_BLEND_RATIO = 0.2f // 80% Heart + 20% Michael
    }
}

object ChotuVoiceLoader {
    fun loadVector(context: Context, voice: ChotuVoice): FloatArray {
        val bytes = context.assets.open(voice.assetPath).use { it.readBytes() }
        require(bytes.size == ChotuVoice.VECTOR_BYTES) {
            "Expected ${ChotuVoice.VECTOR_BYTES} bytes for ${voice.id}, got ${bytes.size}"
        }
        val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        return FloatArray(ChotuVoice.VECTOR_DIMS) { buffer.float }
    }

    /**
     * Linearly blends two Chotu-TTS speaker embeddings in their shared 224-d space.
     * blendRatio = 0f -> 100% primary, 1f -> 100% secondary.
     */
    fun blend(
        primary: FloatArray,
        secondary: FloatArray,
        blendRatio: Float = ChotuVoice.DEFAULT_BLEND_RATIO
    ): FloatArray {
        val t = blendRatio.coerceIn(0f, 1f)
        val inv = 1f - t
        return FloatArray(ChotuVoice.VECTOR_DIMS) { i ->
            primary[i] * inv + secondary[i] * t
        }
    }
}
