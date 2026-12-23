import JSZip from "jszip";
import {
  CHOTU_VOICES,
  KotlinProjectConfig,
  getModelVariantSpec,
  getVoiceById,
  sanitizeAppName,
  sanitizePackageName,
} from "./chotuConfig";

export interface GeneratedFile {
  path: string;
  language: "kotlin" | "xml" | "toml" | "python" | "markdown" | "gradle";
  description: string;
  content: string;
}

export function generateKotlinProject(config: KotlinProjectConfig): GeneratedFile[] {
  const appName = sanitizeAppName(config.appName);
  const pkg = sanitizePackageName(config.packageName);
  const pkgPath = pkg.replace(/\./g, "/");
  const modelSpec = getModelVariantSpec(config.modelVariant);
  const primaryVoice = getVoiceById(config.primaryVoiceId);
  const secondaryVoice = getVoiceById(config.secondaryVoiceId);
  const blendWeight = Number((config.blendRatio / 100).toFixed(2));
  const primaryWeight = Number((1 - blendWeight).toFixed(2));
  const safeSlug = appName.toLowerCase().replace(/\s+/g, "-");

  const voiceEntries = CHOTU_VOICES.map(
    (v) =>
      `    ${v.id.toUpperCase()}(\n` +
      `        id = "${v.id}",\n` +
      `        displayName = "${v.name}",\n` +
      `        accent = "${v.accent}",\n` +
      `        assetPath = "chotu/${v.binFile}"\n` +
      `    )`
  ).join(",\n");

  const files: GeneratedFile[] = [
    {
      path: "settings.gradle.kts",
      language: "gradle",
      description: "Root Gradle settings defining project name and repositories.",
      content: `pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\\\.android.*")
                includeGroupByRegex("com\\\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "${appName}"
include(":app")
`,
    },
    {
      path: "build.gradle.kts",
      language: "gradle",
      description: "Top-level Gradle plugins configuration.",
      content: `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
}
`,
    },
    {
      path: "gradle/libs.versions.toml",
      language: "toml",
      description: "Version catalog pinning Android, Compose, Coroutines, and ONNX Runtime.",
      content: `[versions]
agp = "8.7.3"
kotlin = "2.1.0"
coreKtx = "1.15.0"
lifecycle = "2.8.7"
activityCompose = "1.9.3"
composeBom = "2024.12.01"
coroutines = "1.9.0"
onnxruntime = "1.20.0"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycle" }
androidx-lifecycle-viewmodel-compose = { group = "androidx.lifecycle", name = "lifecycle-viewmodel-compose", version.ref = "lifecycle" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }
androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-compose-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-compose-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics" }
androidx-compose-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-compose-material3 = { group = "androidx.compose.material3", name = "material3" }
androidx-compose-material-icons = { group = "androidx.compose.material", name = "material-icons-extended" }
kotlinx-coroutines-android = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-android", version.ref = "coroutines" }
onnxruntime-android = { group = "com.microsoft.onnxruntime", name = "onnxruntime-android", version.ref = "onnxruntime" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
`,
    },
    {
      path: "app/build.gradle.kts",
      language: "gradle",
      description: "App module build file with Compose and uncompressed ONNX asset bundling.",
      content: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    androidResources {
        // Keep Chotu-TTS ONNX graph and 896-byte speaker vectors uncompressed for fast loading
        noCompress += listOf("onnx", "bin")
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)

    implementation(libs.kotlinx.coroutines.android)
    // Official ONNX Runtime for running zhu-j-faceonlive/Chotu-TTS on-device
    implementation(libs.onnxruntime.android)
}
`,
    },
    {
      path: "app/src/main/AndroidManifest.xml",
      language: "xml",
      description: "Declares RECORD_AUDIO permission, MainActivity, and system Voice Keyboard IME.",
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.INTERNET" />

    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <!-- System-wide voice typing keyboard service -->
        <service
            android:name=".ime.VoiceKeyboardService"
            android:exported="true"
            android:label="@string/ime_name"
            android:permission="android.permission.BIND_INPUT_METHOD">
            <intent-filter>
                <action android:name="android.view.InputMethod" />
            </intent-filter>
            <meta-data
                android:name="android.view.im"
                android:resource="@xml/method" />
        </service>
    </application>
</manifest>
`,
    },
    {
      path: "app/src/main/res/xml/method.xml",
      language: "xml",
      description: "InputMethodService descriptor enabling ChotuType in Android Keyboard settings.",
      content: `<?xml version="1.0" encoding="utf-8"?>
<input-method xmlns:android="http://schemas.android.com/apk/res/android"
    android:settingsActivity="${pkg}.MainActivity">
    <subtype
        android:imeSubtypeLocale="en_US"
        android:imeSubtypeMode="voice"
        android:label="@string/ime_subtype_en" />
</input-method>
`,
    },
    {
      path: "app/src/main/res/values/strings.xml",
      language: "xml",
      description: "Application and keyboard service string resources.",
      content: `<resources>
    <string name="app_name">${appName}</string>
    <string name="ime_name">${appName} Voice Keyboard</string>
    <string name="ime_subtype_en">English (Voice Typing)</string>
</resources>
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/MainActivity.kt`,
      language: "kotlin",
      description: "Entry point launching the Jetpack Compose voice typing workspace.",
      content: `package ${pkg}

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import ${pkg}.ui.VoiceTypingScreen
import ${pkg}.ui.VoiceTypingViewModel

private val StudioColorScheme = lightColorScheme(
    primary = Color(0xFF0F766E),
    onPrimary = Color.White,
    background = Color(0xFFF8FAFC),
    onBackground = Color(0xFF0F172A),
    surface = Color.White,
    onSurface = Color(0xFF0F172A),
    outline = Color(0xFFE2E8F0)
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            val vm: VoiceTypingViewModel = viewModel()
            var hasMicPermission by remember {
                mutableStateOf(
                    ContextCompat.checkSelfPermission(
                        this,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                )
            }

            val permissionLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.RequestPermission()
            ) { granted ->
                hasMicPermission = granted
            }

            LaunchedEffect(Unit) {
                if (!hasMicPermission) {
                    permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }

            MaterialTheme(colorScheme = StudioColorScheme) {
                VoiceTypingScreen(
                    viewModel = vm,
                    hasMicPermission = hasMicPermission,
                    onRequestPermission = {
                        permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                )
            }
        }
    }
}
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/speech/PunctuationFormatter.kt`,
      language: "kotlin",
      description: "Converts spoken commands like 'comma', 'period', and 'new line' into punctuation.",
      content: `package ${pkg}.speech

object PunctuationFormatter {
    private val replacements = listOf(
        Regex("\\\\bnew paragraph\\\\b", RegexOption.IGNORE_CASE) to "\\n\\n",
        Regex("\\\\bnew line\\\\b", RegexOption.IGNORE_CASE) to "\\n",
        Regex("\\\\bquestion mark\\\\b", RegexOption.IGNORE_CASE) to "?",
        Regex("\\\\bexclamation mark\\\\b", RegexOption.IGNORE_CASE) to "!",
        Regex("\\\\bexclamation point\\\\b", RegexOption.IGNORE_CASE) to "!",
        Regex("\\\\bsemicolon\\\\b", RegexOption.IGNORE_CASE) to ";",
        Regex("\\\\bcolon\\\\b", RegexOption.IGNORE_CASE) to ":",
        Regex("\\\\bcomma\\\\b", RegexOption.IGNORE_CASE) to ",",
        Regex("\\\\bperiod\\\\b", RegexOption.IGNORE_CASE) to ".",
        Regex("\\\\bfull stop\\\\b", RegexOption.IGNORE_CASE) to "."
    )

    private val spaceBeforePunctuation = Regex("\\\\s+([,.;:!?])")
    private val spacesAroundNewline = Regex("[ \\\\t]*\\\\n[ \\\\t]*")
    private val sentenceStart = Regex("(^|[.!?]\\\\s+|\\\\n)([a-z])")

    fun format(raw: String, enabled: Boolean = ${config.autoPunctuation}): String {
        if (!enabled || raw.isBlank()) return raw
        var out = raw
        for ((pattern, replacement) in replacements) {
            out = out.replace(pattern, replacement)
        }
        out = out.replace(spaceBeforePunctuation, "$1")
        out = out.replace(spacesAroundNewline, "\\n")
        return sentenceStart.replace(out) { match ->
            match.groupValues[1] + match.groupValues[2].uppercase()
        }
    }
}
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/speech/SpeechTranscriber.kt`,
      language: "kotlin",
      description: "Continuous SpeechRecognizer wrapper streaming partial text as you speak.",
      content: `package ${pkg}.speech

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
    private val languageTag: String = "${config.languageTag}",
    private val continuous: Boolean = ${config.continuousDictation},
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
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/tts/ChotuVoices.kt`,
      language: "kotlin",
      description: "Defines the 8 Chotu-TTS 224-float32 speaker vectors and linear voice blender.",
      content: `package ${pkg}.tts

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
${voiceEntries};

    companion object {
        const val VECTOR_DIMS = 224
        const val VECTOR_BYTES = VECTOR_DIMS * 4

        val DEFAULT_PRIMARY = ${primaryVoice.id.toUpperCase()}
        val DEFAULT_SECONDARY = ${secondaryVoice.id.toUpperCase()}
        const val DEFAULT_BLEND_RATIO = ${blendWeight}f // ${Math.round(primaryWeight * 100)}% ${primaryVoice.name} + ${Math.round(blendWeight * 100)}% ${secondaryVoice.name}
    }
}

object ChotuVoiceLoader {
    fun loadVector(context: Context, voice: ChotuVoice): FloatArray {
        val bytes = context.assets.open(voice.assetPath).use { it.readBytes() }
        require(bytes.size == ChotuVoice.VECTOR_BYTES) {
            "Expected ${'$'}{ChotuVoice.VECTOR_BYTES} bytes for ${'$'}{voice.id}, got ${'$'}{bytes.size}"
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
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/tts/ChotuTtsEngine.kt`,
      language: "kotlin",
      description: "ONNX Runtime engine streaming Chotu-TTS 24 kHz mono audio into Android AudioTrack.",
      content: `package ${pkg}.tts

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
 *   app/src/main/assets/chotu/${modelSpec.assetFile}
 *   app/src/main/assets/chotu/voices/*.bin
 *
 * Run scripts/inspect_chotu_onnx.py against your cloned graph to confirm the exact
 * input/output tensor names if upstream revises the graph signature.
 */
class ChotuTtsEngine(
    private val context: Context,
    private val modelAssetPath: String = "chotu/${modelSpec.assetFile}"
) {
    companion object {
        const val SAMPLE_RATE = ${config.sampleRate}
        const val STREAM_CHUNK_SAMPLES = ${config.chunkSamples}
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
            "Loaded ${'$'}modelAssetPath | inputs=[${'$'}inputs] | outputs=[${'$'}outputs]"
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
                    else -> error("Unexpected ONNX audio output type: ${'$'}{audioOutput?.javaClass}")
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
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/ime/VoiceKeyboardService.kt`,
      language: "kotlin",
      description: "Android InputMethodService so you can speak to type inside any app.",
      content: `package ${pkg}.ime

import android.inputmethodservice.InputMethodService
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import ${pkg}.speech.PunctuationFormatter
import ${pkg}.speech.SpeechTranscriber
import ${pkg}.speech.TranscriptCallbacks

/**
 * System-wide voice typing keyboard.
 * Enable in: Settings -> System -> Keyboard -> On-screen keyboard -> ${appName} Voice Keyboard.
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
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/ui/VoiceTypingViewModel.kt`,
      language: "kotlin",
      description: "Holds live transcript state, interim words, audio level, and Chotu-TTS status.",
      content: `package ${pkg}.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import ${pkg}.speech.PunctuationFormatter
import ${pkg}.speech.SpeechTranscriber
import ${pkg}.speech.TranscriptCallbacks
import ${pkg}.tts.ChotuTtsEngine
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
    val autoPunctuation: Boolean = ${config.autoPunctuation},
    val autoReadback: Boolean = ${config.autoReadback},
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
                        "${'$'}{state.finalText.trimEnd()} ${'$'}formatted"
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
`,
    },
    {
      path: `app/src/main/java/${pkgPath}/ui/VoiceTypingScreen.kt`,
      language: "kotlin",
      description: "Clean Jetpack Compose UI displaying live dictation, controls, and mic meter.",
      content: `package ${pkg}.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun VoiceTypingScreen(
    viewModel: VoiceTypingViewModel,
    hasMicPermission: Boolean,
    onRequestPermission: () -> Unit
) {
    val state by viewModel.uiState.collectAsState()
    val clipboard = LocalClipboardManager.current

    Scaffold(
        containerColor = Color(0xFFF8FAFC)
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                text = "${appName}",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.SemiBold,
                color = Color(0xFF0F172A)
            )
            Text(
                text = "Live SpeechRecognizer typing · Chotu-TTS ${modelSpec.label} voice readback",
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFF475569)
            )

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                shape = RoundedCornerShape(12.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFE2E8F0))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    OutlinedTextField(
                        value = state.finalText,
                        onValueChange = viewModel::updateText,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        placeholder = {
                            Text("Tap Start Speaking and watch words appear here...")
                        }
                    )
                    if (state.interimText.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = state.interimText,
                            style = MaterialTheme.typography.bodyMedium,
                            fontStyle = FontStyle.Italic,
                            color = Color(0xFF0F766E)
                        )
                    }
                    if (state.isListening) {
                        Spacer(modifier = Modifier.height(10.dp))
                        LinearProgressIndicator(
                            progress = { state.micLevel },
                            modifier = Modifier.fillMaxWidth(),
                            color = Color(0xFF0F766E)
                        )
                    }
                }
            }

            state.errorMessage?.let { message ->
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodySmall,
                    color = Color(0xFFDC2626)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = {
                        if (hasMicPermission) viewModel.toggleListening() else onRequestPermission()
                    },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (state.isListening) Color(0xFFDC2626) else Color(0xFF0F766E)
                    )
                ) {
                    Text(if (state.isListening) "Stop" else "Start Speaking")
                }

                OutlinedButton(
                    onClick = { clipboard.setText(AnnotatedString(state.finalText)) },
                    enabled = state.finalText.isNotBlank()
                ) {
                    Text("Copy")
                }

                TextButton(
                    onClick = viewModel::clearTranscript,
                    enabled = state.finalText.isNotBlank() || state.interimText.isNotBlank()
                ) {
                    Text("Clear")
                }
            }

            Text(
                text = state.chotuStatus,
                style = MaterialTheme.typography.labelSmall,
                color = Color(0xFF64748B)
            )
        }
    }
}
`,
    },
    {
      path: "scripts/inspect_chotu_onnx.py",
      language: "python",
      description: "Helper script to print exact ONNX tensor names and shapes from your cloned Chotu-TTS repo.",
      content: `#!/usr/bin/env python3
"""Run this inside your cloned Chotu-TTS directory to confirm tensor names."""
import sys
import onnxruntime as ort

path = sys.argv[1] if len(sys.argv) > 1 else "${modelSpec.assetFile}"
sess = ort.InferenceSession(path, providers=["CPUExecutionProvider"])

print(f"Model: {path}")
print("Inputs:")
for inp in sess.get_inputs():
    print(f"  - {inp.name}: shape={inp.shape}, type={inp.type}")

print("Outputs:")
for out in sess.get_outputs():
    print(f"  - {out.name}: shape={out.shape}, type={out.type}")
`,
    },
    {
      path: "README.md",
      language: "markdown",
      description: "Step-by-step instructions to clone Chotu-TTS, bundle assets, and run on Android.",
      content: `# ${appName} (Kotlin + Chotu-TTS)

A Kotlin / Jetpack Compose Android app and system-wide **Voice Keyboard (\`InputMethodService\`)** that types as you speak and integrates [zhu-j-faceonlive/Chotu-TTS](https://github.com/zhu-j-faceonlive/Chotu-TTS) for compact offline 24 kHz voice readback.

## Why both SpeechRecognizer and Chotu-TTS?
\`Chotu-TTS\` is a sub-1 MB **Text-to-Speech (TTS)** model that turns text into spoken audio — it does not recognize speech. This project pairs:
- **Android \`SpeechRecognizer\`** for live dictation (both inside the Compose screen and in any app via \`VoiceKeyboardService\`).
- **\`ChotuTtsEngine\` (ONNX Runtime Android)** loading \`${modelSpec.assetFile}\` and 224-float32 speaker vectors from \`voices/*.bin\`.

## Your Pre-Configured Settings
- Package: \`${pkg}\`
- Model variant: \`${modelSpec.label}\` (\`${modelSpec.assetFile}\`)
- Voice blend: **${Math.round(primaryWeight * 100)}% ${primaryVoice.id}** + **${Math.round(blendWeight * 100)}% ${secondaryVoice.id}**
- Auto punctuation: \`${config.autoPunctuation}\`
- Continuous dictation: \`${config.continuousDictation}\`

## Setup Steps
1. Clone Chotu-TTS:
   \`\`\`bash
   git clone https://github.com/zhu-j-faceonlive/Chotu-TTS.git
   \`\`\`
2. Copy the ONNX model and voice vectors into this project:
   \`\`\`
   app/src/main/assets/chotu/${modelSpec.assetFile}
   app/src/main/assets/chotu/voices/af_heart.bin
   app/src/main/assets/chotu/voices/am_michael.bin
   ... (other 896-byte voice .bin files)
   \`\`\`
3. Verify the exact ONNX tensor names if upstream updates:
   \`\`\`bash
   python scripts/inspect_chotu_onnx.py app/src/main/assets/chotu/${modelSpec.assetFile}
   \`\`\`
4. Open this folder in **Android Studio**, let Gradle sync, and run on an Android 8.0+ (API 26+) device.
5. To use voice typing inside other apps, open **Settings -> System -> Keyboard -> On-screen keyboard** and enable **${appName} Voice Keyboard**.
`,
    },
  ];

  // Return neatly grouped for explorer UX
  void safeSlug;
  return files;
}

export async function downloadKotlinProjectZip(config: KotlinProjectConfig): Promise<void> {
  const zip = new JSZip();
  const files = generateKotlinProject(config);
  const folderName = sanitizeAppName(config.appName).toLowerCase().replace(/\s+/g, "-") + "-android";
  const root = zip.folder(folderName);
  if (!root) return;

  for (const file of files) {
    root.file(file.path, file.content);
  }

  // Create placeholder directory note for assets/chotu so structure is obvious
  root.file(
    "app/src/main/assets/chotu/PUT_CHOTU_ONNX_AND_VOICES_HERE.txt",
    `Copy ${getModelVariantSpec(config.modelVariant).assetFile} and voices/*.bin from https://github.com/zhu-j-faceonlive/Chotu-TTS into this folder.\n`
  );

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${folderName}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
