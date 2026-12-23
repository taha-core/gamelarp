import { API_ORIGIN, PREVIEW } from "@/lib/mode";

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
