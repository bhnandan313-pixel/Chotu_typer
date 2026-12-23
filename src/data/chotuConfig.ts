export type ChotuVoiceId =
  | "af_heart"
  | "am_fenrir"
  | "am_michael"
  | "af_bella"
  | "am_adam"
  | "bf_emma"
  | "bm_lewis"
  | "af_nicole";

export type ChotuModelVariant = "int8_all" | "int8_mm" | "fp32";

export interface ChotuVoiceSpec {
  id: ChotuVoiceId;
  name: string;
  accent: "US English" | "UK English";
  languageCode: "en-US" | "en-GB";
  gender: "Female" | "Male";
  character: string;
  binFile: string;
  vectorDims: number;
  previewGeminiVoice: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  previewStyle: string;
}

export const CHOTU_VOICES: ChotuVoiceSpec[] = [
  {
    id: "af_heart",
    name: "Heart",
    accent: "US English",
    languageCode: "en-US",
    gender: "Female",
    character: "Warm, balanced default narration",
    binFile: "voices/af_heart.bin",
    vectorDims: 224,
    previewGeminiVoice: "Kore",
    previewStyle: "Warm, clear American female narrator, steady natural pacing",
  },
  {
    id: "af_bella",
    name: "Bella",
    accent: "US English",
    languageCode: "en-US",
    gender: "Female",
    character: "Bright, expressive CLI default voice",
    binFile: "voices/af_bella.bin",
    vectorDims: 224,
    previewGeminiVoice: "Zephyr",
    previewStyle: "Bright, friendly American female voice with crisp articulation",
  },
  {
    id: "af_nicole",
    name: "Nicole",
    accent: "US English",
    languageCode: "en-US",
    gender: "Female",
    character: "Calm, measured soft timbre",
    binFile: "voices/af_nicole.bin",
    vectorDims: 224,
    previewGeminiVoice: "Kore",
    previewStyle: "Calm, softly spoken American female voice, relaxed cadence",
  },
  {
    id: "am_michael",
    name: "Michael",
    accent: "US English",
    languageCode: "en-US",
    gender: "Male",
    character: "Clear, neutral conversational tone",
    binFile: "voices/am_michael.bin",
    vectorDims: 224,
    previewGeminiVoice: "Puck",
    previewStyle: "Clear, natural American male conversational voice",
  },
  {
    id: "am_adam",
    name: "Adam",
    accent: "US English",
    languageCode: "en-US",
    gender: "Male",
    character: "Even, grounded reading voice",
    binFile: "voices/am_adam.bin",
    vectorDims: 224,
    previewGeminiVoice: "Charon",
    previewStyle: "Grounded, steady American male voice with clear diction",
  },
  {
    id: "am_fenrir",
    name: "Fenrir",
    accent: "US English",
    languageCode: "en-US",
    gender: "Male",
    character: "Deep, resonant low register",
    binFile: "voices/am_fenrir.bin",
    vectorDims: 224,
    previewGeminiVoice: "Fenrir",
    previewStyle: "Deep, resonant American male voice, deliberate pacing",
  },
  {
    id: "bf_emma",
    name: "Emma",
    accent: "UK English",
    languageCode: "en-GB",
    gender: "Female",
    character: "Crisp, articulate British delivery",
    binFile: "voices/bf_emma.bin",
    vectorDims: 224,
    previewGeminiVoice: "Zephyr",
    previewStyle: "Crisp, polite British English female narrator",
  },
  {
    id: "bm_lewis",
    name: "Lewis",
    accent: "UK English",
    languageCode: "en-GB",
    gender: "Male",
    character: "Smooth, studio British baritone",
    binFile: "voices/bm_lewis.bin",
    vectorDims: 224,
    previewGeminiVoice: "Charon",
    previewStyle: "Smooth, refined British English male voice",
  },
];

