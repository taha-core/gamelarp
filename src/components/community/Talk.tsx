import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { MessageSquare, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { GameArt } from "@/components/GameArt";
import { ThreadForm } from "@/components/community/ThreadForm";
import { getGameBySlug } from "@/data/catalog";
import { useNeedsLogin } from "@/hooks/use-people";
import { communityApi, playerName, threadsQueryOptions, type Thread } from "@/lib/community";
import { showAgo } from "@/lib/days";

/** Discussions, about one game or all of them. */
export default function Talk({
  game,
  page = 1,
  onPage,
}: {
  game?: string | undefined;
  page?: number;
  /** Without it, only the first page and a link to the rest. */
  onPage?: (page: number) => void;
}) {
  const threads = useQuery({
    ...threadsQueryOptions(game, page),
    placeholderData: keepPreviousData,
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const needsLogin = useNeedsLogin();
  const [writing, setWriting] = useState(false);
  const title = game && getGameBySlug(game)?.title;
  const items = threads.data?.items ?? [];
  const shown = onPage ? items : items.slice(0, 5);

  return (
    <div className="stack-s">
      {writing ? (
        <ThreadForm
          game={game}
          onCancel={() => setWriting(false)}
          onSend={async (input) => {
            const thread = await communityApi.startThread(input);
            void queryClient.invalidateQueries({ queryKey: ["threads"] });
            await navigate({ to: "/community/$id", params: { id: String(thread.id) } });
          }}
        />
      ) : (
        <button
          type="button"
          className="btn sm ghost fit-content"
          onClick={() => !needsLogin() && setWriting(true)}
        >
          <MessageSquare aria-hidden="true" />
          Start a discussion
        </button>
      )}
      {threads.isPending && <div className="ghost-box" role="status" aria-label="Loading" />}
      {threads.isError && (
        <div className="form-error" role="alert">
          <p>{threads.error.message}</p>
          <button type="button" className="btn sm ghost" onClick={() => void threads.refetch()}>
            Try again
          </button>
        </div>
      )}
      {threads.isSuccess && items.length === 0 && (
        <div className="empty small">
          <h3>Nobody has started talking</h3>
          <p>{title ? `Ask or tell something about ${title}` : "Pick a game and go first"}</p>
        </div>
      )}
      {shown.length > 0 && (
        <ul className="threads" aria-busy={threads.isPlaceholderData}>
          {shown.map((thread) => (
            <ThreadRow key={thread.id} thread={thread} withGame={!game} />
          ))}
        </ul>
      )}
      {onPage
        ? (page > 1 || threads.data?.more) && (
            <div className="btns">
              <button
                type="button"
                className="btn sm ghost"
                disabled={page <= 1}
                onClick={() => onPage(page - 1)}
              >
                Newer
              </button>
              <button
                type="button"
                className="btn sm ghost"
                disabled={!threads.data?.more}
                onClick={() => onPage(page + 1)}
              >
                Older
              </button>
            </div>
          )
        : items.length > shown.length && (
            <Link className="text-link" to="/community" search={{ view: "talk", game }}>
              All discussions about {title}
            </Link>
          )}
    </div>
  );
}

function ThreadRow({ thread, withGame }: { thread: Thread; withGame: boolean }) {
  const game = getGameBySlug(thread.gameSlug);
  return (
    <li>
      {withGame && game && <GameArt game={game} kind="cover" sizes="48px" />}
      <div>
        <Link to="/community/$id" params={{ id: String(thread.id) }}>
          {thread.title}
        </Link>
        <p className="meta">
          {withGame && <span>{game?.title ?? thread.gameSlug}</span>}
          <span>{playerName(thread.player)}</span>
          <span>{showAgo(thread.lastActive)}</span>
          {thread.spoilers && (
            <span>
              <TriangleAlert aria-hidden="true" /> Spoilers
            </span>
          )}
        </p>
      </div>
      <span className="n">{thread.replies === 1 ? "1 answer" : `${thread.replies} answers`}</span>
    </li>
  );
}
