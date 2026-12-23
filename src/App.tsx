/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { DictateView } from "./components/DictateView";
import { KotlinExplorerView } from "./components/KotlinExplorerView";
import { SetupView } from "./components/SetupView";
import { VoicesView } from "./components/VoicesView";
import {
  DEFAULT_CONFIG,
  KotlinProjectConfig,
  SavedNote,
} from "./data/chotuConfig";
import { downloadKotlinProjectZip } from "./data/kotlinProjectGenerator";

type ActiveTab = "dictate" | "voices" | "kotlin" | "setup";

const CONFIG_STORAGE_KEY = "chotutype_config_v1";
const NOTES_STORAGE_KEY = "chotutype_notes_v1";

function loadConfig(): KotlinProjectConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<KotlinProjectConfig>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadNotes(): SavedNote[] {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedNote[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("dictate");
  const [config, setConfig] = useState<KotlinProjectConfig>(loadConfig);
  const [notes, setNotes] = useState<SavedNote[]>(loadNotes);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // ignore storage quota errors
    }
  }, [notes]);

  const updateConfig = (patch: Partial<KotlinProjectConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveNote = (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const firstLine = trimmed.split(/\r?\n/)[0] || "Untitled note";
    const title = firstLine.length > 44 ? `${firstLine.slice(0, 44).trim()}...` : firstLine;
    const note: SavedNote = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      content: trimmed,
      createdAt: new Date().toISOString(),
      wordCount: trimmed.split(/\s+/).length,
    };
    setNotes((prev) => [note, ...prev]);
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      await downloadKotlinProjectZip(config);
    } finally {
      setDownloading(false);
    }
  };

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: "dictate", label: "Dictate" },
    { id: "voices", label: "Voices" },
    { id: "kotlin", label: "Kotlin App" },
    { id: "setup", label: "Setup" },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Three-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("dictate")}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700"
          >
            ChotuType
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            aria-label="Primary"
            className="flex items-center gap-5 overflow-x-auto sm:gap-7"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 ${
                    active ? "text-teal-700" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 -bottom-[19px] left-0 h-[2px] bg-teal-700"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="hidden shrink-0 sm:block">
            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              disabled={downloading}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? "Exporting..." : "Download Kotlin ZIP"}
            </button>
          </div>
        </div>
      </header>

      {/* Main content container */}
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {activeTab === "dictate" && (
          <DictateView
            config={config}
            notes={notes}
            onSaveNote={handleSaveNote}
            onDeleteNote={handleDeleteNote}
            onOpenVoices={() => setActiveTab("voices")}
            onOpenKotlin={() => setActiveTab("kotlin")}
          />
        )}

        {activeTab === "voices" && (
          <VoicesView config={config} onChange={updateConfig} />
        )}

        {activeTab === "kotlin" && (
          <KotlinExplorerView config={config} onChange={updateConfig} />
        )}

        {activeTab === "setup" && <SetupView config={config} />}
      </main>

      {/* Quiet footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <span>ChotuType · Live voice typing &amp; Kotlin project builder</span>
          <a
            href="https://github.com/zhu-j-faceonlive/Chotu-TTS"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-slate-900 hover:underline"
          >
            zhu-j-faceonlive/Chotu-TTS (Apache-2.0)
          </a>
        </div>
      </footer>
    </div>
  );
}
