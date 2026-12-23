import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { LostPage } from "@/components/LostPage";
import { SiteLayout } from "@/components/SiteLayout";
import { GAMES } from "@/data/catalog";

// Toasts only appear after a form is sent, so the toast library loads after the page instead
// of with it (see src/lib/notify.ts).
const Toaster = lazy(() => import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })));

function NotFoundComponent() {
  return <LostPage title="Page not found" text="That page doesn't exist, or it moved" />;
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  return (
    <LostPage
      title="This page crashed"
      text="Something went wrong on our end. Try again, or head back home."
      onRetry={() => {
        void router.invalidate();
        reset();
      }}
    />
  );
}

const DESCRIPTION = `${GAMES.length} games rated by how much they hurt. Check the pain level, the hours and real screenshots, then post your own review.`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The fixed tags (charset, viewport, fonts, favicon) are in index.html. These are the defaults
  // each page can override; <HeadContent /> keeps them up to date as you move between pages.
  head: () => ({
    meta: [
      { title: "GameLarp — Find Your Next Larp" },
      {
        name: "description",
        content: DESCRIPTION,
      },
      { property: "og:title", content: "GameLarp — Find Your Next Larp" },
      {
        property: "og:description",
        content: DESCRIPTION,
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
        <div id="toasts" popover="manual">
          <Toaster theme="dark" />
        </div>
      </Suspense>
    </QueryClientProvider>
  );
}
