package com.chotutype.android.ime

import android.inputmethodservice.InputMethodService
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.chotutype.android.speech.PunctuationFormatter
import com.chotutype.android.speech.SpeechTranscriber
import com.chotutype.android.speech.TranscriptCallbacks

/**
 * System-wide voice typing keyboard.
 * Enable in: Settings -> System -> Keyboard -> On-screen keyboard -> ChotuType Voice Keyboard.
 */
class VoiceKeyboardService : InputMethodService() {
    private var transcriber: SpeechTranscriber? = null
    private var statusView: TextView? = null
    private var micButton: Button? = null
    private var isListening = false

    override fun onCreateInputView(): View {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(32, 28, 32, 36)
            setBackgroundColor(0xFFF8FAFC.toInt())
        }

        statusView = TextView(this).apply {
            text = "Tap Start to type as you speak"
            textSize = 13f
            setTextColor(0xFF475569.toInt())
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 20)
        }

        val buttonRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        micButton = Button(this).apply {
            text = "Start Dictation"
            setBackgroundColor(0xFF0F766E.toInt())
            setTextColor(0xFFFFFFFF.toInt())
            setOnClickListener { toggleDictation() }
        }

        val backspaceBtn = Button(this).apply {
            text = "Delete"
            setOnClickListener {
                currentInputConnection?.deleteSurroundingText(1, 0)
            }
        }

        buttonRow.addView(micButton)
        buttonRow.addView(backspaceBtn)

        container.addView(statusView)
        container.addView(buttonRow)

        transcriber = SpeechTranscriber(
            context = this,
            callbacks = TranscriptCallbacks(
                onPartial = { interim ->
                    if (interim.isNotEmpty()) {
                        currentInputConnection?.setComposingText(interim, 1)
                        statusView?.text = interim
                    }
                },
                onFinal = { finalText ->
                    val formatted = PunctuationFormatter.format(finalText)
                    currentInputConnection?.commitText("$formatted ", 1)
                    statusView?.text = "Listening..."
                },
                onRmsChanged = { },
                onError = { message ->
                    isListening = false
                    micButton?.text = "Start Dictation"
                    statusView?.text = message
                }
            )
        )

        return container
    }

    private fun toggleDictation() {
        val engine = transcriber ?: return
        if (isListening) {
            engine.stop()
            isListening = false
            micButton?.text = "Start Dictation"
            statusView?.text = "Paused"
        } else {
            isListening = true
            micButton?.text = "Stop"
            statusView?.text = "Listening..."
            engine.start()
        }
    }

    override fun onDestroy() {
        transcriber?.release()
        transcriber = null
        super.onDestroy()
    }
}
