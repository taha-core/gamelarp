import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useFailure } from "@/hooks/use-account";
import { useNotices } from "@/hooks/use-settings";
import { markRead, noticesQueryOptions, type Notice, type Notices } from "@/lib/account";
import { api } from "@/lib/api";
import { showAgo } from "@/lib/days";

/** "/games/hades?a=b#review" in the parts a router link takes. */
function inside(link: string) {
  const { pathname, searchParams, hash } = new URL(link, window.location.origin);
  return { to: pathname, search: Object.fromEntries(searchParams), hash: hash.slice(1) };
}

/** Everything that happened to the player, newest first. */
export default function NotificationsTab() {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const notices = useNotices();
  const [older, setOlder] = useState<Notice[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  if (notices.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (notices.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{notices.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void notices.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const { items, unread } = notices.data;
  const all = [...items, ...older.filter((o) => !items.some((i) => i.id === o.id))];
  const read = async (id?: number) => {
    try {
      queryClient.setQueryData(noticesQueryOptions.queryKey, await markRead(id));
      setOlder((list) => list.map((n) => (!id || n.id === id ? { ...n, seen: true } : n)));
    } catch (err) {
      fail(err);
    }
  };
  const load = async () => {
    try {
      const page = await api<Notices>(`/me/notifications?before=${all.at(-1)?.id}`);
      setOlder((list) => [...list, ...page.items]);
      setMore(page.more);
    } catch (err) {
      fail(err);
    }
  };

  if (all.length === 0) {
    return (
      <div className="empty small">
        <h2>Nothing yet</h2>
        <p>Friend requests, replies, badges and price alerts land here</p>
      </div>
    );
  }
  return (
    <div className="stack-s">
      <div className="notice-head">
        <p role="status">{unread > 0 ? `${unread} new` : "All read"}</p>
        {unread > 0 && (
          <button type="button" className="btn sm ghost" onClick={() => void read()}>
            Mark all as read
          </button>
        )}
      </div>
      <ul className="notices">
        {all.map((notice) => (
          <li key={notice.id} className={notice.seen ? undefined : "new"}>
            {notice.link ? (
              <Link
                // A whole address with its question mark and hash, which `to` alone wouldn't take.
                {...inside(notice.link)}
                onClick={() => !notice.seen && void read(notice.id)}
              >
                {notice.text}
              </Link>
            ) : (
              <span>{notice.text}</span>
            )}
            <time dateTime={notice.createdAt}>{showAgo(notice.createdAt)}</time>
            {!notice.seen && (
              <button type="button" className="chip" onClick={() => void read(notice.id)}>
                Mark as read
              </button>
            )}
          </li>
        ))}
      </ul>
      {(more ?? notices.data.more) && (
        <button type="button" className="btn ghost fit-content" onClick={() => void load()}>
          Show older ones
        </button>
      )}
    </div>
  );
}
