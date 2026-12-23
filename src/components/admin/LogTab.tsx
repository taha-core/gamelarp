import { useInfiniteQuery } from "@tanstack/react-query";
import { getGameBySlug } from "@/data/catalog";
import { adminApi, type LogEntry } from "@/lib/admin";
import { showAgo } from "@/lib/days";

const DONE: Record<string, string> = {
  GAME_CREATED: "started the game",
  GAME_PUBLISHED: "published",
  GAME_ARCHIVED: "archived",
  GAME_RESTORED: "restored",
  GAME_DELETED: "deleted the game",
  GAME_RENAMED: "gave a new address to",
  HOME_CHANGED: "changed the home page",
  ANNOUNCED: "scheduled a notice",
  ANNOUNCEMENT_REMOVED: "removed a notice",
  HIDDEN: "hid",
  SHOWN_AGAIN: "showed again",
  SUSPENDED: "suspended",
  RESTORED: "let back in",
  ROLE_CHANGED: "changed the role of",
  TITLE_MATCHED: "matched",
  TITLE_IGNORED: "set aside",
  FIRST_ADMIN: "became the first administrator",
};
const ALONE = new Set(["HOME_CHANGED", "ANNOUNCED", "ANNOUNCEMENT_REMOVED", "FIRST_ADMIN"]);

function target({ action, targetType, targetId }: LogEntry) {
  if (ALONE.has(action)) return "";
  if (targetType === "GAME") return getGameBySlug(targetId)?.title ?? targetId;
  if (action.startsWith("TITLE_")) return `Steam number ${targetId}`;
  const what = targetType === "PLAYER" ? "account" : targetType.toLowerCase();
  return `${what} number ${targetId}`;
}

export default function LogTab() {
  const log = useInfiniteQuery({
    queryKey: ["admin", "log"],
    queryFn: ({ pageParam }) => adminApi.log(pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.length === 50 ? page.at(-1)?.id : undefined),
    staleTime: 0,
    gcTime: 0,
  });
  const entries = log.data?.pages.flat() ?? [];
  return (
    <div className="stack-s">
      <p className="lead">What staff changed. Posts and messages are never quoted here</p>
      {log.isPending && <div className="ghost-box" role="status" aria-label="Loading" />}
      {log.isError && <p className="form-error">{log.error.message}</p>}
      {log.isSuccess && entries.length === 0 && <p className="meta">Nothing yet</p>}
      <ul className="log">
        {entries.map((entry) => (
          <li key={entry.id}>
            <p>
              <b>{entry.actor ?? "Deleted account"}</b> {DONE[entry.action] ?? entry.action}{" "}
              {target(entry)}
              {entry.reason && <span className="meta">: {entry.reason}</span>}
            </p>
            <time className="meta" dateTime={entry.createdAt}>
              {showAgo(entry.createdAt)}
            </time>
          </li>
        ))}
      </ul>
      {log.hasNextPage && (
        <button
          type="button"
          className="btn ghost fit-content"
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
        >
          Show older
        </button>
      )}
    </div>
  );
}
