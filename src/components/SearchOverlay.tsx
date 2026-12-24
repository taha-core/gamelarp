import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import {
  CATALOG,
  GAMES,
  GENRES,
  closestTitle,
  getGenreLabel,
  plain,
  resolveGames,
  searchGames,
} from "@/data/catalog";
import { useFeature } from "@/hooks/use-features";
import { NO_FILTERS, type LibrarySearch } from "@/lib/library-search";

const SUGGESTIONS = resolveGames(CATALOG.trending).slice(0, 6);
const MAX_RESULTS = 7;

/** Studios and genres a search names, as links to their games in the library. */
function listsFor(query: string): { label: string; count: number; search: LibrarySearch }[] {
  const q = plain(query);
  if (q.length < 3) return [];
  const studios = new Map<string, number>();
  for (const { developer } of GAMES) {
    if (` ${plain(developer)}`.includes(` ${q}`)) {
      studios.set(developer, (studios.get(developer) ?? 0) + 1);
    }
  }
  return [
    ...GENRES.filter((g) => plain(g.name).startsWith(q)).map((g) => ({
      label: g.name,
      count: g.count,
      search: { ...NO_FILTERS, genre: g.slug },
    })),
    ...[...studios]
      .sort((a, b) => b[1] - a[1])
      .map(([studio, count]) => ({ label: studio, count, search: { ...NO_FILTERS, studio } })),
  ].slice(0, 4);
}

/** Search from anywhere: "/" or Ctrl+K opens it, arrows move, Enter opens the game. */
export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();

  // Letters show at once; results for a search that was typed over are thrown away.
  const q = useDeferredValue(query);
  const discovery = useFeature("discovery");
  const input = useRef<HTMLInputElement>(null);
  const typed = q.trim() !== "";
  const found = typed ? searchGames(q) : SUGGESTIONS;
  const lists = discovery && typed ? listsFor(q) : [];
  const close = typed && found.length === 0 ? closestTitle(q) : undefined;
  const results = found.slice(0, MAX_RESULTS);
  const shown = results[active];

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  function open(slug: string) {
    dialog.current?.close();
    void navigate({ to: "/games/$slug", params: { slug } });
  }

  function leave() {
    dialog.current?.close();
    // Closing hands focus back; the library's own search box must not keep it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (results.length ? (i + step + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Somebody quick is ahead of the results, which follow the typing a moment later.
      const game = q === query ? shown : searchGames(query)[0];
      if (game) open(game.slug);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="search"
      aria-label="Search games"
      onClose={onClose}
      // Beside the panel, or on its glass edge.
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
    >
      <div className="search-pane">
        <div className="search-top">
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={shown ? `${id}-${shown.slug}` : undefined}
            aria-label="Search games"
            placeholder="Title, studio or genre"
            autoComplete="off"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                setQuery("");
                setActive(0);
                input.current?.focus();
              }}
            >
              Clear
            </button>
          )}
          <button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="search-body">
          <div>
            <p className="meta" role="status">
              {typed ? `${found.length} ${found.length === 1 ? "game" : "games"}` : "Start here"}
            </p>
            {results.length > 0 ? (
              <ul id={`${id}-list`} role="listbox" aria-label="Games" className="search-list">
                {results.map((game, i) => (
                  <li
                    key={game.slug}
                    id={`${id}-${game.slug}`}
                    role="option"
                    aria-selected={i === active}
                    onPointerMove={() => setActive(i)}
                    onClick={() => open(game.slug)}
                  >
                    <b>{game.title}</b>
                    <span>{game.genres.map(getGenreLabel).join(", ")}</span>
                    <PainBar pain={game.pain} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="search-none">
                Nothing here called “{q.trim()}”
                {close && (
                  <button type="button" className="btn sm ghost" onClick={() => open(close.slug)}>
                    Did you mean {close.title}
                  </button>
                )}
              </p>
            )}
            {lists.length > 0 && (
              <ul className="chips" aria-label="Lists">
                {lists.map(({ label, count, search }) => (
                  <li key={label}>
                    <Link className="chip" to="/library" search={search} onClick={leave}>
                      {label}
                      <span className="n">{count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {found.length > results.length && (
              <Link
                className="btn sm ghost"
                to="/library"
                search={{ ...NO_FILTERS, q: q.trim() }}
                onClick={leave}
              >
                See all {found.length} in the library
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
          <div className="search-art" aria-hidden="true">
            {shown && (
              <div key={shown.slug}>
                <GameArt game={shown} kind="cover" sizes="420px" eager />
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
