import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { GameArt } from "@/components/GameArt";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { PlayerLine } from "@/components/community/PlayerName";
import { PostMenu, Reactions, Spoilable } from "@/components/community/PostTools";
import { Replies } from "@/components/community/Replies";
import { ThreadForm } from "@/components/community/ThreadForm";
import { getFloor, getGameBySlug } from "@/data/catalog";
import { communityApi, threadQueryOptions, type Thread } from "@/lib/community";
import { showAgo } from "@/lib/days";

export const Route = createFileRoute("/community/$id")({
  head: () => ({ meta: [{ title: "Discussion — GameLarp" }] }),
  component: ThreadPage,
});

function ThreadPage() {
  const id = Number(Route.useParams().id);
  const thread = useQuery({ ...threadQueryOptions(id), enabled: Number.isInteger(id) });
  if (thread.isError || !Number.isInteger(id)) {
    return (
      <LostPage
        title="Discussion not found"
        text={thread.error?.message ?? "That discussion is gone"}
      />
    );
  }
  const data = thread.data;
  return (
    <Page className="thread" floor={data ? getFloor(data.gameSlug) : null} key={String(!data)}>
      {data ? (
        <ThreadView thread={data} />
      ) : (
        <div className="wrap page-head" role="status" aria-label="Loading">
          <div className="ghost-box" />
        </div>
      )}
    </Page>
  );
}

function ThreadView({ thread }: { thread: Thread }) {
  const queryClient = useQueryClient();
  const navigate = Route.useNavigate();
  const [editing, setEditing] = useState(false);
  const game = getGameBySlug(thread.gameSlug);
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ["thread", thread.id] });
    void queryClient.invalidateQueries({ queryKey: ["threads"] });
  };
  return (
    <div className="wrap thread-body">
      <article className="stack-s">
        <Link
          className="text-link"
          to="/community"
          search={{ view: "talk", game: thread.gameSlug }}
        >
          <ArrowLeft aria-hidden="true" />
          Discussions about {game?.title ?? thread.gameSlug}
        </Link>
        {editing ? (
          <ThreadForm
            initial={{ ...thread, body: thread.body ?? "" }}
            onCancel={() => setEditing(false)}
            onSend={async (input) => {
              const saved = await communityApi.editThread(thread.id, input);
              queryClient.setQueryData(threadQueryOptions(thread.id).queryKey, saved);
              setEditing(false);
              reload();
            }}
          />
        ) : (
          <>
            <h1 className="thread-title">{thread.title}</h1>
            <PlayerLine player={thread.player}>
              <time dateTime={thread.createdAt}>{showAgo(thread.createdAt)}</time>
              {thread.editedAt && <span>Changed since</span>}
            </PlayerLine>
            <Spoilable key={String(thread.spoilers)} spoilers={thread.spoilers && !thread.mine}>
              {thread.body ?? ""}
            </Spoilable>
            <div className="post-tools">
              <Reactions type="THREAD" id={thread.id} mine={thread.mine} received={thread} />
              <PostMenu
                type="THREAD"
                target={String(thread.id)}
                what="discussion"
                mine={thread.mine}
                player={thread.player}
                onEdit={() => setEditing(true)}
                onDeleted={() => {
                  void queryClient.invalidateQueries({ queryKey: ["threads"] });
                  void navigate({ to: "/community", search: { view: "talk" } });
                }}
              />
            </div>
          </>
        )}
        <h2 className="quiet-head">
          {thread.replies === 1 ? "1 answer" : `${thread.replies} answers`}
        </h2>
        <Replies type="THREAD" id={thread.id} onChanged={reload} />
      </article>
      {game && (
        <aside>
          <Link to="/games/$slug" params={{ slug: game.slug }}>
            <GameArt game={game} kind="cover" sizes="240px" alt={`${game.title} cover art`} />
            <strong>{game.title}</strong>
          </Link>
        </aside>
      )}
    </div>
  );
}
