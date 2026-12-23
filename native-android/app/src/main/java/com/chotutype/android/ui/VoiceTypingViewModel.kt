package com.chotutype.android.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.chotutype.android.speech.PunctuationFormatter
import com.chotutype.android.speech.SpeechTranscriber
import com.chotutype.android.speech.TranscriptCallbacks
import com.chotutype.android.tts.ChotuTtsEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class VoiceTypingUiState(
    val finalText: String = "",
    val interimText: String = "",
    val isListening: Boolean = false,
    val micLevel: Float = 0f,
    val autoPunctuation: Boolean = true,
    val autoReadback: Boolean = false,
    val chotuStatus: String = "Chotu-TTS assets ready to load",
    val errorMessage: String? = null
)

class VoiceTypingViewModel(app: Application) : AndroidViewModel(app) {
    private val _uiState = MutableStateFlow(VoiceTypingUiState())
    val uiState: StateFlow<VoiceTypingUiState> = _uiState.asStateFlow()

    private val ttsEngine = ChotuTtsEngine(app.applicationContext)

    private val transcriber = SpeechTranscriber(
        context = app.applicationContext,
        callbacks = TranscriptCallbacks(
            onPartial = { interim ->
                _uiState.update { it.copy(interimText = interim, errorMessage = null) }
            },
            onFinal = { utterance ->
                _uiState.update { state ->
                    val formatted = PunctuationFormatter.format(utterance, state.autoPunctuation)
                    val joined = if (state.finalText.isBlank()) {
                        formatted
                    } else {
                        "${state.finalText.trimEnd()} $formatted"
                    }
                    state.copy(finalText = joined, interimText = "", errorMessage = null)
                }
            },
            onRmsChanged = { level ->
                _uiState.update { it.copy(micLevel = level) }
            },
            onError = { err ->
                _uiState.update { it.copy(isListening = false, errorMessage = err) }
            }
        )
    )

    init {
        viewModelScope.launch {
            ttsEngine.initialize()
                .onSuccess { info ->
                    _uiState.update { it.copy(chotuStatus = info) }
                }
                .onFailure {
                    _uiState.update {
                        it.copy(
                            chotuStatus = "Copy Chotu-TTS ONNX + voices/*.bin into assets/chotu/ to enable offline readback."
                        )
                    }
                }
        }
    }

    fun toggleListening() {
        val listening = _uiState.value.isListening
        if (listening) {
            transcriber.stop()
            _uiState.update { it.copy(isListening = false, interimText = "", micLevel = 0f) }
        } else {
            _uiState.update { it.copy(isListening = true, errorMessage = null) }
            transcriber.start()
        }
    }

    fun updateText(newValue: String) {
        _uiState.update { it.copy(finalText = newValue) }
    }

    fun toggleAutoPunctuation() {
        _uiState.update { it.copy(autoPunctuation = !it.autoPunctuation) }
    }

    fun clearTranscript() {
        _uiState.update { it.copy(finalText = "", interimText = "", errorMessage = null) }
    }

    override fun onCleared() {
        transcriber.release()
        ttsEngine.release()
        super.onCleared()
    }
}