export const MODEL_VARIANTS: {
  id: ChotuModelVariant;
  label: string;
  sizeNote: string;
  assetFile: string;
  description: string;
}[] = [
  {
    id: "int8_all",
    label: "int8_all",
    sizeNote: "~0.99 MB",
    assetFile: "chotu_tts_int8_all.onnx",
    description: "Fully quantized ONNX graph for smallest APK size and fastest single-core CPU speed.",
  },
  {
    id: "int8_mm",
    label: "int8_mm",
    sizeNote: "~1.4 MB",
    assetFile: "chotu_tts_int8_mm.onnx",
    description: "Quantized matrix multiplications with float activations for slightly higher clarity.",
  },
  {
    id: "fp32",
    label: "fp32",
    sizeNote: "~3.8 MB",
    assetFile: "chotu_tts_fp32.onnx",
    description: "Full 32-bit floating-point reference weights for desktop benchmarking or testing.",
  },
];

export interface KotlinProjectConfig {
  appName: string;
  packageName: string;
  primaryVoiceId: ChotuVoiceId;
  secondaryVoiceId: ChotuVoiceId;
  blendRatio: number; // 0 = 100% primary, 100 = 100% secondary
  modelVariant: ChotuModelVariant;
  autoPunctuation: boolean;
  autoReadback: boolean;
  continuousDictation: boolean;
  languageTag: string;
  sampleRate: 24000;
  chunkSamples: 1024 | 2048 | 4096;
}

export const DEFAULT_CONFIG: KotlinProjectConfig = {
  appName: "ChotuType",
  packageName: "com.chotutype.android",
  primaryVoiceId: "af_heart",
  secondaryVoiceId: "am_michael",
  blendRatio: 20,
  modelVariant: "int8_all",
  autoPunctuation: true,
  autoReadback: false,
  continuousDictation: true,
  languageTag: "en-US",
  sampleRate: 24000,
  chunkSamples: 2048,
};

export interface SavedNote {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  wordCount: number;
}

export function getVoiceById(id: ChotuVoiceId): ChotuVoiceSpec {
  return CHOTU_VOICES.find((v) => v.id === id) ?? CHOTU_VOICES[0];
}

export function getModelVariantSpec(id: ChotuModelVariant) {
  return MODEL_VARIANTS.find((m) => m.id === id) ?? MODEL_VARIANTS[0];
}

export function sanitizePackageName(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "");
  const parts = cleaned.split(".").filter(Boolean);
  if (parts.length < 2) {
    return "com.chotutype.android";
  }
  return parts.map((p) => (/^[0-9]/.test(p) ? `v${p}` : p)).join(".");
}

export function sanitizeAppName(input: string): string {
  const trimmed = input.replace(/[^a-zA-Z0-9 ]/g, "").trim();
  return trimmed.slice(0, 32) || "ChotuType";
}

export function applySpokenPunctuation(raw: string): string {
  if (!raw) return raw;
  let text = raw;
  const rules: Array<[RegExp, string]> = [
    [/\bnew paragraph\b/gi, "\n\n"],
    [/\bnew line\b/gi, "\n"],
    [/\bquestion mark\b/gi, "?"],
    [/\bexclamation mark\b/gi, "!"],
    [/\bexclamation point\b/gi, "!"],
    [/\bsemicolon\b/gi, ";"],
    [/\bcolon\b/gi, ":"],
    [/\bcomma\b/gi, ","],
    [/\bperiod\b/gi, "."],
    [/\bfull stop\b/gi, "."],
    [/\bopen quote\b/gi, ' "'],
    [/\bclose quote\b/gi, '"'],
  ];

  for (const [pattern, replacement] of rules) {
    text = text.replace(pattern, replacement);
  }

  // Collapse stray spaces before punctuation marks
  text = text.replace(/\s+([,.;:!?])/g, "$1");
  // Clean spaces around newlines
  text = text.replace(/[ \t]*\n[ \t]*/g, "\n");
  // Capitalize first letter after sentence terminators or newlines
  text = text.replace(/(^|[.!?]\s+|\n)([a-z])/g, (_m, prefix: string, ch: string) => {
    return `${prefix}${ch.toUpperCase()}`;
  });
  return text;
}
