import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GameCard } from "@/components/GameCard";
import { RecapView } from "@/components/library/RecapView";
import { Page } from "@/components/Page";
import { resolveGames } from "@/data/catalog";
import { api } from "@/lib/api";
import type { RecapParts } from "@/lib/recap";

type Shared =
  | {
      kind: "collection";
      owner: string;
      name: string;
      description: string | null;
      games: string[];
    }
  | { kind: "recap"; content: RecapParts };

export const Route = createFileRoute("/shared/$token")({
  head: () => ({
    meta: [{ title: "Shared with you — GameLarp" }, { name: "robots", content: "noindex" }],
  }),
  component: SharedPage,
});

function SharedPage() {
  const { token } = Route.useParams();
  // Asked again on every visit: the player may have closed the link since.
  const shared = useQuery({
    queryKey: ["shared", token],
    queryFn: () => api<Shared>(`/shared/${encodeURIComponent(token)}`),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const data = shared.data;
  return (
    <Page className="shared" key={shared.status}>
      {shared.isPending && <div className="wrap page-head" role="status" aria-label="Loading" />}
      {shared.isError && (
        <div className="wrap page-head">
          <div className="empty">
            <h1 className="display">This link is closed</h1>
            <p>{shared.error.message}</p>
            <Link className="btn" to="/">
              Go home
            </Link>
          </div>
        </div>
      )}
      {data?.kind === "collection" && (
        <>
          <header className="wrap page-head">
            <h1 className="display">{data.name}</h1>
            {data.description && <p className="lead">{data.description}</p>}
            <p className="meta">
              <span>Collected by {data.owner}</span>
              <span>
                {data.games.length} {data.games.length === 1 ? "game" : "games"}
              </span>
            </p>
          </header>
          <section className="wrap" aria-label="Games">
            <ul className="grid" data-cards="">
              {resolveGames(data.games).map((game) => (
                <li key={game.slug}>
                  <GameCard game={game} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {data?.kind === "recap" && (
        <>
          <header className="wrap page-head">
            <h1 className="display">
              {data.content.name ? `${data.content.name}'s ` : "A year of games: "}
              {data.content.year}
            </h1>
          </header>
          <section className="wrap stack">
            <RecapView recap={data.content} />
          </section>
        </>
      )}
    </Page>
  );
}
