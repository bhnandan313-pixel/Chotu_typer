package com.chotutype.android.speech

object PunctuationFormatter {
    private val replacements = listOf(
        Regex("\\bnew paragraph\\b", RegexOption.IGNORE_CASE) to "\n\n",
        Regex("\\bnew line\\b", RegexOption.IGNORE_CASE) to "\n",
        Regex("\\bquestion mark\\b", RegexOption.IGNORE_CASE) to "?",
        Regex("\\bexclamation mark\\b", RegexOption.IGNORE_CASE) to "!",
        Regex("\\bexclamation point\\b", RegexOption.IGNORE_CASE) to "!",
        Regex("\\bsemicolon\\b", RegexOption.IGNORE_CASE) to ";",
        Regex("\\bcolon\\b", RegexOption.IGNORE_CASE) to ":",
        Regex("\\bcomma\\b", RegexOption.IGNORE_CASE) to ",",
        Regex("\\bperiod\\b", RegexOption.IGNORE_CASE) to ".",
        Regex("\\bfull stop\\b", RegexOption.IGNORE_CASE) to "."
    )

    private val spaceBeforePunctuation = Regex("\\s+([,.;:!?])")
    private val spacesAroundNewline = Regex("[ \\t]*\\n[ \\t]*")
    private val sentenceStart = Regex("(^|[.!?]\\s+|\\n)([a-z])")

    fun format(raw: String, enabled: Boolean = true): String {
        if (!enabled || raw.isBlank()) return raw
        var out = raw
        for ((pattern, replacement) in replacements) {
            out = out.replace(pattern, replacement)
        }
        out = out.replace(spaceBeforePunctuation, "$1")
        out = out.replace(spacesAroundNewline, "\n")
        return sentenceStart.replace(out) { match ->
            match.groupValues[1] + match.groupValues[2].uppercase()
        }
    }
}
