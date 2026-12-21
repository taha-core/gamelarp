import { useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { GameArt, PainBar } from "@/components/GameArt";
import { CATALOG, getGenreLabel, resolveGames, searchGames } from "@/data/catalog";

const SUGGESTIONS = resolveGames(CATALOG.trending).slice(0, 6);
const MAX_RESULTS = 7;

/** Search from anywhere: "/" or Ctrl+K opens it, arrows move, Enter opens the game. */
export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();

  const typed = query.trim() !== "";
  const found = typed ? searchGames(query) : SUGGESTIONS;
  const results = found.slice(0, MAX_RESULTS);
  const shown = results[active];

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  function open(slug: string) {
    dialog.current?.close();
    void navigate({ to: "/games/$slug", params: { slug } });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (results.length ? (i + step + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (shown) open(shown.slug);
    }
  }

  return (
    <dialog ref={dialog} className="search" aria-label="Search games" onClose={onClose}>
      <div className="search-top">
        <Search aria-hidden="true" />
        <input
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
        <button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="search-body">
        <div>
          <p className="meta" role="status">
            {typed ? `${found.length} ${found.length === 1 ? "game" : "games"}` : "Trending now"}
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
            <p className="search-none">Nothing here called “{query.trim()}”</p>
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
    </dialog>
  );
}
