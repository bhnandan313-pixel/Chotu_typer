import { useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import {
  CHOTU_VOICES,
  ChotuModelVariant,
  ChotuVoiceId,
  KotlinProjectConfig,
  MODEL_VARIANTS,
  getVoiceById,
} from "../data/chotuConfig";
import { apiUrl } from "../data/api";

interface VoicesViewProps {
  config: KotlinProjectConfig;
  onChange: (patch: Partial<KotlinProjectConfig>) => void;
}

export function VoicesView({ config, onChange }: VoicesViewProps) {
  const [sampleText, setSampleText] = useState(
    "This voice profile blends two compact 224-float vectors from Chotu-TTS and runs right on your Android phone.",
  );
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const primary = getVoiceById(config.primaryVoiceId);
  const secondary = getVoiceById(config.secondaryVoiceId);
  const primaryPct = 100 - config.blendRatio;
  const secondaryPct = config.blendRatio;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  const speakPreview = async (key: string, voiceId: ChotuVoiceId, isBlend = false) => {
    if (playingId === key) {
      stopAudio();
      return;
    }
    stopAudio();
    setErrorMsg(null);
    setPlayingId(key);

    try {
      const base = isBlend
        ? config.blendRatio <= 50
          ? primary
          : secondary
        : getVoiceById(voiceId);

      const style = isBlend
        ? `${base.previewStyle}. Blend weighting: ${primaryPct}% ${primary.name}, ${secondaryPct}% ${secondary.name}.`
        : base.previewStyle;

      const resp = await fetch(apiUrl("/api/tts"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sampleText.trim() || "Hello from ChotuType on Android.",
          voice: base.previewGeminiVoice,
          language: base.languageCode,
          style,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || "Could not generate voice preview.");
      }

      const audio = new Audio(`data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => {
        setPlayingId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingId(null);
        audioRef.current = null;
        setErrorMsg("Browser could not play returned audio.");
      };
      await audio.play();
    } catch (err) {
      setPlayingId(null);
      setErrorMsg(err instanceof Error ? err.message : "Voice preview failed.");
    }
  };

  return (
    <div className="space-y-10">
      <div className="max-w-2xl space-y-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
          Voices &amp; ONNX tuning
        </h1>
        <p className="text-[15px] leading-relaxed text-slate-600">
          Chotu-TTS stores each speaker as an 896-byte embedding (224 little-endian floats). Blend
          any two speakers below and every selection updates <span className="font-mono text-xs text-slate-800">ChotuVoices.kt</span> and{" "}
          <span className="font-mono text-xs text-slate-800">ChotuTtsEngine.kt</span> live.
        </p>
      </div>

      {/* Blend mixer & preview */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Speaker vector blender
              </h2>
              <p className="text-xs text-slate-500">
                Linearly interpolates two embeddings before passing the tensor into ONNX Runtime.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void speakPreview("blend", config.primaryVoiceId, true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              {playingId === "blend" ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop preview
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Preview blend
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">Primary voice</span>
              <select
                value={config.primaryVoiceId}
                onChange={(e) => onChange({ primaryVoiceId: e.target.value as ChotuVoiceId })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {CHOTU_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.id}) · {v.accent}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">Secondary voice</span>
              <select
                value={config.secondaryVoiceId}
                onChange={(e) => onChange({ secondaryVoiceId: e.target.value as ChotuVoiceId })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              >
                {CHOTU_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.id}) · {v.accent}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>
                {primaryPct}% {primary.name}
              </span>
              <span className="font-mono text-slate-400">
                ratio = {(config.blendRatio / 100).toFixed(2)}f
              </span>
              <span>
                {secondaryPct}% {secondary.name}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={config.blendRatio}
              onChange={(e) => onChange({ blendRatio: Number(e.target.value) })}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-teal-700"
              aria-label="Blend ratio between primary and secondary Chotu-TTS voice"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="voice-sample-input" className="text-xs font-medium text-slate-700">
              Preview phrase
            </label>
            <textarea
              id="voice-sample-input"
              rows={2}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-100 pt-3 font-mono text-xs text-slate-600">
            speaker[i] = {(primaryPct / 100).toFixed(2)}f * {primary.id}[i] +{" "}
            {(secondaryPct / 100).toFixed(2)}f * {secondary.id}[i]
          </div>

          {errorMsg && <p className="text-xs font-medium text-rose-700">{errorMsg}</p>}
        </section>

        {/* Model variant & dictation flags */}
        <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Kotlin runtime settings
            </h2>
            <p className="text-xs text-slate-500">
              Applied directly inside the exported Android project.
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-700">ONNX model variant</span>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {MODEL_VARIANTS.map((variant) => {
                const selected = config.modelVariant === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => onChange({ modelVariant: variant.id as ChotuModelVariant })}
                    className={`flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      selected ? "bg-teal-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-slate-900">
                          {variant.label}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {variant.sizeNote}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{variant.description}</p>
                    </div>
                    <span
                      className={`mt-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        selected ? "text-teal-700" : "text-slate-400"
                      }`}
                    >
                      {selected ? "Selected" : "Use"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-800">Spoken punctuation</div>
                <div className="text-[11px] text-slate-500">
                  Converts &ldquo;comma&rdquo;, &ldquo;period&rdquo;, and &ldquo;new line&rdquo;
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.autoPunctuation}
                onChange={(e) => onChange({ autoPunctuation: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-800">Continuous dictation</div>
                <div className="text-[11px] text-slate-500">
                  Auto-restarts Android SpeechRecognizer between sentences
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.continuousDictation}
                onChange={(e) => onChange({ continuousDictation: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-800">AudioTrack buffer chunk</div>
                <div className="text-[11px] text-slate-500">
                  Samples written per blocking streaming call
                </div>
              </div>
              <select
                value={config.chunkSamples}
                onChange={(e) =>
                  onChange({ chunkSamples: Number(e.target.value) as 1024 | 2048 | 4096 })
                }
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-teal-600 focus:outline-none tabular-nums"
              >
                <option value={1024}>1024</option>
                <option value={2048}>2048</option>
                <option value={4096}>4096</option>
              </select>
            </label>
          </div>
        </section>
      </div>

      {/* Built-in 8 voices table (clean horizontal hairline layout) */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          All 8 Chotu-TTS v0.3 voices
        </h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-4 py-3">Voice</th>
                <th className="px-4 py-3">Vector asset</th>
                <th className="px-4 py-3">Accent</th>
                <th className="px-4 py-3">Character</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CHOTU_VOICES.map((voice) => {
                const isPrimary = config.primaryVoiceId === voice.id;
                const isSecondary = config.secondaryVoiceId === voice.id;
                return (
                  <tr key={voice.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{voice.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {voice.gender}
                        {isPrimary ? " · Primary" : ""}
                        {isSecondary ? " · Secondary" : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{voice.binFile}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{voice.accent}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{voice.character}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void speakPreview(voice.id, voice.id)}
                          className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          {playingId === voice.id ? "Stop" : "Sample"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onChange({ primaryVoiceId: voice.id })}
                          className="text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                        >
                          Set primary
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
