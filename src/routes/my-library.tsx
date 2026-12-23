import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, type ReactNode } from "react";
import { GamesTab, type GamesFilter } from "@/components/library/GamesTab";
import { Spotlight } from "@/components/library/Spotlight";
import { Page } from "@/components/Page";
import { Tabs, ViewLink } from "@/components/Tabs";
import { GENRES, getFloor } from "@/data/catalog";
import { useAccountCache, useLibrary, useSession, useShelf } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { ApiError } from "@/lib/api";
import { ANONYMOUS, sessionQueryOptions } from "@/lib/auth";
import { LIBRARY_STATUSES, libraryQueryOptions, libraryStats, viewLibrary } from "@/lib/library";
import { notify } from "@/lib/notify";

const TITLE = "My Library — GameLarp";

const CollectionsTab = lazy(() => import("@/components/library/CollectionsTab"));
const OverviewTab = lazy(() => import("@/components/library/OverviewTab"));
const RecapTab = lazy(() => import("@/components/library/RecapTab"));
const AchievementsTab = lazy(() => import("@/components/library/AchievementsTab"));
const FilesTab = lazy(() => import("@/components/library/FilesTab"));

const VIEWS = ["collections", "overview", "recap", "achievements", "files"] as const;
type View = (typeof VIEWS)[number];
const SHELVES = [
  "favourites",
  "wishlist",
  "owned",
  "backlog",
  "replaying",
  "full",
  "finished",
] as const;
export type Shelf = (typeof SHELVES)[number];

export interface MyLibrarySearch extends GamesFilter {
  view?: View | undefined;
}

const oneOf = <T extends string>(options: readonly T[], value: unknown): T | undefined =>
  options.find((option) => option === value);
const id = (value: unknown) => (Number.isInteger(Number(value)) && Number(value)) || undefined;

export const Route = createFileRoute("/my-library")({
  // Filters are in the address so totals can link to the games behind them. What is typed in the
  // search box isn't: it stays on this page.
  validateSearch: (search: Record<string, unknown>): MyLibrarySearch => ({
    view: oneOf(VIEWS, search["view"]),
    status: oneOf(LIBRARY_STATUSES, search["status"]),
    shelf: oneOf(SHELVES, search["shelf"]),
    sort: oneOf(["hours", "played"], search["sort"]),
    genre: GENRES.find((g) => g.slug === search["genre"])?.slug,
    tag: id(search["tag"]),
    collection: id(search["collection"]),
  }),
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient
      .ensureQueryData(sessionQueryOptions)
      .catch(() => ANONYMOUS);
    if (!session.authenticated) {
      throw redirect({ to: "/login", search: { next: location.href } });
    }
  },
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(libraryQueryOptions);
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: "Your GameLarp library." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyLibraryPage,
});

function MyLibraryPage() {
  const search = Route.useSearch();
  const { user } = useSession();
  const library = useLibrary();
  const shelf = useShelf();
  const cache = useAccountCache();
  const navigate = useNavigate();
  const more = useFeature("library");
  const history = useFeature("history");
  const awards = useFeature("achievements");
  const view = search.view;

  // The login ran out (for example the server restarted): log in again and come back.
  const expired = library.error instanceof ApiError && library.error.status === 401;
  useEffect(() => {
    if (!expired) return;
    cache.loggedOut();
    notify.error("Your login ran out. Log in again to carry on");
    void navigate({ to: "/login", search: { next: "/my-library" }, replace: true });
  }, [expired, cache, navigate]);

  const entries = library.data ?? [];
  const stats = libraryStats(entries);
  // The spotlight is whatever is being played and was touched last.
  const spotlight = viewLibrary(entries, {
    status: "CURRENTLY_PLAYING",
    query: "",
    sort: "added",
    descending: true,
  }).sort((a, b) => b.entry.updatedAt.localeCompare(a.entry.updatedAt))[0];

  let body: ReactNode;
  if (library.isPending) {
    body = (
      <div role="status">
        <span className="sr-only">Loading your library</span>
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="ghost-box row" />
        ))}
      </div>
    );
  } else if (library.isError) {
    body = expired ? null : (
      <div className="form-error" role="alert">
        <p>{library.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void library.refetch()}>
          Try again
        </button>
      </div>
    );
  } else if (view === "collections" && more) {
    body = <CollectionsTab open={search.collection} />;
  } else if (view === "overview" && history) {
    body = <OverviewTab />;
  } else if (view === "recap" && history) {
    body = <RecapTab />;
  } else if (view === "achievements" && awards) {
    body = <AchievementsTab />;
  } else if (view === "files" && more) {
    body = <FilesTab />;
  } else if (entries.length === 0 && shelf.marks.length === 0) {
    body = (
      <div className="empty">
        <h2 className="display">Nothing here yet</h2>
        <p>Hit the plus on any game to start tracking it</p>
        <div className="btns">
          <Link
            className="btn"
            to="/library"
            search={{ genre: "all", pain: "all", sort: "featured" }}
          >
            Browse the library
          </Link>
          {more && (
            <Link className="btn ghost" to="/my-library" search={{ view: "files" }}>
              Bring a list from elsewhere
            </Link>
          )}
        </div>
      </div>
    );
  } else {
    body = <GamesTab entries={entries} stats={stats} filter={search} />;
  }

  return (
    <Page className="mylib" floor={spotlight && !view ? getFloor(spotlight.game.slug) : null}>
      <header className="wrap mylib-head">
        <h1 className="display">My library</h1>
        <dl className="tally">
          <div>
            <dd>{stats.total}</dd>
            <dt>{stats.total === 1 ? "game" : "games"}</dt>
          </div>
          <div>
            <dd>{stats.finished}</dd>
            <dt>finished</dt>
          </div>
          <div>
            <dd>{stats.hours}</dd>
            <dt>hours</dt>
          </div>
        </dl>
        <p className="lead">{user?.username}</p>
      </header>
      {(more || history || awards) && (
        <div className="wrap">
          <Tabs label="My library">
            <Link
              to="/my-library"
              search={{}}
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={view ? undefined : "page"}
            >
              Games
            </Link>
            {more && (
              <ViewLink
                to="/my-library"
                view="collections"
                now={view}
                label="Collections and tags"
              />
            )}
            {history && <ViewLink to="/my-library" view="overview" now={view} label="Overview" />}
            {history && <ViewLink to="/my-library" view="recap" now={view} label="Your year" />}
            {awards && (
              <ViewLink to="/my-library" view="achievements" now={view} label="Achievements" />
            )}
            {more && (
              <ViewLink to="/my-library" view="files" now={view} label="Import and export" />
            )}
          </Tabs>
        </div>
      )}
      {spotlight && !view && <Spotlight key={spotlight.entry.gameSlug} item={spotlight} />}
      <section className="wrap" aria-label="Your games">
        <Suspense fallback={<div className="ghost-box" />}>{body}</Suspense>
      </section>
    </Page>
  );
}
