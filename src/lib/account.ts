import { queryOptions } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/auth";
import type { Visibility } from "@/lib/shelf";
import type { Theme } from "@/lib/theme";

export interface Account {
  user: User;
  /** An address that still has to be confirmed. */
  pendingEmail: string | null;
  /** False for players who only log in with Steam or Discord. */
  password: boolean;
  twoFactor: boolean;
  twoFactorAvailable: boolean;
  recoveryCodesLeft: number;
  /** Whether this server sends emails at all. */
  mail: boolean;
}

/** What sensitive changes ask for again. */
export interface Proof {
  password: string;
  code?: string | undefined;
}

export type Category = "SOCIAL" | "PROGRESS" | "DEALS" | "SYNC";

/** Null means the player hasn't chosen, so the device decides. */
export interface Settings {
  theme: Theme | null;
  motion: "on" | "off" | null;
  timezone: string | null;
  region: string | null;
  currency: string | null;
  profileVisibility: Visibility;
  activityVisibility: Visibility;
  collectionVisibility: Visibility;
  leaderboard: boolean;
  mutedCategories: Category[];
  emailCategories: Category[];
}

export interface Notice {
  id: number;
  category: Category | "ACCOUNT";
  text: string;
  link: string | null;
  createdAt: string;
  seen: boolean;
}

export interface Notices {
  items: Notice[];
  more: boolean;
  unread: number;
}

export const accountQueryOptions = queryOptions({
  queryKey: ["account"],
  queryFn: () => api<Account>("/me/account"),
});

export const settingsQueryOptions = queryOptions({
  queryKey: ["settings"],
  queryFn: () => api<Settings>("/me/settings"),
  staleTime: 5 * 60_000,
});

export const noticesQueryOptions = queryOptions({
  queryKey: ["notices"],
  queryFn: () => api<Notices>("/me/notifications"),
  // Often enough to notice a friend request, rarely enough not to matter.
  refetchInterval: 120_000,
  refetchOnWindowFocus: true,
});

const post = <T>(path: string, json: unknown = {}) =>
  api<T>(path, { method: "POST", body: { json } });

export const forgotPassword = (email: string) =>
  post<{ message: string }>("/auth/forgot", { email: email.trim() });
export const resetPassword = (token: string, password: string, confirmPassword: string) =>
  post<{ message: string }>("/auth/reset", { token, password, confirmPassword });
export const verifyEmail = (token: string) => post<{ message: string }>("/auth/verify", { token });

export const changeUsername = (proof: Proof, username: string) =>
  api<Account>("/me/account/username", {
    method: "PUT",
    body: { json: { ...proof, username: username.trim() } },
  });
export const changeEmail = (proof: Proof, email: string) =>
  post<Account>("/me/account/email", { ...proof, email: email.trim() });
export const resendVerification = () => post<Account>("/me/account/verify");
export const changePassword = (proof: Proof, password: string, confirmPassword: string) =>
  post<Account>("/me/account/password", {
    current: proof.password,
    code: proof.code,
    password,
    confirmPassword,
  });
export const addLogin = (proof: Proof, email: string, password: string, confirmPassword: string) =>
  post<Account>("/me/account/login", {
    code: proof.code,
    email: email.trim(),
    password,
    confirmPassword,
  });
export const endOtherSessions = (proof: Proof) => post<Account>("/me/account/sessions/end", proof);
export const startTwoFactor = (proof: Proof) =>
  post<{ secret: string; qrSize: number; qrPath: string }>("/me/account/two-factor/start", proof);
export const confirmTwoFactor = (code: string) =>
  post<{ recoveryCodes: string[] }>("/me/account/two-factor/confirm", { code });
export const disableTwoFactor = (proof: Proof) =>
  post<Account>("/me/account/two-factor/disable", proof);
export const newRecoveryCodes = (proof: Proof) =>
  post<{ recoveryCodes: string[] }>("/me/account/recovery-codes", proof);
export const deleteAccount = (proof: Proof, username: string, keepPosts: boolean) =>
  post<undefined>("/me/account/delete", { ...proof, username, keepPosts });

export const saveSettings = (changes: Partial<Settings>) =>
  api<Settings>("/me/settings", { method: "PATCH", body: { json: changes } });

export const markRead = (id?: number) =>
  api<Notices>(`/me/notifications/read${id ? `?id=${id}` : ""}`, { method: "POST" });

/** The password was right, and the account wants a code as well. */
export function needsCode(err: unknown): err is ApiError {
  return (
    err instanceof ApiError &&
    typeof err.data === "object" &&
    err.data !== null &&
    "twoFactorRequired" in err.data
  );
}
