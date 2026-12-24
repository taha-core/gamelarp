import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, type ReactNode } from "react";
import { LostPage } from "@/components/LostPage";
import { Page } from "@/components/Page";
import { Tabs, ViewLink } from "@/components/Tabs";
import { useSession } from "@/hooks/use-account";
import { useFeature } from "@/hooks/use-features";
import { waitingQueryOptions } from "@/lib/admin";
import { goPastCopies } from "@/lib/early";

const StatsTab = lazy(() => import("@/components/admin/StatsTab"));
const GamesTab = lazy(() => import("@/components/admin/GamesTab"));
const GameEditor = lazy(() => import("@/components/admin/GameEditor"));
const HomeTab = lazy(() => import("@/components/admin/HomeTab"));
const ReportsTab = lazy(() => import("@/components/admin/ReportsTab"));
const MessagesTab = lazy(() => import("@/components/admin/MessagesTab"));
const MatchesTab = lazy(() => import("@/components/admin/MatchesTab"));
const PlayersTab = lazy(() => import("@/components/admin/PlayersTab"));
const LogTab = lazy(() => import("@/components/admin/LogTab"));

const VIEWS = ["games", "home", "reports", "messages", "titles", "players", "log"] as const;
type View = (typeof VIEWS)[number];

const LABELS: Record<View, string> = {
  games: "Games",
  home: "Home page",
  reports: "Reports",
  messages: "Messages",
  titles: "Titles",
  players: "Players",
  log: "Log",
};

export const Route = createFileRoute("/admin")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { view?: View | undefined; game?: string | undefined } => ({
    view: VIEWS.find((view) => view === search["view"]),
    game: typeof search["game"] === "string" ? search["game"] : undefined,
  }),
  beforeLoad: goPastCopies,
  head: () => ({
    meta: [{ title: "Admin — GameLarp" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { view, game } = Route.useSearch();
  const { user, ready } = useSession();
  const on = useFeature("admin");
  // The server refuses everybody else as well; this only spares them a page of errors.
  const staff = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const connections = useFeature("connections");
  const waiting = useQuery({
    ...waitingQueryOptions(connections),
    enabled: on && user?.role === "ADMIN",
  }).data;
  if (ready && (!staff || !on)) {
    return <LostPage title="Nothing here" text="This page is for the people who run GameLarp" />;
  }
  if (!user) return <Page className="admin">{null}</Page>;
  const admin = user.role === "ADMIN";

  let body: ReactNode;
  if (!admin || view === "reports") body = <ReportsTab />;
  else if (view === "games") body = game ? <GameEditor slug={game} key={game} /> : <GamesTab />;
  else if (view === "home") body = <HomeTab />;
  else if (view === "messages") body = <MessagesTab />;
  else if (view === "titles" && connections) body = <MatchesTab />;
  else if (view === "players") body = <PlayersTab />;
  else if (view === "log") body = <LogTab />;
  else body = <StatsTab />;

  return (
    <Page className="admin">
      <header className="wrap page-head">
        <h1 className="display">Admin</h1>
      </header>
      {admin && (
        <div className="wrap">
          <Tabs label="Admin">
            <ViewLink to="/admin" now={view} label="Numbers" />
            {VIEWS.filter((name) => name !== "titles" || connections).map((name) => (
              <ViewLink
                key={name}
                to="/admin"
                view={name}
                now={view}
                label={LABELS[name]}
                count={
                  name === "reports"
                    ? waiting?.reports
                    : name === "messages"
                      ? waiting?.messages
                      : name === "titles"
                        ? waiting?.matches
                        : 0
                }
              />
            ))}
          </Tabs>
        </div>
      )}
      <div className="wrap account-body">
        <Suspense fallback={<div className="ghost-box" />}>{body}</Suspense>
      </div>
    </Page>
  );
}
