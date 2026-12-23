# Android APK build

This repository is a web app. GitHub Actions wraps the built app in a Capacitor Android shell and produces an installable, debug-signed APK.

## Get the APK from GitHub

- Every push to `main` and every `v*` tag runs **Build Android APK** under the repository's Actions tab.
- Download `ChotuType-Android-APK` from a successful run's Artifacts section.
- Creating a `v*` tag also attaches `ChotuType.apk` to the GitHub Release.
- You can also run the workflow manually. Optionally enter the HTTPS origin of your deployed ChotuType API server.

The APK is debug-signed for easy installation/testing. Android may require allowing installs from the app that opened the APK. For distribution updates, use a persistent Android signing key rather than the CI debug key.

## Gemini features

The web frontend and Node API server are separate. Live Gemini transcription and Gemini voice previews require the Node server from `server.ts` to be deployed with `GEMINI_API_KEY` configured. Do not put that API key in the APK or frontend build.

Set the server origin either as the repository Actions variable `CHOTU_API_URL` or as the optional `api_base_url` input when manually running the workflow. The app also has a **Setup → Gemini API server** field to set the URL on a device after installation. Use an HTTPS origin, for example `https://chotutype-api.example.com`; the server must expose `/api/tts`, `/api/transcribe`, and `/ws/transcribe`. If you also host the web frontend on a separate domain, add that exact origin to the server's comma-separated `CORS_ORIGINS` environment variable.

The APK can open without a configured server, but Gemini-powered features will not work until a backend URL is set. Browser speech support depends on Android WebView/device support.
