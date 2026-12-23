import { queryOptions } from "@tanstack/react-query";
import { VIBE_OPTIONS, type VibeOption } from "@/data/catalog";
import { api } from "@/lib/api";
import type { Player, Received } from "@/lib/community";

/** A published review, as the Spring Boot API returns it (see backend/.../ReviewResponse.java). */
export interface ReviewRow {
  id: number;
  gameSlug: string;
  rating: number;
  vibe: VibeOption;
  authorName: string;
  hoursPlayed: number | null;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  /** Missing while the community features are off. */
  community?: Received & {
    /** Null for a guest's review. */
    player: Player | null;
    mine: boolean;
    editedAt: string | null;
    replies: number;
  };
}

export function gameReviewsQueryOptions(gameSlug: string) {
  return queryOptions({
    queryKey: ["reviews", gameSlug],
    queryFn: () => api<ReviewRow[]>(`/games/${encodeURIComponent(gameSlug)}/reviews`),
    staleTime: 30_000,
  });
}

export interface ReviewSubmission {
  gameSlug: string;
  rating: number;
  vibe: VibeOption;
  authorName: string;
  hoursPlayed: number | null;
  body: string;
  containsSpoilers: boolean;
  /** Signed with the account that is logged in. */
  asPlayer?: boolean;
}

export function validateReviewInput(input: {
  gameSlug: string;
  rating: number;
  vibe: string;
  authorName: string;
  hoursRaw: string;
  body: string;
}): { ok: true; data: ReviewSubmission } | { ok: false; error: string } {
  if (!input.gameSlug) return { ok: false, error: "Pick a game from the list first." };
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { ok: false, error: "Pick a star rating from 1 to 5." };
  }
  if (!VIBE_OPTIONS.includes(input.vibe as VibeOption)) {
    return { ok: false, error: "Pick a vibe tag for your review." };
  }
  const author = input.authorName.trim();
  if (author.length < 1 || author.length > 40) {
    return { ok: false, error: "Enter a name or handle (1–40 characters)." };
  }
  let hoursPlayed: number | null = null;
  if (input.hoursRaw.trim() !== "") {
    const parsed = Number(input.hoursRaw);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
      return { ok: false, error: "Hours played must be a whole number between 0 and 9999." };
    }
    hoursPlayed = parsed;
  }
  const body = input.body.trim();
  if (body.length < 20 || body.length > 1200) {
    return { ok: false, error: "Write at least 20 characters (max 1200) for your review." };
  }
  return {
    ok: true,
    data: {
      gameSlug: input.gameSlug,
      rating: input.rating,
      vibe: input.vibe as VibeOption,
      authorName: author,
      hoursPlayed,
      body,
      containsSpoilers: false,
    },
  };
}

export async function submitReview(submission: ReviewSubmission): Promise<void> {
  const { gameSlug, ...review } = submission;
  await api(`/games/${encodeURIComponent(gameSlug)}/reviews`, {
    method: "POST",
    body: { json: review },
  });
}

/** Changes the player's own review. */
export async function changeReview(id: number, submission: ReviewSubmission): Promise<void> {
  await api(`/me/reviews/${id}`, { method: "PUT", body: { json: submission } });
}

export async function submitContactMessage(input: {
  name: string;
  email: string;
  message: string;
}): Promise<void> {
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();
  if (name.length < 1 || name.length > 100) throw new Error("Enter your name (1–100 characters).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    throw new Error("Enter a valid email address.");
  }
  if (message.length < 5 || message.length > 4000) {
    throw new Error("Write a message of at least 5 characters (max 4000).");
  }
  await api("/contact", { method: "POST", body: { json: { name, email, message } } });
}
