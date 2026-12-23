import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { GamePicker } from "@/components/GamePicker";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { getGameBySlug } from "@/data/catalog";
import { useFailure } from "@/hooks/use-account";
import { adminApi, matchesQueryOptions, type TitleMatch } from "@/lib/admin";
import { PROVIDER_LABELS } from "@/lib/connections";

/** Titles from connected accounts that only look like a game here. */
export default function MatchesTab() {
  const [show, setShow] = useState("waiting");
  const [page, setPage] = useState(1);
  const matches = useQuery(matchesQueryOptions(show === "done", page));
  return (
    <div className="stack-s">
      <p className="lead">
        Players own these on Steam, and their names look like a game here. An edition or a remake
        can be another game, so somebody has to say. Players get a match with their next update
      </p>
      <Segmented
        label="Which titles"
        options={[
          { value: "waiting", label: "Waiting" },
          { value: "done", label: "Decided" },
        ]}
        value={show}
        onChange={(value) => {
          setShow(value);
          setPage(1);
        }}
      />
      <Loaded query={matches}>
        {(items) => (
          <>
            {items.length === 0 ? (
              <div className="empty small">
                <h2>{page > 1 ? "No more titles" : "No titles here"}</h2>
              </div>
            ) : (
              <ul className="cases">
                {items.map((item) => (
                  <MatchRow key={`${item.provider} ${item.externalId}`} item={item} />
                ))}
              </ul>
            )}
            {(page > 1 || items.length === 50) && (
              <div className="btns">
                {page > 1 && (
                  <button type="button" className="btn sm ghost" onClick={() => setPage(page - 1)}>
                    Back
                  </button>
                )}
                {items.length === 50 && (
                  <button type="button" className="btn sm ghost" onClick={() => setPage(page + 1)}>
                    More titles
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

function MatchRow({ item }: { item: TitleMatch }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  const [other, setOther] = useState(false);
  const game = item.gameSlug ? getGameBySlug(item.gameSlug) : undefined;
  async function decide(slug: string | null) {
    try {
      await adminApi.decideMatch(item, slug);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) {
      fail(err);
    }
  }
  return (
    <li>
      <header>
        <h3>{item.title}</h3>
        <p className="meta">
          <span>
            {PROVIDER_LABELS[item.provider] ?? item.provider} number{" "}
            {item.provider === "STEAM" ? (
              <a
                href={`https://store.steampowered.com/app/${item.externalId}`}
                target="_blank"
                rel="noreferrer"
              >
                {item.externalId}
              </a>
            ) : (
              item.externalId
            )}
          </span>
          {item.state === "MATCHED" && <span>Counts as {game?.title ?? item.gameSlug}</span>}
          {item.state === "IGNORED" && <span>Not a game here</span>}
          {item.state === "REVIEW" && game && (
            <span>
              Looks like {game.title}, {game.year}
            </span>
          )}
        </p>
      </header>
      <div className="btns">
        {item.state === "REVIEW" && game && (
          <button type="button" className="btn sm" onClick={() => void decide(game.slug)}>
            It&apos;s {game.title}
          </button>
        )}
        {item.state !== "IGNORED" && (
          <button type="button" className="btn sm ghost" onClick={() => void decide(null)}>
            Not a game here
          </button>
        )}
        <button
          type="button"
          className="btn sm ghost"
          aria-expanded={other}
          onClick={() => setOther(!other)}
        >
          Another game
        </button>
      </div>
      {other && (
        <GamePicker label="Which game is it" onPick={(picked) => void decide(picked.slug)} />
      )}
    </li>
  );
}
