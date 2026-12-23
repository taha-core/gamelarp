import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { today } from "@/lib/days";

// Favourites, wishlist, ownership, tags and collections (backend/.../library/ShelfController.java).

export interface Mark {
  gameSlug: string;
  favourite: boolean;
  wishlist: boolean;
  /** Null while the player hasn't said. */
  owned: boolean | null;
}

export interface Tag {
  id: number;
  name: string;
  games: string[];
}

export type Visibility = "PRIVATE" | "FRIENDS" | "PUBLIC";
export const VISIBILITY: { value: Visibility; label: string }[] = [
  { value: "PRIVATE", label: "Only me" },
  { value: "FRIENDS", label: "Friends" },
  { value: "PUBLIC", label: "Everyone" },
];

export interface Collection {
  id: number;
  name: string;
  description: string | null;
  coverSlug: string | null;
  visibility: Visibility;
  shareToken: string | null;
  createdAt: string;
  updatedAt: string;
  games: string[];
}

export interface Shelf {
  marks: Mark[];
  tags: Tag[];
  collections: Collection[];
}

export const EMPTY_SHELF: Shelf = { marks: [], tags: [], collections: [] };
export const NO_MARK = { favourite: false, wishlist: false, owned: null };

export const shelfQueryOptions = queryOptions({
  queryKey: ["shelf"],
  queryFn: () => api<Shelf>("/me/shelf"),
  staleTime: 30_000,
});

type Method = "POST" | "PUT" | "PATCH" | "DELETE";
const send = (method: Method, path: string, json?: unknown) =>
  api<Shelf>(`/me${path}`, { method, ...(json === undefined ? {} : { body: { json } }) });

export type Owned = "YES" | "NO" | "UNKNOWN";

export const shelfApi = {
  mark: (slug: string, change: { favourite?: boolean; wishlist?: boolean; owned?: Owned }) =>
    send("PATCH", `/marks/${encodeURIComponent(slug)}`, change),
  createTag: (name: string) => send("POST", "/tags", { name }),
  renameTag: (id: number, name: string) => send("PATCH", `/tags/${id}`, { name }),
  mergeTag: (id: number, into: number) => send("POST", `/tags/${id}/merge`, { into }),
  deleteTag: (id: number) => send("DELETE", `/tags/${id}`),
  createCollection: (input: { name: string; description?: string; visibility?: Visibility }) =>
    send("POST", "/collections", input),
  updateCollection: (
    id: number,
    change: { name?: string; description?: string; coverSlug?: string; visibility?: Visibility },
  ) => send("PATCH", `/collections/${id}`, change),
  deleteCollection: (id: number) => send("DELETE", `/collections/${id}`),
  orderCollection: (id: number, games: string[]) =>
    send("PUT", `/collections/${id}/order`, { games }),
  shareCollection: (id: number, shared: boolean) =>
    send("PUT", `/collections/${id}/share`, { shared }),
};

export type BulkAction =
  | "STATUS"
  | "OWNED"
  | "WISHLIST"
  | "FAVOURITE"
  | "TAG"
  | "UNTAG"
  | "COLLECT"
  | "UNCOLLECT"
  | "REMOVE"
  | "RESTORE";

export interface BulkResult {
  done: string[];
  failed: { gameSlug: string; message: string }[];
}

export function bulkChange(games: string[], action: BulkAction, value = ""): Promise<BulkResult> {
  return api<BulkResult>("/me/bulk", {
    method: "POST",
    body: { json: { games, action, value, day: today() } },
  });
}

export type ImportPolicy = "MERGE" | "SKIP" | "OVERWRITE";
export type ImportOutcome = "ADDED" | "UPDATED" | "UNCHANGED" | "SKIPPED" | "CHOOSE" | "FAILED";

export interface ImportReport {
  preview: boolean;
  summary: Partial<Record<ImportOutcome, number>>;
  rows: {
    row: number;
    title: string;
    gameSlug: string | null;
    outcome: ImportOutcome;
    message: string | null;
    candidates: { slug: string; title: string }[];
  }[];
}

export function importLibrary(input: {
  format: "csv" | "json";
  content: string;
  policy: ImportPolicy;
  choices: Record<number, string>;
  preview: boolean;
}): Promise<ImportReport> {
  return api<ImportReport>("/me/library-file", { method: "POST", body: { json: input } });
}
