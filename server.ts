import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const apiKey = process.env.GEMINI_API_KEY;

// Dedicated v1beta clients for audio transcription/TTS and Live API.
const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_TTS_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 401,
      message: "Gemini API key is missing or invalid. Check your key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message: "Rate limit or quota reached. Please wait a moment and try again.",
    };
  }
  return { status: 502, message: raw || "Upstream audio service request failed." };
}

async function startServer() {
  const app = express();
  const allowedOrigins = new Set([
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
    ...(process.env.CORS_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  ]);

  app.use((req, res, next) => {
    const origin = req.header("Origin");
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  // Unary TTS preview endpoint backed by gemini-3.8-flash-lite-tts (returns WAV base64)
  app.post("/api/tts", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(401).json({
          error: "Gemini API key is not configured. Check Settings > Secrets.",
        });
        return;
      }

      const { text, voice = "Kore", language = "en-US", style } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Please provide text to speak." });
        return;
      }

      const cleanText = text.trim().slice(0, 2000);
      const selectedVoice =
        typeof voice === "string" && ALLOWED_TTS_VOICES.has(voice) ? voice : "Kore";
      const selectedLanguage =
        typeof language === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(language)
          ? language
          : "en-US";
      const cleanStyle =
        typeof style === "string" && style.trim() ? style.trim().slice(0, 160) : undefined;

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: cleanText,
            ...(cleanStyle
              ? {
                  annotations: [
                    {
                      type: "speech_metadata" as const,
                      style: cleanStyle,
                    },
                  ],
                }
              : {}),
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: selectedLanguage,
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "No audio output was returned by the TTS model." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        sampleRate: 24000,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err);
      console.error("[/api/tts] Error:", message);
      res.status(status).json({ error: message });
    }
  });

  // Fallback pre-recorded audio transcription via gemini-3.5-transcribe
  app.post("/api/transcribe", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(401).json({
          error: "Gemini API key is not configured. Check Settings > Secrets.",
        });
        return;
      }

      const { audioBase64, mimeType = "audio/webm" } = req.body ?? {};
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        res.status(400).json({ error: "Audio payload is required." });
        return;
      }

      const allowedMimes = new Set([
        "audio/webm",
        "audio/wav",
        "audio/mp3",
        "audio/mpeg",
        "audio/ogg",
        "audio/m4a",
        "audio/mp4",
      ]);
      const safeMime =
        typeof mimeType === "string" && allowedMimes.has(mimeType.split(";")[0])
          ? mimeType.split(";")[0]
          : "audio/webm";

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: safeMime,
          },
          {
            type: "text",
            text: "Transcribe this spoken audio verbatim with natural punctuation. Output only the transcript text.",
          },
        ],
        store: false,
      });

      res.json({ text: (interaction.output_text ?? "").trim() });
    } catch (err) {
      const { status, message } = extractErrorMessage(err);
      console.error("[/api/transcribe] Error:", message);
      res.status(status).json({ error: message });
    }
  });

  // Mount Vite in dev, or serve dist static build in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = http.createServer(app);

  // Real-time streaming speech-to-text WebSocket bridge using gemini-3.5-transcribe-live
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/ws/transcribe") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
  });

  wss.on("connection", async (clientWs: WebSocket, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          message: "Gemini API key is not configured. Check Settings > Secrets.",
        }),
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const langParam = reqUrl.searchParams.get("lang")?.trim();
    const languageCodes =
      langParam && langParam !== "auto" && /^[a-z]{2}(-[A-Z]{2})?$/.test(langParam)
        ? [langParam]
        : [];

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const sendSafe = (payload: object) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      session = await liveAi.live.connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
        },
        callbacks: {
          onopen: () => {
            if (!closed) {
              sendSafe({ type: "ready" });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              sendSafe({
                type: "interim",
                text: content.interimInputTranscription.text,
              });
            }
            if (content?.inputTranscription?.text) {
              sendSafe({
                type: "final",
                text: content.inputTranscription.text,
              });
            }
          },
          onerror: (evt) => {
            console.error("[/ws/transcribe] Gemini live error:", evt);
            sendSafe({
              type: "error",
              message: "Live transcription stream encountered an error.",
            });
          },
          onclose: () => {
            if (!closed) {
              sendSafe({ type: "closed" });
            }
          },
        },
      });
    } catch (err) {
      const { message } = extractErrorMessage(err);
      console.error("[/ws/transcribe] Failed to connect:", message);
      sendSafe({ type: "error", message });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (closed || !session) return;
      try {
        const data = JSON.parse(raw.toString()) as { type?: string; audio?: string };
        if (data.type === "stop") {
          try {
            session.close();
          } catch {
            // ignore close race
          }
          closed = true;
          return;
        }
        if (typeof data.audio === "string" && data.audio.length > 0) {
          session.sendRealtimeInput({
            audio: {
              data: data.audio,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        }
      } catch (err) {
        console.error("[/ws/transcribe] Message parse error:", err);
      }
    });

    clientWs.on("close", () => {
      closed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close race
        }
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ChotuType server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});
