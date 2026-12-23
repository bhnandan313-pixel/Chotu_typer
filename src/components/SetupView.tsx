import { useState } from "react";
import { ExternalLink, FolderDown } from "lucide-react";
import { getApiBaseUrl, saveApiBaseUrl } from "../data/api";
import {
  KotlinProjectConfig,
  getModelVariantSpec,
  getVoiceById,
} from "../data/chotuConfig";
import { downloadKotlinProjectZip } from "../data/kotlinProjectGenerator";

interface SetupViewProps {
  config: KotlinProjectConfig;
}

export function SetupView({ config }: SetupViewProps) {
  const [apiBaseUrl, setApiBaseUrl] = useState(getApiBaseUrl);
  const modelSpec = getModelVariantSpec(config.modelVariant);
  const primary = getVoiceById(config.primaryVoiceId);
  const secondary = getVoiceById(config.secondaryVoiceId);

  const steps = [
    {
      num: "01",
      title: "Clone the Chotu-TTS repository",
      body: "Download the quantized ONNX graph and 896-byte speaker embedding vectors from GitHub so they can be bundled locally inside your APK.",
      command: `git clone https://github.com/zhu-j-faceonlive/Chotu-TTS.git`,
    },
    {
      num: "02",
      title: "Download and unzip your Kotlin project",
      body: `Extract the ${config.appName} Android Studio archive and copy the selected model variant (${modelSpec.assetFile}) plus voice vectors (${primary.binFile}, ${secondary.binFile}) into the assets folder.`,
      command: `app/src/main/assets/chotu/${modelSpec.assetFile}\napp/src/main/assets/chotu/voices/*.bin`,
    },
    {
      num: "03",
      title: "Confirm ONNX tensor names if upstream updates",
      body: "Chotu-TTS is actively developed. Run the bundled helper script against your downloaded graph to verify exact input/output tensor names and cache shapes.",
      command: `python scripts/inspect_chotu_onnx.py app/src/main/assets/chotu/${modelSpec.assetFile}`,
    },
    {
      num: "04",
      title: "Run in Android Studio & enable the voice keyboard",
      body: `Open the folder in Android Studio (JDK 17, API 26+), run on your phone, and optionally turn on ${config.appName} Voice Keyboard under Settings → System → Keyboard → On-screen keyboard.`,
      command: `Settings -> System -> Keyboard -> ${config.appName} Voice Keyboard`,
    },
  ];

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
            Setup &amp; Android architecture
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            How the speech-to-text typing pipeline and the sub-1 MB Chotu-TTS ONNX voice engine fit
            together on an Android device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="https://github.com/zhu-j-faceonlive/Chotu-TTS"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Chotu-TTS on GitHub
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => void downloadKotlinProjectZip(config)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <FolderDown className="h-4 w-4" />
            Download Android ZIP
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-lg font-semibold text-slate-900">Gemini API server</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            The APK needs your deployed ChotuType server for Gemini live transcription and voice previews.
            Enter its HTTPS origin; the server must have GEMINI_API_KEY configured. This URL is saved on this device.
          </p>
          <label className="mt-4 block text-xs font-medium text-slate-700" htmlFor="api-base-url">
            Server URL
          </label>
          <input
            id="api-base-url"
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            value={apiBaseUrl}
            onChange={(event) => {
              setApiBaseUrl(event.target.value);
              saveApiBaseUrl(event.target.value);
            }}
            placeholder="https://your-chotutype-server.example.com"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
          />
        </div>
      </section>

      {/* Minimalist inline SVG pipeline diagram */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 text-xs font-medium text-slate-500">
          On-device Kotlin data flow (typing + readback)
        </div>
        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 920 150"
            className="h-auto w-full min-w-[680px]"
            role="img"
            aria-label="Pipeline diagram connecting microphone input through SpeechRecognizer, PunctuationFormatter, Compose UI or IME, and Chotu-TTS ONNX engine to AudioTrack"
          >
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#64748b" />
              </marker>
            </defs>

            {/* Box 1 */}
            <rect x="8" y="34" width="136" height="82" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="76" y="68" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f172a">
              Microphone
            </text>
            <text x="76" y="88" textAnchor="middle" fontSize="11" fill="#64748b">
              RECORD_AUDIO
            </text>

            <line x1="144" y1="75" x2="176" y2="75" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Box 2 */}
            <rect x="180" y="34" width="164" height="82" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="262" y="68" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f172a">
              SpeechRecognizer
            </text>
            <text x="262" y="88" textAnchor="middle" fontSize="11" fill="#64748b">
              Partial &amp; final words
            </text>

            <line x1="344" y1="75" x2="376" y2="75" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Box 3 */}
            <rect x="380" y="34" width="168" height="82" rx="10" fill="#f0fdfa" stroke="#0f766e" />
            <text x="464" y="68" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f766e">
              Compose UI / IME
            </text>
            <text x="464" y="88" textAnchor="middle" fontSize="11" fill="#115e59">
              Types as you speak
            </text>

            <line x1="548" y1="75" x2="580" y2="75" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Box 4 */}
            <rect x="584" y="34" width="156" height="82" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="662" y="68" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f172a">
              Chotu-TTS ONNX
            </text>
            <text x="662" y="88" textAnchor="middle" fontSize="11" fill="#64748b">
              {modelSpec.label} + .bin blend
            </text>

            <line x1="740" y1="75" x2="772" y2="75" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arrow)" />

            {/* Box 5 */}
            <rect x="776" y="34" width="136" height="82" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="844" y="68" textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f172a">
              AudioTrack
            </text>
            <text x="844" y="88" textAnchor="middle" fontSize="11" fill="#64748b">
              24 kHz mono PCM
            </text>
          </svg>
        </div>
      </section>

      {/* Numbered setup guide */}
      <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
        {steps.map((step) => (
          <div
            key={step.num}
            className="grid grid-cols-1 gap-4 py-6 lg:grid-cols-12 lg:items-start"
          >
            <div className="lg:col-span-5">
              <div className="font-mono text-xs text-teal-700">{step.num}.</div>
              <h2 className="mt-1 font-display text-lg font-semibold text-slate-900">
                {step.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.body}</p>
            </div>
            <div className="lg:col-span-7">
              <pre className="overflow-x-auto rounded-lg bg-slate-950 px-4 py-3 font-mono text-xs leading-relaxed text-slate-100">
                <code>{step.command}</code>
              </pre>
            </div>
          </div>
        ))}
      </div>

      {/* Honest note on G2P tokenization */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600">
        <span className="font-medium text-slate-900">Implementation note on text-to-phoneme input:</span>{" "}
        The exported <span className="font-mono text-xs text-slate-800">ChotuTtsEngine.kt</span>{" "}
        handles ONNX Runtime initialization, 224-float speaker vector loading/blending, and 24 kHz{" "}
        <span className="font-mono text-xs text-slate-800">AudioTrack</span> playback out of the box.
        Because <span className="font-mono text-xs text-slate-800">chotu_tts.py</span> uses Python
        grapheme-to-phoneme tokenization (<span className="font-mono text-xs text-slate-800">misaki[en]</span>),
        porting or shipping that phoneme vocabulary lookup table in Kotlin lets{" "}
        <span className="font-mono text-xs text-slate-800">speakTokens()</span> synthesize arbitrary
        typed strings completely offline.
      </div>
    </div>
  );
}
