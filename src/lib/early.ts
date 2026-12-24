import { API_ORIGIN, PREVIEW } from "@/lib/mode";

const EDITOR = "gamelarp.editor";

/**
 * Vercel answers with its last copy of the catalog while it fetches a new one (WebConfig.java). Who
 * changes something under Admin wants to see it at once, so their tab goes past the copies.
 */
export function goPastCopies() {
  try {
    sessionStorage.setItem(EDITOR, "1");
  } catch {
    // Storage is blocked: a change shows on the second visit.
  }
}

/** Makes an address one that Vercel has no copy of, in the tab of somebody who changes things. */
export function pastCopies(path: string) {
  try {
    return sessionStorage.getItem(EDITOR) ? `${path}?${Date.now()}` : path;
  } catch {
    return path;
  }
}

/**
 * Asks the server for something the very first screen needs, so nothing has to appear or move
 * afterwards. index.html asks for the same addresses together with the scripts (vite.config.ts).
 * Undefined when the server is away or slow: the site then starts without it.
 */
export async function early<T>(path: string, edit = (text: string) => text) {
  if (PREVIEW || import.meta.env.MODE === "test") return undefined;
  try {
    const response = await fetch(`${API_ORIGIN}/api${path}`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok ? (JSON.parse(edit(await response.text())) as T) : undefined;
  } catch {
    return undefined;
  }
}
