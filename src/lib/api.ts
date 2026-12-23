import { API_ORIGIN, PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";

/** An error answer from the Spring Boot API: {"message": "..."} plus the HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The whole answer, for the few that say more than a message. */
    readonly data: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const CSRF_COOKIE = "XSRF-TOKEN";
const CSRF_HEADER = "X-XSRF-TOKEN";

function readCookie(name: string): string | null {
  for (const part of document.cookie.split("; ")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

/**
 * The server only accepts changes (POST, PATCH, DELETE) that echo its XSRF-TOKEN cookie in the
 * X-XSRF-TOKEN header; another site can't read the cookie, so it can't forge the header.
 * Any GET to the API sets the cookie; if it's missing (first visit, or just after logging in or
 * out), fetch it first.
 */
async function csrfToken(): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE);
  if (existing) return existing;
  // From another address this page can't read the server's cookie, so the answer has it as well.
  const response = await fetch(`${API_ORIGIN}/api/auth/csrf`, { credentials: "include" }).catch(
    () => null,
  );
  if (!API_ORIGIN) return readCookie(CSRF_COOKIE);
  const data = (await response?.json().catch(() => null)) as { token?: string } | null;
  return data?.token ?? null;
}

type Body = { json: unknown } | { form: Record<string, string> } | { file: File };

/** Calls the API at /api{path}. Resolves with the JSON body (or undefined for 204). */
export async function api<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: Body;
    signal?: AbortSignal;
    /** The answer is a file, not JSON. */
    text?: boolean;
  } = {},
): Promise<T> {
  if (PREVIEW) throw new ApiError(PREVIEW_MESSAGE, 0);
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: string | FormData | undefined;
  if (options.body && "file" in options.body) {
    body = new FormData();
    body.append("file", options.body.file);
  } else if (options.body && "json" in options.body) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body.json);
  } else if (options.body && "form" in options.body) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.body.form).toString();
  }
  if (method !== "GET") {
    const token = await csrfToken();
    if (token) headers[CSRF_HEADER] = token;
  }

  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api${path}`, {
      method,
      headers,
      credentials: API_ORIGIN ? "include" : "same-origin",
      ...(body !== undefined ? { body } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new ApiError(
      "Can't reach the GameLarp server. Check that it is running and try again.",
      0,
    );
  }
  if (response.status === 204) return undefined as T;
  if (options.text && response.ok) return (await response.text()) as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message
        : `The server answered ${response.status} ${response.statusText}.`;
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}

/** An uploaded picture. The small one is at most 480 pixels wide. */
export const mediaUrl = (name: string, small = false) =>
  `${API_ORIGIN}/media/${small ? name.replace(".jpg", "-s.jpg") : name}`;
