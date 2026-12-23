package com.chotutype.android.speech

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class TranscriptCallbacks(
    val onPartial: (String) -> Unit,
    val onFinal: (String) -> Unit,
    val onRmsChanged: (Float) -> Unit,
    val onError: (String) -> Unit
)

/**
 * Streams live speech-to-text using Android's SpeechRecognizer.
 * Note: Chotu-TTS is a Text-to-Speech (ONNX) engine for readback,
 * so SpeechRecognizer handles typing as you speak.
 */
class SpeechTranscriber(
    private val context: Context,
    private val languageTag: String = "en-US",
    private val continuous: Boolean = true,
    private val callbacks: TranscriptCallbacks
) {
    private var recognizer: SpeechRecognizer? = null
    private var shouldContinue = false

    private val _isListening = MutableStateFlow(false)
    val isListening: StateFlow<Boolean> = _isListening.asStateFlow()

    fun start() {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            callbacks.onError("Speech recognition service is unavailable on this device.")
            return
        }
        shouldContinue = true
        ensureRecognizer()
        startListeningInternal()
    }

    fun stop() {
        shouldContinue = false
        _isListening.value = false
        callbacks.onRmsChanged(0f)
        recognizer?.stopListening()
        recognizer?.cancel()
    }

    fun release() {
        stop()
        recognizer?.destroy()
        recognizer = null
    }

    private fun ensureRecognizer() {
        if (recognizer != null) return
        recognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    _isListening.value = true
                }

                override fun onBeginningOfSpeech() = Unit

                override fun onRmsChanged(rmsdB: Float) {
                    val normalized = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                    callbacks.onRmsChanged(normalized)
                }

                override fun onBufferReceived(buffer: ByteArray?) = Unit

                override fun onEndOfSpeech() {
                    callbacks.onRmsChanged(0f)
                }

                override fun onError(error: Int) {
                    if (shouldContinue && continuous &&
                        (error == SpeechRecognizer.ERROR_NO_MATCH ||
                            error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
                    ) {
                        startListeningInternal()
                        return
                    }
                    _isListening.value = false
                    callbacks.onError(readableError(error))
                }

                override fun onResults(results: Bundle?) {
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        .orEmpty()
                        .trim()

                    if (text.isNotEmpty()) {
                        callbacks.onFinal(text)
                    } else {
                        callbacks.onPartial("")
                    }

                    if (shouldContinue && continuous) {
                        startListeningInternal()
                    } else {
                        _isListening.value = false
                    }
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val interim = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        .orEmpty()
                    callbacks.onPartial(interim)
                }

                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
        }
    }

    private fun startListeningInternal() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            )
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        recognizer?.startListening(intent)
    }

    private fun readableError(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_AUDIO -> "Audio recording error."
        SpeechRecognizer.ERROR_CLIENT -> "Speech client stopped."
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required."
        SpeechRecognizer.ERROR_NETWORK -> "Network error during recognition."
        SpeechRecognizer.ERROR_NO_MATCH -> "No speech recognized."
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer is busy."
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Listening timed out."
        else -> "Speech recognition error ($code)."
    }
}
