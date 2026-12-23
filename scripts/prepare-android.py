from pathlib import Path
import re

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.exists():
    raise SystemExit(f"Android manifest not found: {manifest}")

text = manifest.read_text(encoding="utf-8")
permission = '    <uses-permission android:name="android.permission.RECORD_AUDIO" />'
if "android.permission.RECORD_AUDIO" not in text:
    match = re.search(r"<manifest\b[^>]*>", text)
    if match is None:
        raise SystemExit("Could not find the manifest opening tag")
    text = text[: match.end()] + "\n" + permission + text[match.end() :]
    manifest.write_text(text, encoding="utf-8")
