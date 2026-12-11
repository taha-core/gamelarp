import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { SiteLayout } from "@/components/SiteLayout";

// Toasts only appear after a form is sent, so the toast library loads after the page instead
// of with it (see src/lib/notify.ts).
const Toaster = lazy(() => import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })));

function NotFoundComponent() {
  return (
    <section className="page-head">
      <div className="wrap narrow">
        <span className="sticker s2">404 · SKILL ISSUE</span>
        <h1 className="gl-h1">
          Page <span className="hl">not found.</span>
        </h1>
        <p className="lead">That game or genre page doesn&apos;t exist or moved.</p>
        <div className="btns">
          <Link className="btn" to="/">
            Back home →
          </Link>
          <Link
            className="btn ghost"
            to="/library"
            search={{ genre: "all", pain: "all", sort: "featured" }}
          >
            Browse library
          </Link>
        </div>
      </div>
    </section>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <section className="page-head">
      <div className="wrap narrow">
        <span className="sticker s2">GLITCH DETECTED</span>
        <h1 className="gl-h1">
          This page <span className="hl">crashed.</span>
        </h1>
        <p className="lead">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="btns">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="btn"
          >
            Try again
          </button>
          <a href="/" className="btn ghost">
            Go home
          </a>
        </div>
      </div>
    </section>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The fixed tags (charset, viewport, fonts, favicon) are in index.html. These are the defaults
  // each page can override; <HeadContent /> keeps them up to date as you move between pages.
  head: () => ({
    meta: [
      { title: "GameLarp — Find Your Next Larp" },
      {
        name: "description",
        content:
          "Browse 60 legendary and hidden-gem games, check the pain level and drop your own review.",
      },
      { property: "og:title", content: "GameLarp — Find Your Next Larp" },
      {
        property: "og:description",
        content:
          "Browse 60 legendary and hidden-gem games, check the pain level and drop your own review.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <HeadContent />
      <SiteLayout>
        <Outlet />
      </SiteLayout>
      <Suspense fallback={null}>
        <Toaster theme="dark" />
      </Suspense>
    </QueryClientProvider>
  );
}
