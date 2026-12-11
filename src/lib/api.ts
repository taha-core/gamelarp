/** An error answer from the Spring Boot API: {"message": "..."} plus the HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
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
  await fetch("/api/auth/me", { headers: { Accept: "application/json" } }).catch(() => undefined);
  return readCookie(CSRF_COOKIE);
}

type Body = { json: unknown } | { form: Record<string, string> };

/** Calls the API at /api{path}. Resolves with the JSON body (or undefined for 204). */
export async function api<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: Body } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: string | undefined;
  if (options.body && "json" in options.body) {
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
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: "same-origin",
      ...(body !== undefined ? { body } : {}),
    });
  } catch {
    throw new ApiError(
      "Can't reach the GameLarp server. Check that it is running and try again.",
      0,
    );
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message
        : `The server answered ${response.status} ${response.statusText}.`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}
