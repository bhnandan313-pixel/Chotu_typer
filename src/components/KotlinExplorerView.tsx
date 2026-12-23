import { useMemo, useState } from "react";
import { Check, Copy, Download, FileCode2, FolderDown } from "lucide-react";
import { KotlinProjectConfig } from "../data/chotuConfig";
import {
  downloadKotlinProjectZip,
  generateKotlinProject,
} from "../data/kotlinProjectGenerator";

interface KotlinExplorerViewProps {
  config: KotlinProjectConfig;
  onChange: (patch: Partial<KotlinProjectConfig>) => void;
}

export function KotlinExplorerView({ config, onChange }: KotlinExplorerViewProps) {
  const files = useMemo(() => generateKotlinProject(config), [config]);
  const [selectedPath, setSelectedPath] = useState<string>(
    files.find((f) => f.path.endsWith("ChotuTtsEngine.kt"))?.path ?? files[0].path,
  );
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) ?? files[0],
    [files, selectedPath],
  );

  const handleCopyFile = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadFile = () => {
    const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() || "file.kt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportZip = async () => {
    setExporting(true);
    try {
      await downloadKotlinProjectZip(config);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900">
            Kotlin Android Studio project
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            Every Kotlin file updates immediately when you change your app name, package, voice
            blend, or ONNX model variant. Download the full project archive to open straight in
            Android Studio.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportZip()}
          disabled={exporting}
          className="inline-flex min-h-[40px] items-center gap-2 self-start rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 lg:self-auto"
        >
          <FolderDown className="h-4 w-4" />
          {exporting ? "Packaging ZIP..." : "Download Android ZIP"}
        </button>
      </div>

      {/* Editable app metadata row */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">App name</span>
          <input
            type="text"
            value={config.appName}
            onChange={(e) => onChange({ appName: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">Android package name</span>
          <input
            type="text"
            value={config.packageName}
            onChange={(e) => onChange({ packageName: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-600">Recognition locale</span>
          <select
            value={config.languageTag}
            onChange={(e) => onChange({ languageTag: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          >
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="en-IN">English (India)</option>
            <option value="en-AU">English (Australia)</option>
            <option value="es-ES">Spanish (Spain)</option>
            <option value="fr-FR">French (France)</option>
            <option value="de-DE">German (Germany)</option>
            <option value="hi-IN">Hindi (India)</option>
          </select>
        </label>
      </div>

      {/* File explorer + code pane */}
      <div className="grid min-h-[560px] grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-12">
        <aside className="border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:border-r lg:border-b-0 xl:col-span-3">
          <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-600">
            Project files ({files.length})
          </div>
          <nav className="max-h-[300px] overflow-y-auto p-2 lg:max-h-[600px]">
            {files.map((file) => {
              const isSelected = file.path === activeFile.path;
              const shortName = file.path.split("/").pop() || file.path;
              const parentDir = file.path.includes("/")
                ? file.path.slice(0, file.path.lastIndexOf("/"))
                : "";
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                  }`}
                >
                  <FileCode2
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      isSelected ? "text-teal-700" : "text-slate-400"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs font-medium">{shortName}</div>
                    {parentDir && (
                      <div className="truncate font-mono text-[10px] text-slate-400">
                        {parentDir}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        <section className="flex min-w-0 flex-col lg:col-span-8 xl:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-medium text-slate-900">
                {activeFile.path}
              </div>
              <div className="truncate text-[11px] text-slate-500">{activeFile.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyFile()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleDownloadFile}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Save file
              </button>
            </div>
          </div>

          <div className="max-h-[540px] flex-1 overflow-auto bg-slate-950 p-4">
            <pre className="font-mono text-[12.5px] leading-[1.65] text-slate-100">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
