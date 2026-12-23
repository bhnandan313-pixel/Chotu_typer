# ChotuType — Native Android app

ChotuType is a Kotlin / Jetpack Compose Android app with an optional system-wide voice keyboard (`InputMethodService`). It uses Android's `SpeechRecognizer` for live dictation.

## Current status

- **Voice typing:** Implemented using the device's installed Android speech-recognition service. Recognition may use a network service; it is not guaranteed to be offline.
- **Chotu-TTS:** An experimental ONNX inference adapter is present, but this project does not yet include the model/voice assets or a complete text-to-phoneme and playback flow. TTS readback is **not ready for users**.
- **Model assets:** Not checked into this repository. Do not copy model/voice files into a public repo until their license and redistribution terms are verified.

## Build

Open this directory in Android Studio, or run the Gradle wrapper from this directory:

```powershell
.\gradlew.bat assembleDebug
```

```bash
./gradlew assembleDebug
```

The debug APK is written to `app/build/outputs/apk/debug/app-debug.apk`. Requirements: Android SDK platform 35 and a compatible JDK (17 or later).

## Use voice typing

1. Install and open ChotuType, then grant microphone permission when Android prompts. If you deny it, dictation will remain unavailable until permission is granted in Settings.
2. In Android Settings, enable **ChotuType Voice Keyboard** under the system keyboard settings.
3. Select ChotuType in an app's keyboard picker, then tap **Start Dictation**.

Recognition behavior, supported languages, and whether audio is processed on-device depend on the Android recognition service selected on the device. Explain this clearly to users before release.

## Optional Chotu-TTS assets

The experimental engine expects the `chotu_tts_int8_all.onnx` model and 896-byte voice-vector `.bin` files under `app/src/main/assets/chotu/`. These are intentionally omitted. See [Chotu-TTS](https://github.com/zhu-j-faceonlive/Chotu-TTS) and check its licensing and distribution requirements before adding any assets.
