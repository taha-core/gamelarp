import { Search } from "lucide-react";
import { useDeferredValue, useId, useState, type KeyboardEvent } from "react";
import { GameArt } from "@/components/GameArt";
import { searchGames, type Game } from "@/data/catalog";

/** A search box that picks one game: type, arrow to it, Enter. */
export function GamePicker({
  label,
  exclude = [],
  onPick,
}: {
  label: string;
  exclude?: readonly string[];
  onPick: (game: Game) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const q = useDeferredValue(query);
  const id = useId();
  const find = (text: string) =>
    searchGames(text)
      .filter((game) => !exclude.includes(game.slug))
      .slice(0, 6);
  const found = find(q);
  const current = found[active];

  function pick(game: Game) {
    setQuery("");
    setActive(0);
    onPick(game);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (found.length ? (i + step + found.length) % found.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Somebody quick is ahead of the list, which follows the typing a moment later.
      const game = q === query ? current : find(query)[0];
      if (game) pick(game);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
    }
  }

  return (
    <div className="picker">
      <label className="field-icon">
        <Search aria-hidden="true" />
        <input
          type="search"
          role="combobox"
          aria-label={label}
          placeholder={label}
          autoComplete="off"
          aria-expanded={found.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={current ? `${id}-${current.slug}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      {found.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label="Games">
          {found.map((game, i) => (
            <li
              key={game.slug}
              id={`${id}-${game.slug}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              onClick={() => pick(game)}
            >
              <GameArt game={game} kind="cover" sizes="32px" />
              {game.title}
              <span className="n">{game.year}</span>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && found.length === 0 && (
        <p className="meta" role="status">
          No game called “{q.trim()}”
        </p>
      )}
    </div>
  );
}
