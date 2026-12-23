const API_BASE_URL_KEY = "chotutype_api_base_url_v1";

export function getApiBaseUrl(): string {
  try {
    const saved = localStorage.getItem(API_BASE_URL_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, "");
  } catch {
    // Use the build-time default when browser storage is unavailable.
  }

  return (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
}

export function saveApiBaseUrl(value: string): void {
  try {
    const normalized = value.trim().replace(/\/+$/, "");
    if (normalized) {
      localStorage.setItem(API_BASE_URL_KEY, normalized);
    } else {
      localStorage.removeItem(API_BASE_URL_KEY);
    }
  } catch {
    // Ignore storage errors; the current page can still use its build-time default.
  }
}

export function apiUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`;
}

export function transcriptionWebSocketUrl(language: string): string {
  const endpoint = new URL(getApiBaseUrl() || window.location.origin);
  endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/ws/transcribe`;
  endpoint.search = "";
  endpoint.searchParams.set("lang", language);
  return endpoint.toString();
}
