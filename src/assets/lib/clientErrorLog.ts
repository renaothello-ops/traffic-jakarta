/**
 * Small client-side error log so crashes seen on a phone can be diagnosed later.
 * Keeps the last few errors in sessionStorage (no network, no personal data beyond
 * the error message / component stack) and always mirrors them to console.error.
 */
const STORAGE_KEY = "tj_client_errors";
const MAX_ENTRIES = 10;

export type ClientErrorEntry = {
  at: string;
  source: string;
  message: string;
  stack?: string;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function readClientErrors(): ClientErrorEntry[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as ClientErrorEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordClientError(
  source: string,
  error: unknown,
  componentStack?: string | null
): ClientErrorEntry {
  const entry: ClientErrorEntry = {
    at: new Date().toISOString(),
    source,
    message: errorMessage(error).slice(0, 500),
    stack: (componentStack ?? (error instanceof Error ? error.stack : undefined))
      ?.split("\n")
      .slice(0, 12)
      .join("\n"),
  };
  console.error(`[app] ${source}:`, entry.message, entry.stack ?? "");
  try {
    const next = [...readClientErrors(), entry].slice(-MAX_ENTRIES);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota */
  }
  return entry;
}
