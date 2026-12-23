import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { GameArt } from "@/components/GameArt";
import { Avatar, PlayerName } from "@/components/community/PlayerName";
import { Stars } from "@/components/Reviews";
import { getGameBySlug, type Game } from "@/data/catalog";
import { usePeople } from "@/hooks/use-people";
import { communityApi, playerName, type FeedItem } from "@/lib/community";
import { showAgo } from "@/lib/days";

/** What friends and followed players are playing, and what they did lately. */
export default function FeedTab() {
  const people = usePeople();
  const feed = useInfiniteQuery({
    queryKey: ["feed"],
    queryFn: ({ pageParam }) => communityApi.feed(pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.more ? page.items.at(-1)?.id : undefined),
    staleTime: 0,
  });
  if (feed.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (feed.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{feed.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void feed.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  const items = feed.data.pages.flatMap((page) => page.items);
  const playing = (feed.data.pages[0]?.playing ?? []).flatMap(({ player, gameSlug }) => {
    const game = getGameBySlug(gameSlug);
    return game ? [{ player, game }] : [];
  });
  const alone =
    people.data && people.data.friends.length === 0 && people.data.following.length === 0;

  if (alone) {
    return (
      <div className="empty">
        <h2>Nobody here yet</h2>
        <p>Find a friend by their username, or follow somebody whose reviews you like</p>
        <Link className="btn" to="/community" search={{ view: "people" }}>
          Find people
        </Link>
      </div>
    );
  }
  return (
    <div className="stack">
      <section className="stack-s" aria-labelledby="playing-title">
        <h2 id="playing-title" className="quiet-head">
          Playing now
        </h2>
        {playing.length === 0 ? (
          <p className="meta">Nobody shares a game they&apos;re playing right now</p>
        ) : (
          <ul className="playing">
            {playing.map(({ player, game }) => (
              <li key={`${player.username} ${game.slug}`}>
                <Link to="/games/$slug" params={{ slug: game.slug }}>
                  <GameArt game={game} kind="hero" sizes="(max-width: 600px) 90vw, 420px" />
                  <span className="playing-who">
                    <Avatar player={player} size={32} />
                    <span>
                      <b>{game.title}</b>
                      <span className="meta">{playerName(player)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="stack-s" aria-labelledby="lately-title">
        <h2 id="lately-title" className="quiet-head">
          Lately
        </h2>
        {items.length === 0 ? (
          <p className="meta">
            Finished games, reviews and collections show up here, if your friends share them
          </p>
        ) : (
          <ul className="feed">
            {items.map((item) => (
              <FeedRow key={item.id} item={item} />
            ))}
          </ul>
        )}
        {feed.hasNextPage && (
          <button
            type="button"
            className="btn ghost fit-content"
            disabled={feed.isFetchingNextPage}
            onClick={() => void feed.fetchNextPage()}
          >
            Show older
          </button>
        )}
      </section>
    </div>
  );
}

function FeedRow({ item }: { item: FeedItem }) {
  const game = item.gameSlug ? getGameBySlug(item.gameSlug) : undefined;
  return (
    <li>
      <Avatar player={item.player} />
      <div>
        <p>
          <PlayerName player={item.player} /> <What item={item} game={game} />
        </p>
        <p className="meta">
          {item.rating !== null && <Stars value={item.rating} />}
          <time dateTime={item.at}>{showAgo(item.at)}</time>
        </p>
      </div>
      {game && <GameArt game={game} kind="cover" sizes="48px" />}
    </li>
  );
}

function What({ item, game }: { item: FeedItem; game: Game | undefined }) {
  if (item.kind === "COLLECTION") return <>opened the collection {item.collection}</>;
  const title = game ? (
    <Link to="/games/$slug" params={{ slug: game.slug }}>
      {game.title}
    </Link>
  ) : (
    item.gameSlug
  );
  return (
    <>
      {item.kind === "COMPLETED" ? "finished" : "reviewed"} {title}
    </>
  );
}
