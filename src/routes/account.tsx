import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Suspense, lazy, type ReactNode } from "react";
import { Page } from "@/components/Page";
import { Tabs, ViewLink } from "@/components/Tabs";
import { useFeature } from "@/hooks/use-features";
import { useNotices, useSettings } from "@/hooks/use-settings";
import { accountQueryOptions } from "@/lib/account";
import { ANONYMOUS, sessionQueryOptions } from "@/lib/auth";
import { OUTCOMES, type Outcome } from "@/lib/connections";

const BasicsTab = lazy(() => import("@/components/account/BasicsTab"));
const NotificationsTab = lazy(() => import("@/components/account/NotificationsTab"));
const SettingsTab = lazy(() => import("@/components/account/SettingsTab"));
const PrivacyTab = lazy(() => import("@/components/account/PrivacyTab"));
const SecurityTab = lazy(() => import("@/components/account/SecurityTab"));
const AlertsTab = lazy(() => import("@/components/account/AlertsTab"));
const ConnectionsTab = lazy(() => import("@/components/account/ConnectionsTab"));
const DataTab = lazy(() => import("@/components/account/DataTab"));

const ProfileTab = lazy(() => import("@/components/account/ProfileTab"));

const VIEWS = [
  "profile",
  "notifications",
  "alerts",
  "settings",
  "privacy",
  "security",
  "connections",
  "data",
] as const;
type View = (typeof VIEWS)[number];

export const Route = createFileRoute("/account")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { view?: View | undefined; provider?: string | undefined; outcome?: Outcome | undefined } => ({
    view: VIEWS.find((view) => view === search["view"]),
    // Added by the server when Steam, Discord or Epic sent the browser back.
    provider: typeof search["provider"] === "string" ? search["provider"] : undefined,
    outcome: OUTCOMES.find((outcome) => outcome === search["outcome"]),
  }),
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient
      .ensureQueryData(sessionQueryOptions)
      .catch(() => ANONYMOUS);
    if (!session.authenticated) {
      throw redirect({ to: "/login", search: { next: location.href } });
    }
  },
  head: () => ({
    meta: [{ title: "Your account — GameLarp" }, { name: "robots", content: "noindex" }],
  }),
  component: AccountPage,
});

function AccountPage() {
  const { view, provider, outcome } = Route.useSearch();
  const connections = useFeature("connections");
  const prices = useFeature("prices");
  const query = useQuery(accountQueryOptions);
  const settings = useSettings();
  const unread = useNotices().data?.unread ?? 0;
  const account = query.data;
  const community = useFeature("community");

  let body: ReactNode = <div className="ghost-box" role="status" aria-label="Loading" />;
  if (query.isError) {
    body = (
      <div className="form-error" role="alert">
        <p>{query.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  } else if (view === "notifications") {
    body = <NotificationsTab />;
  } else if (view === "alerts" && prices) {
    body = <AlertsTab />;
  } else if (view === "profile" && community) {
    body = <ProfileTab />;
  } else if (account && !view) {
    body = <BasicsTab account={account} />;
  } else if (account && view === "security") {
    body = <SecurityTab account={account} />;
  } else if (view === "connections" && connections) {
    body = <ConnectionsTab provider={provider} outcome={outcome} />;
  } else if (account && view === "data") {
    body = <DataTab account={account} />;
  } else if (account && settings && view === "settings") {
    body = <SettingsTab account={account} settings={settings} />;
  } else if (settings && view === "privacy") {
    body = <PrivacyTab settings={settings} />;
  }

  return (
    <Page className="account">
      <header className="wrap page-head">
        <h1 className="display">Your account</h1>
      </header>
      <div className="wrap">
        <Tabs label="Your account">
          <ViewLink to="/account" now={view} label="Account" />
          {community && <ViewLink to="/account" view="profile" now={view} label="Profile" />}
          <ViewLink
            to="/account"
            view="notifications"
            now={view}
            label="Notifications"
            count={unread}
          />
          {prices && <ViewLink to="/account" view="alerts" now={view} label="Price alerts" />}
          <ViewLink to="/account" view="settings" now={view} label="Settings" />
          <ViewLink to="/account" view="privacy" now={view} label="Privacy" />
          <ViewLink to="/account" view="security" now={view} label="Security" />
          {connections && (
            <ViewLink to="/account" view="connections" now={view} label="Connections" />
          )}
          <ViewLink to="/account" view="data" now={view} label="Your data" />
        </Tabs>
      </div>
      <div className="wrap account-body">
        <Suspense fallback={<div className="ghost-box" />}>{body}</Suspense>
      </div>
    </Page>
  );
}
