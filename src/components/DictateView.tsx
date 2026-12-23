import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Copy,
  Mic,
  MicOff,
  Search,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  KotlinProjectConfig,
  SavedNote,
  applySpokenPunctuation,
  getModelVariantSpec,
  getVoiceById,
} from "../data/chotuConfig";
import { AudioMeter } from "./AudioMeter";

type TranscriptionEngine = "gemini-live" | "browser";

interface BrowserSpeechResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface DictateViewProps {
  config: KotlinProjectConfig;
  notes: SavedNote[];
  onSaveNote: (text: string) => void;
  onDeleteNote: (id: string) => void;
  onOpenVoices: () => void;
  onOpenKotlin: () => void;
}

function downsampleToInt16Base64(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;
  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.floor(input.length / ratio);
    samples = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      samples[i] = input[Math.floor(i * ratio)];
    }
  }

  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const bytes = new Uint8Array(pcm.buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function DictateView({
  config,
  notes,
  onSaveNote,
  onDeleteNote,
  onOpenVoices,
  onOpenKotlin,
}: DictateViewProps) {
  const [engine, setEngine] = useState<TranscriptionEngine>("gemini-live");
  const [transcript, setTranscript] = useState("");
  const [interimText, setInterimText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [rightTab, setRightTab] = useState<"preview" | "notes">("preview");
  const [noteSearch, setNoteSearch] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const browserRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const autoPunctuationRef = useRef(config.autoPunctuation);

  useEffect(() => {
    autoPunctuationRef.current = config.autoPunctuation;
  }, [config.autoPunctuation]);

  const primaryVoice = getVoiceById(config.primaryVoiceId);
  const secondaryVoice = getVoiceById(config.secondaryVoiceId);
  const modelSpec = getModelVariantSpec(config.modelVariant);

  const appendFinalText = useCallback((chunk: string) => {
    const cleaned = chunk.trim();
    if (!cleaned) return;
    const formatted = autoPunctuationRef.current ? applySpokenPunctuation(cleaned) : cleaned;
    setTranscript((prev) => {
      if (!prev.trim()) return formatted;
      if (formatted.startsWith("\n")) return `${prev.trimEnd()}${formatted}`;
      if (/^[,.;:!?]/.test(formatted)) return `${prev.trimEnd()}${formatted}`;
      return `${prev.trimEnd()} ${formatted}`;
    });
  }, []);

  const stopAllCapture = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setIsListening(false);
    setIsConnecting(false);
    setInterimText("");

    if (browserRecRef.current) {
      try {
        browserRecRef.current.onend = null;
        browserRecRef.current.stop();
      } catch {
        // ignore stop race
      }
      browserRecRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setAnalyser(null);
  }, []);

  useEffect(() => {
    return () => {
      stopAllCapture();
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
    };
  }, [stopAllCapture]);

  useEffect(() => {
    if (!isListening) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isListening]);

  const startBrowserRecognition = useCallback(async () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setErrorMsg(
        "Browser Speech Recognition is not supported here. Switch to Gemini Live for streaming dictation.",
      );
      return;
    }

    setErrorMsg(null);
    setElapsedSeconds(0);
    shouldKeepListeningRef.current = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createAnalyser();
      node.fftSize = 128;
      source.connect(node);
      setAnalyser(node);
    } catch {
      // Allow SpeechRecognition to prompt or fail gracefully
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = config.languageTag;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const piece = result[0]?.transcript ?? "";
        if (result.isFinal) {
          appendFinalText(piece);
        } else {
          interim += piece;
        }
      }
      setInterimText(interim.trim());
    };

    recognition.onerror = (evt) => {
      if (evt.error === "no-speech" || evt.error === "aborted") return;
      setErrorMsg(`Speech recognition error: ${evt.error || "unknown"}.`);
      stopAllCapture();
    };

    recognition.onend = () => {
      if (shouldKeepListeningRef.current && config.continuousDictation) {
        try {
          recognition.start();
        } catch {
          stopAllCapture();
        }
      } else {
        stopAllCapture();
      }
    };

    browserRecRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [appendFinalText, config.continuousDictation, config.languageTag, stopAllCapture]);

  const startGeminiLive = useCallback(async () => {
    setErrorMsg(null);
    setIsConnecting(true);
    setElapsedSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws/transcribe?lang=${encodeURIComponent(config.languageTag)}`,
      );
      wsRef.current = ws;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 128;
      source.connect(analyserNode);
      setAnalyser(analyserNode);

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      ws.onopen = () => {
        // Wait for server "ready" event before flagging fully active
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === "ready") {
            setIsConnecting(false);
            setIsListening(true);
            source.connect(processor);
            processor.connect(audioCtx.destination);
          } else if (msg.type === "interim" && msg.text) {
            setInterimText(msg.text);
          } else if (msg.type === "final" && msg.text) {
            setInterimText("");
            appendFinalText(msg.text);
          } else if (msg.type === "error") {
            setErrorMsg(msg.message || "Live transcription error.");
            stopAllCapture();
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onerror = () => {
        setErrorMsg("Unable to open live transcription stream. Try Browser Speech or retry.");
        stopAllCapture();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopAllCapture();
        }
      };

      processor.onaudioprocess = (e) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const channel = e.inputBuffer.getChannelData(0);
        const base64 = downsampleToInt16Base64(channel, audioCtx.sampleRate);
        ws.send(JSON.stringify({ audio: base64 }));
      };
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission was denied. Allow mic access in your browser to dictate."
          : "Could not access your microphone. Check device permissions and try again.";
      setErrorMsg(msg);
      stopAllCapture();
    }
  }, [appendFinalText, config.languageTag, stopAllCapture]);

  const handleToggleMic = () => {
    if (isListening || isConnecting) {
      stopAllCapture();
    } else if (engine === "gemini-live") {
      void startGeminiLive();
    } else {
      void startBrowserRecognition();
    }
  };

  const handleReadAloud = async () => {
    if (isSpeaking && audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
      setIsSpeaking(false);
      return;
    }

    const textToSpeak = (transcript.trim() || interimText.trim()).slice(0, 1200);
    if (!textToSpeak) return;

    setTtsError(null);
    setIsSpeaking(true);

    try {
      const dominant = config.blendRatio <= 50 ? primaryVoice : secondaryVoice;
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: textToSpeak,
          voice: dominant.previewGeminiVoice,
          language: dominant.languageCode,
          style: `${dominant.previewStyle}. Blended feel with ${
            config.blendRatio <= 50 ? secondaryVoice.name : primaryVoice.name
          }.`,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        throw new Error(data.error || "Speech synthesis failed.");
      }

      const audio = new Audio(`data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`);
      audioElementRef.current = audio;
      audio.onended = () => {
        setIsSpeaking(false);
        audioElementRef.current = null;
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        audioElementRef.current = null;
        setTtsError("Audio playback failed in this browser.");
      };
      await audio.play();
    } catch (err) {
      setIsSpeaking(false);
      setTtsError(err instanceof Error ? err.message : "Could not synthesize audio.");
    }
  };

  const handleCopy = async () => {
    if (!transcript.trim()) return;
    await navigator.clipboard.writeText(transcript);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = () => {
    if (!transcript.trim()) return;
    onSaveNote(transcript);
    setSavedToast(true);
    setRightTab("notes");
    setTimeout(() => setSavedToast(false), 1800);
  };

  const wordCount = useMemo(() => {
    const combined = `${transcript} ${interimText}`.trim();
    if (!combined) return 0;
    return combined.split(/\s+/).length;
  }, [transcript, interimText]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q),
    );
  }, [notes, noteSearch]);

  const blendedLabel =
    config.blendRatio === 0
      ? primaryVoice.id
      : config.blendRatio === 100
        ? secondaryVoice.id
        : `${100 - config.blendRatio}% ${primaryVoice.name} + ${config.blendRatio}% ${secondaryVoice.name}`;

  return (
    <div className="space-y-8">
      {/* Focused intro explaining the authentic Chotu-TTS + SpeechRecognizer architecture */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance sm:text-4xl">
            Speak to type live, ready for Kotlin on Android
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            <span className="font-medium text-slate-800">zhu-j-faceonlive/Chotu-TTS</span> is a
            sub-1 MB Text-to-Speech ONNX engine for spoken readback. Pair it here with live speech
            recognition to dictate in real time, blend its 8 voices, and export the complete Kotlin
            app and voice keyboard.
          </p>
        </div>

        {/* Engine segmented switch (interactive functional buttons) */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => {
              if (isListening || isConnecting) stopAllCapture();
              setEngine("gemini-live");
              setErrorMsg(null);
            }}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              engine === "gemini-live"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Gemini Live
          </button>
          <button
            type="button"
            onClick={() => {
              if (isListening || isConnecting) stopAllCapture();
              setEngine("browser");
              setErrorMsg(null);
            }}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              engine === "browser"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Browser Speech
          </button>
        </div>
      </div>

      {/* Main 2-column split workspace */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Live Dictation Canvas */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                  isListening
                    ? "bg-rose-600 text-white hover:bg-rose-700"
                    : "bg-teal-700 text-white hover:bg-teal-800"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    Stop listening
                  </>
                ) : isConnecting ? (
                  <>
                    <Mic className="h-4 w-4" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    Start speaking
                  </>
                )}
              </button>

              <AudioMeter active={isListening} analyser={analyser} />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleReadAloud()}
                disabled={!transcript.trim() && !interimText.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                title="Read dictated text aloud using your configured voice style"
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current text-teal-700" />
                    Stop audio
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    Read aloud
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!transcript.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>

              <button
                type="button"
                onClick={handleSave}
                disabled={!transcript.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                {savedToast ? "Saved" : "Save"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTranscript("");
                  setInterimText("");
                  setErrorMsg(null);
                  setTtsError(null);
                }}
                disabled={!transcript && !interimText}
                className="inline-flex min-h-[38px] items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Typing area */}
          <div className="flex flex-1 flex-col p-5">
            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder='Click "Start speaking" and talk naturally. Say "comma", "period", "question mark", or "new line" for live formatting, or type directly here.'
              className="min-h-[290px] w-full flex-1 resize-none bg-transparent text-[17px] leading-[1.7] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />

            {interimText && (
              <div className="mt-3 border-t border-slate-100 pt-3 text-[15px] italic leading-relaxed text-teal-700">
                {interimText}
              </div>
            )}

            {(errorMsg || ttsError) && (
              <div className="mt-3 border-t border-rose-100 pt-3 text-xs font-medium text-rose-700">
                {errorMsg || ttsError}
              </div>
            )}
          </div>

          {/* Quiet metadata strip (unboxed text with dot separators) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-2.5 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span>{wordCount} words</span>
              <span aria-hidden="true">·</span>
              <span>{transcript.length} chars</span>
              <span aria-hidden="true">·</span>
              <span>{engine === "gemini-live" ? "Gemini Live stream" : "Browser Speech API"}</span>
              {isListening && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium text-teal-700">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenVoices}
              className="text-xs text-slate-600 transition-colors hover:text-teal-700 hover:underline"
            >
              Voice: {blendedLabel}
            </button>
          </div>
        </section>

        {/* Right: Mirroring Android Phone Preview / Saved Notes */}
        <aside className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setRightTab("preview")}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === "preview"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Android preview
              </button>
              <button
                type="button"
                onClick={() => setRightTab("notes")}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === "notes"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Saved ({notes.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenKotlin}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              Inspect code
            </button>
          </div>

          {rightTab === "preview" ? (
            <div className="flex flex-1 flex-col items-center justify-center p-5">
              {/* Sleek Android device frame mirroring Compose VoiceTypingScreen */}
              <div className="flex w-full max-w-[270px] flex-col overflow-hidden rounded-[28px] border-[6px] border-slate-900 bg-slate-50">
                <div className="flex items-center justify-between px-4 pt-2.5 pb-1 text-[10px] font-medium text-slate-500 tabular-nums">
                  <span>9:41</span>
                  <div className="h-2.5 w-12 rounded-full bg-slate-900" />
                  <span>{config.languageTag}</span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5 px-3.5 pt-2 pb-3">
                  <div>
                    <div className="font-display text-sm font-semibold text-slate-900">
                      {config.appName}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      SpeechRecognizer · {modelSpec.label}
                    </div>
                  </div>

                  <div className="min-h-[168px] flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-800">
                    {transcript ? (
                      <p className="whitespace-pre-wrap">{transcript}</p>
                    ) : (
                      <p className="text-slate-400">
                        Live text from your voice appears right here inside the Compose editor and
                        keyboard IME.
                      </p>
                    )}
                    {interimText && (
                      <p className="mt-1 italic text-teal-700">{interimText}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`w-full rounded-lg py-2 text-[11px] font-medium text-white transition-colors ${
                      isListening ? "bg-rose-600" : "bg-teal-700"
                    }`}
                  >
                    {isListening ? "Stop" : "Start Speaking"}
                  </button>

                  <div className="text-center text-[9.5px] text-slate-500 truncate">
                    {blendedLabel} · 24 kHz PCM
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col">
              <div className="border-b border-slate-100 p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={noteSearch}
                    onChange={(e) => setNoteSearch(e.target.value)}
                    placeholder="Search saved transcripts..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {filteredNotes.length === 0 ? (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {notes.length === 0 ? "No saved notes yet" : "No matching transcripts"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {notes.length === 0
                        ? "Dictate a note on the left and click Save to keep it locally."
                        : "Try clearing your search filter."}
                    </p>
                  </div>
                ) : (
                  filteredNotes.map((note) => (
                    <div
                      key={note.id}
                      className="group flex items-start justify-between gap-2 px-4 py-3 transition-colors hover:bg-slate-50"
                    >
                      <button
                        type="button"
                        onClick={() => setTranscript(note.content)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-medium text-slate-900">
                          {note.title}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                          {note.content}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          {note.wordCount} words · {new Date(note.createdAt).toLocaleDateString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        className="rounded p-1 text-slate-400 opacity-70 transition-colors hover:bg-rose-50 hover:text-rose-600 hover:opacity-100"
                        aria-label={`Delete ${note.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Full-width compact spec strip separated by hairline dividers */}
      <div className="grid grid-cols-2 border-t border-b border-slate-200 py-5 sm:grid-cols-4 sm:divide-x sm:divide-slate-200">
        <div className="px-4 py-2 first:pl-0">
          <div className="font-mono text-xl font-medium text-slate-900 tabular-nums">0.99 MB</div>
          <div className="mt-0.5 text-xs text-slate-500">Quantized int8_all ONNX graph</div>
        </div>
        <div className="px-4 py-2">
          <div className="font-mono text-xl font-medium text-slate-900 tabular-nums">24 kHz</div>
          <div className="mt-0.5 text-xs text-slate-500">Mono float32 AudioTrack stream</div>
        </div>
        <div className="px-4 py-2">
          <div className="font-mono text-xl font-medium text-slate-900 tabular-nums">8 voices</div>
          <div className="mt-0.5 text-xs text-slate-500">Blendable 896-byte vectors</div>
        </div>
        <div className="px-4 py-2">
          <div className="font-mono text-xl font-medium text-slate-900">App + IME</div>
          <div className="mt-0.5 text-xs text-slate-500">Compose screen &amp; system keyboard</div>
        </div>
      </div>
    </div>
  );
}
