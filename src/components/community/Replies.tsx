import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PlayerLine } from "@/components/community/PlayerName";
import { PostMenu, Reactions, Spoilable } from "@/components/community/PostTools";
import { useFailure, useSession } from "@/hooks/use-account";
import { useNeedsLogin } from "@/hooks/use-people";
import { communityApi, type Reply } from "@/lib/community";
import { showAgo } from "@/lib/days";

/** The answers to a review or a discussion, oldest first, and a box to add one. */
export function Replies({
  type,
  id,
  onChanged,
}: {
  type: "REVIEW" | "THREAD";
  id: number;
  /** An answer came or went, so counts elsewhere are out of date. */
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["replies", type, id];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => communityApi.replies(type, id, pageParam),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    staleTime: 0,
  });
  const changed = async () => {
    await queryClient.invalidateQueries({ queryKey });
    onChanged();
  };
  const replies = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="replies">
      {query.isPending && <div className="ghost-box row" role="status" aria-label="Loading" />}
      {query.isError && (
        <p className="form-error" role="alert">
          {query.error.message}
        </p>
      )}
      <ul>
        {replies.map((reply) => (
          <ReplyItem key={reply.id} reply={reply} type={type} onChanged={changed} />
        ))}
      </ul>
      {query.hasNextPage && (
        <button
          type="button"
          className="btn sm ghost fit-content"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show more answers
        </button>
      )}
      {query.isSuccess && (
        <ReplyForm
          label="Your answer"
          action="Answer"
          onSend={async (body, spoilers) => {
            await communityApi.reply(type, id, body, spoilers);
            await changed();
          }}
        />
      )}
    </div>
  );
}

function ReplyItem({
  reply,
  type,
  onChanged,
}: {
  reply: Reply;
  type: "REVIEW" | "THREAD";
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <li>
      <PlayerLine player={reply.player}>
        <time dateTime={reply.createdAt}>{showAgo(reply.createdAt)}</time>
        {reply.editedAt && <span>Changed since</span>}
      </PlayerLine>
      {editing ? (
        <ReplyForm
          label="Change your answer"
          action="Save"
          initial={reply}
          onSend={async (body, spoilers) => {
            await communityApi.editReply(reply, type, body, spoilers);
            await onChanged();
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <Spoilable key={String(reply.spoilers)} spoilers={reply.spoilers && !reply.mine}>
          {reply.body}
        </Spoilable>
      )}
      <div className="post-tools">
        <Reactions type="REPLY" id={reply.id} mine={reply.mine} received={reply} />
        <PostMenu
          type="REPLY"
          target={String(reply.id)}
          what="answer"
          mine={reply.mine}
          player={reply.player}
          onEdit={() => setEditing(true)}
          onDeleted={() => void onChanged()}
        />
      </div>
    </li>
  );
}

function ReplyForm({
  label,
  action,
  initial,
  onSend,
  onCancel,
}: {
  label: string;
  action: string;
  initial?: Reply;
  onSend: (body: string, spoilers: boolean) => Promise<void>;
  onCancel?: () => void;
}) {
  const { user } = useSession();
  const needsLogin = useNeedsLogin();
  const fail = useFailure();
  const [body, setBody] = useState(initial?.body ?? "");
  const [spoilers, setSpoilers] = useState(initial?.spoilers ?? false);
  const [busy, setBusy] = useState(false);
  if (!user) {
    return (
      <button type="button" className="btn sm ghost fit-content" onClick={() => needsLogin()}>
        Log in to answer
      </button>
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSend(body, spoilers);
      setBody("");
      setSpoilers(false);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form one" onSubmit={submit}>
      <label className="fld">
        <span>{label}</span>
        <textarea
          rows={3}
          minLength={2}
          maxLength={2000}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <label className="chk">
        <input type="checkbox" checked={spoilers} onChange={(e) => setSpoilers(e.target.checked)} />
        <span>It has spoilers</span>
      </label>
      <div className="form-end">
        <button className="btn sm" type="submit" disabled={busy || body.trim().length < 2}>
          {action}
        </button>
        {onCancel && (
          <button className="btn sm ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
