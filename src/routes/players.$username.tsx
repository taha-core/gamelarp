import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useState } from "react";
import { BadgeMark } from "@/components/BadgeMark";
import { GameArt } from "@/components/GameArt";
import { GameCard } from "@/components/GameCard";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { Stars } from "@/components/Reviews";
import { AskSheet } from "@/components/community/FinderTab";
import { Avatar } from "@/components/community/PlayerName";
import { PostMenu, Spoilable } from "@/components/community/PostTools";
import { CoverFan } from "@/components/library/CollectionsTab";
import { getFloor, getGameBySlug, heroWebp, resolveGames } from "@/data/catalog";
import { modesOf } from "@/data/facts";
import { useLibrary, useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { useNeedsLogin, usePeopleAction } from "@/hooks/use-people";
import { badgesQueryOptions } from "@/lib/achievements";
import { mediaUrl } from "@/lib/api";
import { playerGamesQueryOptions, profileQueryOptions, type Profile } from "@/lib/community";
import { PROVIDER_LABELS } from "@/lib/connections";
import { showAgo, showDate } from "@/lib/days";

export const Route = createFileRoute("/players/$username")({
  validateSearch: (search: Record<string, unknown>): { as?: "visitor" | undefined } => ({
    as: search["as"] === "visitor" ? "visitor" : undefined,
  }),
  remountDeps: ({ params }) => params,
  head: ({ params }) => ({ meta: [{ title: `${params.username} — GameLarp` }] }),
  component: PlayerPage,
});

function PlayerPage() {
  const { username } = Route.useParams();
  const { as } = Route.useSearch();
  const on = useFeature("community");
  const { user, ready } = useSession();
  const profile = useQuery({
    ...profileQueryOptions(username, as === "visitor"),
    enabled: on && ready,
  });
  const own = user?.username.toLowerCase() === username.toLowerCase();
  if (!on || profile.isError) {
    return (
      <LostPage
        title={own ? "Nobody can see this" : "No player here"}
        text={
          own
            ? "Your profile is private, so visitors get this page. Change that under Account, Privacy"
            : (profile.error?.message ?? "The community part of GameLarp is switched off")
        }
      />
    );
  }
  const data = profile.data;
  const art = data && resolveGames(data.favourites ?? [])[0];
  return (
    <Page className="player" floor={art ? getFloor(art.slug) : null} key={String(!data)}>
      {data ? (
        <PlayerView profile={data} preview={as === "visitor"} />
      ) : (
        <div className="wrap page-head" role="status" aria-label="Loading">
          <div className="ghost-box" />
        </div>
      )}
    </Page>
  );
}

function PlayerView({ profile, preview }: { profile: Profile; preview: boolean }) {
  const { username, relation } = profile;
  const favourites = resolveGames(profile.favourites ?? []);
  const name = profile.displayName ?? username;
  const badges = useQuery({ ...badgesQueryOptions, enabled: useFeature("achievements") }).data;
  const title = badges?.find((badge) => badge.key === profile.title)?.title;
  const shown = profile.badges.flatMap((key) => badges?.find((badge) => badge.key === key) ?? []);
  // Without a banner of their own, the art of their first favourite stands in.
  const banner = profile.banner
    ? mediaUrl(profile.banner)
    : favourites[0] && heroWebp(favourites[0]);
  return (
    <>
      <header className="player-head">
        {banner && <img src={banner} alt="" width={1600} height={400} />}
        <div className="wrap">
          <Avatar player={profile} size={112} />
          <div>
            <h1 className="display">{name}</h1>
            <p className="meta">
              <span>@{username}</span>
              {title && <span>{title}</span>}
              {profile.since && <span>Here since {showDate(profile.since)}</span>}
              {profile.accounts.map((account) => (
                <span key={account.provider}>
                  {PROVIDER_LABELS[account.provider]}:{" "}
                  {account.url ? (
                    <a href={account.url} target="_blank" rel="noreferrer">
                      {account.name}
                    </a>
                  ) : (
                    account.name
                  )}
                </span>
              ))}
            </p>
          </div>
          <Relation profile={profile} />
        </div>
      </header>
      {(relation.self || preview) && (
        <p className="wrap player-note">
          {preview
            ? "This is what somebody without an account sees. "
            : "This is your own page, with everything on it. "}
          <Link
            className="text-link"
            to="/players/$username"
            params={{ username }}
            search={preview ? {} : { as: "visitor" }}
          >
            {preview ? "Back to your view" : "See it as a visitor"}
          </Link>
          <Link className="text-link" to="/account" search={{ view: "profile" }}>
            Change it
          </Link>
        </p>
      )}
      <div className="wrap stack player-body">
        {profile.limited && (
          <p className="lead">
            {name} shows the rest to friends only. Ask, and they can let you in
          </p>
        )}
        {(profile.bio || profile.stats) && (
          <section className="player-about" aria-label="About">
            {profile.bio && <p className="lead">{profile.bio}</p>}
            {profile.stats && (
              <dl>
                <div>
                  <dt>Games tracked</dt>
                  <dd>{profile.stats.games}</dd>
                </div>
                <div>
                  <dt>Finished</dt>
                  <dd>{profile.stats.finished}</dd>
                </div>
                <div>
                  <dt>Reviews</dt>
                  <dd>{profile.stats.reviews}</dd>
                </div>
              </dl>
            )}
          </section>
        )}
        {profile.gamesOpen && <Together username={username} name={name} />}
        {shown.length > 0 && (
          <section className="stack-s" aria-labelledby="badges-title">
            <h2 id="badges-title" className="quiet-head">
              Badges
            </h2>
            <ul className="badge-row">
              {shown.map((badge) => (
                <li key={badge.key}>
                  <BadgeMark badge={badge.key} />
                  <span>
                    <b>{badge.name}</b>
                    <span className="meta">{badge.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {favourites.length > 0 && (
          <section className="stack-s" aria-labelledby="favourites-title">
            <h2 id="favourites-title" className="quiet-head">
              Favourites
            </h2>
            <ul className="grid four" data-cards="">
              {favourites.slice(0, 8).map((game) => (
                <li key={game.slug}>
                  <GameCard game={game} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {profile.collections.length > 0 && (
          <section className="stack-s" aria-labelledby="collections-title">
            <h2 id="collections-title" className="quiet-head">
              Collections
            </h2>
            {profile.collections.map((collection) => (
              <details key={collection.id} className="player-collection">
                <summary>
                  <CoverFan collection={collection} />
                  <span>
                    <strong>{collection.name}</strong>
                    <span className="meta">
                      {collection.games.length === 1
                        ? "1 game"
                        : `${collection.games.length} games`}
                    </span>
                  </span>
                </summary>
                {collection.description && <p>{collection.description}</p>}
                <GameNames slugs={collection.games} />
              </details>
            ))}
          </section>
        )}
        {profile.reviews && profile.reviews.length > 0 && (
          <section className="stack-s" aria-labelledby="reviews-title">
            <h2 id="reviews-title" className="quiet-head">
              Reviews
            </h2>
            <ul>
              {profile.reviews.map((review) => (
                <li key={review.id} className="rev">
                  <header>
                    <Link to="/games/$slug" params={{ slug: review.gameSlug }} hash="review">
                      <b>{getGameBySlug(review.gameSlug)?.title ?? review.gameSlug}</b>
                    </Link>
                    <Stars value={review.rating} />
                    <p className="meta">{showAgo(review.createdAt)}</p>
                  </header>
                  <Spoilable spoilers={review.containsSpoilers}>{review.body}</Spoilable>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function Relation({ profile }: { profile: Profile }) {
  const { username, relation } = profile;
  const { act, busy } = usePeopleAction();
  const needsLogin = useNeedsLogin();
  const [asking, setAsking] = useState(false);
  if (relation.self) return null;
  const { friend } = relation;
  return (
    <div className="btns">
      {friend === "FRIENDS" ? (
        <p className="meta friends">
          <Check aria-hidden="true" />
          Friends
        </p>
      ) : friend === "RECEIVED" ? (
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void act(username, "accept")}
        >
          Say yes to being friends
        </button>
      ) : friend === "SENT" ? (
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() => void act(username, "cancel")}
        >
          Take the request back
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => !needsLogin() && setAsking(true)}
        >
          Ask to be friends
        </button>
      )}
      {!profile.limited && (
        <button
          type="button"
          className="btn ghost"
          aria-pressed={relation.following}
          disabled={busy}
          onClick={() =>
            !needsLogin() && void act(username, relation.following ? "unfollow" : "follow")
          }
        >
          {relation.following ? "Following" : "Follow"}
        </button>
      )}
      <PostMenu
        type="PLAYER"
        target={username}
        what="player"
        mine={false}
        player={{ ...profile, open: true }}
      />
      {asking && <AskSheet username={username} onClose={() => setAsking(false)} />}
    </div>
  );
}

/** What both have, and what they could play together. Only when they share their games. */
function Together({ username, name }: { username: string; name: string }) {
  const { user } = useSession();
  const mine = useLibrary().data;
  const theirs = useQuery({ ...playerGamesQueryOptions(username), enabled: user !== null });
  if (!user || !mine || !theirs.data) return null;
  const own = new Set(mine.map((entry) => entry.gameSlug));
  const all = theirs.data.map((game) => game.gameSlug);
  const both = resolveGames(all.filter((slug) => own.has(slug)));
  const together = both.filter((game) => modesOf(game).some((mode) => mode !== "solo"));
  const only = all.filter((slug) => !own.has(slug));
  return (
    <section className="stack-s" aria-labelledby="together-title">
      <h2 id="together-title" className="quiet-head">
        You and {name}
      </h2>
      <p className="lead">
        {both.length === 0
          ? `None of their ${all.length === 1 ? "one game" : `${all.length} games`} is in your library`
          : `You share ${both.length === 1 ? "1 game" : `${both.length} games`}. ${
              together.length === 0
                ? "Nothing to play together yet"
                : `Good to play together: ${together.length}`
            }`}
      </p>
      {together.length > 0 && (
        <ul className="playing">
          {together.slice(0, 6).map((game) => (
            <li key={game.slug}>
              <Link to="/games/$slug" params={{ slug: game.slug }}>
                <GameArt game={game} kind="hero" sizes="(max-width: 600px) 90vw, 420px" />
                <span className="playing-who">
                  <b>{game.title}</b>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {both.length > 0 && (
        <details open={together.length === 0}>
          <summary>Everything you both have</summary>
          <GameNames slugs={both.map((game) => game.slug)} />
        </details>
      )}
      {only.length > 0 && (
        <details>
          <summary>What only {name} has</summary>
          <GameNames slugs={only} />
        </details>
      )}
    </section>
  );
}

function GameNames({ slugs }: { slugs: string[] }) {
  return (
    <ul className="chips game-names">
      {resolveGames(slugs).map((game) => (
        <li key={game.slug}>
          <Link className="chip" to="/games/$slug" params={{ slug: game.slug }}>
            {game.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
