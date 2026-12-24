import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface User {
  id: number;
  username: string;
  /** Null for players who only log in with Steam or Discord. */
  email: string | null;
  createdAt: string;
  displayName: string | null;
  role: "PLAYER" | "MODERATOR" | "ADMIN";
  emailVerified: boolean;
}

export interface Session {
  authenticated: boolean;
  user: User | null;
}

export const ANONYMOUS: Session = { authenticated: false, user: null };

export const sessionQueryOptions = queryOptions({
  queryKey: ["session"],
  queryFn: () => api<Session>("/auth/me"),
  staleTime: 60_000,
  retry: 1,
});

const LOGGED_IN = "gamelarp.loggedIn";

/**
 * Whether somebody was logged in when this browser last asked. It only decides what to show until
 * the server answers, which takes ten seconds when it was asleep.
 */
export function wasLoggedIn(): boolean {
  try {
    return localStorage.getItem(LOGGED_IN) !== null;
  } catch {
    return false;
  }
}

export function rememberLogin(on: boolean) {
  try {
    if (on) localStorage.setItem(LOGGED_IN, "1");
    else localStorage.removeItem(LOGGED_IN);
  } catch {
    // Storage is blocked: a player sees "Log in" until the server has answered.
  }
}

export const PASSWORD_RULES =
  "Password must be 8 to 72 characters and include an uppercase letter, a lowercase letter and a number.";

/** Each rule from the register form's checklist; the server applies the same ones. */
export function passwordChecks(password: string, confirm: string) {
  const bytes = new TextEncoder().encode(password).length;
  return {
    length: password.length >= 8 && bytes <= 72,
    upper: /\p{Lu}/u.test(password),
    lower: /\p{Ll}/u.test(password),
    digit: /\p{Nd}/u.test(password),
    match: password.length > 0 && password === confirm,
  };
}

export interface FieldErrors {
  [field: string]: string;
}

export function validateLogin(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    errors["email"] = "Enter your email address.";
  if (!password) errors["password"] = "Enter your password.";
  return errors;
}

export function validateRegister(input: {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const username = input.username.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    errors["username"] = "Username must be 3 to 20 letters, numbers or underscores.";
  }
  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    errors["email"] = "Enter a valid email address.";
  }
  const checks = passwordChecks(input.password, input.confirmPassword);
  if (!checks.length || !checks.upper || !checks.lower || !checks.digit) {
    errors["password"] = PASSWORD_RULES;
  } else if (!checks.match) {
    errors["confirmPassword"] = "Passwords do not match.";
  }
  return errors;
}

export function login(email: string, password: string, code?: string): Promise<User> {
  return api<User>("/auth/login", {
    method: "POST",
    body: { form: { email: email.trim(), password, ...(code ? { code } : {}) } },
  });
}

/** Creates the account, then logs straight in with it. */
export async function register(input: {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<User> {
  await api<User>("/auth/register", {
    method: "POST",
    body: {
      json: {
        username: input.username.trim(),
        email: input.email.trim(),
        password: input.password,
        confirmPassword: input.confirmPassword,
      },
    },
  });
  return login(input.email, input.password);
}

/** Steam and Discord, as far as this server can log players in with them. */
export const providersQueryOptions = queryOptions({
  queryKey: ["login-providers"],
  queryFn: () => api<string[]>("/auth/with"),
  staleTime: Infinity,
  retry: 1,
});

export const startLogin = (provider: string, next: string | undefined) =>
  api<{ url: string }>(`/auth/with/${provider.toLowerCase()}/start`, {
    method: "POST",
    body: { json: { next } },
  });

/** Who came back from Steam or Discord, and what is still missing before they are in. */
export interface Visitor {
  provider: string;
  name: string | null;
  needs: "USERNAME" | "CODE";
}

export const visitorQueryOptions = queryOptions({
  queryKey: ["visitor"],
  queryFn: () => api<Visitor>("/auth/with/visitor"),
  // Typing a name must not be interrupted by another look.
  staleTime: Infinity,
  gcTime: 0,
  retry: false,
});

export const finishLogin = (answer: { username: string } | { code: string }) =>
  api<User>("/auth/with/finish", { method: "POST", body: { json: answer } });

/** The name from Steam or Discord as a username, or nothing if too little of it is left. */
export function usernameFrom(name: string | null): string {
  const username = (name ?? "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
  return username.length < 3 ? "" : username;
}

export function logout(): Promise<unknown> {
  return api("/auth/logout", { method: "POST" });
}

/**
 * Where to go after logging in. Only paths on this site are allowed, so a link like
 * /login?next=https://evil.example can't send players elsewhere.
 */
export function safeNextPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return undefined;
  if (value.startsWith("/login")) return undefined;
  return value;
}
