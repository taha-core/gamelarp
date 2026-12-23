import { Link, createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, type ReactNode } from "react";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { Tabs, ViewLink } from "@/components/Tabs";
import { getGameBySlug } from "@/data/catalog";
import { useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { usePeople } from "@/hooks/use-people";
import type { FinderFilters } from "@/lib/community";

const FeedTab = lazy(() => import("@/components/community/FeedTab"));
const PeopleTab = lazy(() => import("@/components/community/PeopleTab"));
const Talk = lazy(() => import("@/components/community/Talk"));
const FinderTab = lazy(() => import("@/components/community/FinderTab"));
const BoardTab = lazy(() => import("@/components/community/BoardTab"));

const VIEWS = ["people", "talk", "finder", "board"] as const;
type View = (typeof VIEWS)[number];

interface CommunitySearch extends FinderFilters {
  view?: View | undefined;
  page?: number | undefined;
}

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

export const Route = createFileRoute("/community/")({
  validateSearch: (search: Record<string, unknown>): CommunitySearch => ({
    view: VIEWS.find((view) => view === search["view"]),
    game: getGameBySlug(String(search["game"] ?? ""))?.slug,
    platform: text(search["platform"]),
    language: text(search["language"]),
    style: text(search["style"]),
    mine: search["mine"] === true ? true : undefined,
    page: Number(search["page"]) > 1 ? Math.floor(Number(search["page"])) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Community — GameLarp" },
      { name: "description", content: "What your friends are playing, and people to play with." },
    ],
  }),
  component: CommunityPage,
});

function CommunityPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const on = useFeature("community");
  const ranked = useFeature("achievements");
  const { user, ready } = useSession();
  const asking = usePeople().data?.received.length ?? 0;
  if (!on) {
    return <LostPage title="Nobody here" text="The community part of GameLarp is switched off" />;
  }
  const { view, page, ...filters } = search;

  let body: ReactNode;
  if (view === "talk") {
    body = (
      <Talk
        game={filters.game}
        page={page ?? 1}
        onPage={(next) =>
          void navigate({ search: { ...search, page: next > 1 ? next : undefined } })
        }
      />
    );
  } else if (!ready) {
    body = <div className="ghost-box" role="status" aria-label="Loading" />;
  } else if (!user) {
    body = (
      <div className="empty">
        <h2>This part is for players</h2>
        <p>Log in to see what your friends play and to find people. Discussions are open to all</p>
        <Link
          className="btn"
          to="/login"
          search={{ next: `/community${view ? `?view=${view}` : ""}` }}
        >
          Log in
        </Link>
      </div>
    );
  } else if (view === "people") {
    body = <PeopleTab />;
  } else if (view === "board" && ranked) {
    body = <BoardTab />;
  } else if (view === "finder") {
    body = (
      <FinderTab
        filters={filters}
        onFilter={(changes) =>
          void navigate({ search: { ...search, ...changes }, replace: true, resetScroll: false })
        }
      />
    );
  } else {
    body = <FeedTab />;
  }

  return (
    <Page className="community">
      <header className="wrap page-head">
        <h1 className="display">Community</h1>
      </header>
      <div className="wrap">
        <Tabs label="Community">
          <ViewLink to="/community" now={view} label="Friends" />
          <ViewLink to="/community" view="people" now={view} label="People" count={asking} />
          <ViewLink to="/community" view="talk" now={view} label="Discussions" />
          <ViewLink to="/community" view="finder" now={view} label="Find players" />
          {ranked && <ViewLink to="/community" view="board" now={view} label="Leaderboard" />}
        </Tabs>
      </div>
      <div className="wrap account-body">
        <Suspense fallback={<div className="ghost-box" />}>{body}</Suspense>
      </div>
    </Page>
  );
}
