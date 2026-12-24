import { fireEvent, render } from "@testing-library/react";
import { expect, it } from "vitest";
import { splitCatalog } from "../../scripts/split-catalog";
import { GameArt } from "@/components/GameArt";
import catalog from "@/data/catalog.json";
import trailers from "@/data/trailers.json";

const { light, files } = splitCatalog(catalog, trailers);
const details = Object.assign({}, ...files) as (typeof files)[number];

it("puts every game back together as it was, with its trailer", () => {
  expect(light.games).toHaveLength(catalog.games.length);
  light.games.forEach((game, i) => {
    const trailer = trailers[game.slug];
    expect({ ...game, ...details[game.slug] }).toEqual({
      ...catalog.games[i],
      ...(trailer ? { trailer } : {}),
    });
  });
});

it("leaves out of the lists what only a game's own page shows", () => {
  for (const game of light.games) {
    expect(game).not.toHaveProperty("reqMin");
    expect(game).not.toHaveProperty("description");
    expect(JSON.stringify(game)).not.toContain("https:");
  }
  const shots = catalog.games.reduce((sum, game) => sum + game.screenshots.length, 0);
  expect(light.shots).toBe(shots);
});

it("shows Steam's large banner with the small one here to fall back on", () => {
  const game = catalog.games.find((g) => g.slug === "dota-2")!;
  const { container } = render(<GameArt game={game} kind="hero" sizes="100vw" />);
  const img = container.querySelector("img")!;
  expect(img.srcset).toBe(`/images/dota-2/hero-960.webp 960w, ${game.heroUrl} 1920w`);
  fireEvent.error(img);
  expect(img.getAttribute("src")).toBe("/images/dota-2/hero-960.webp");
  expect(img.srcset).toBe("");
});

it("picks the copies each kind of picture has", () => {
  const set = (slug: string, kind: "cover" | "hero" | "shot", games = catalog.games) => {
    const game = games.find((g) => g.slug === slug)!;
    return render(<GameArt game={game} kind={kind} sizes="1px" />).container.querySelector("img")!;
  };
  expect(set("dota-2", "cover").srcset).toBe(
    "/images/dota-2/cover-120.webp 120w, /images/dota-2/cover-480.webp 480w",
  );
  expect(set("elden-ring", "cover").srcset).toBe(
    "/images/elden-ring/cover-120.webp 120w, /images/elden-ring/cover-360.webp 360w, /images/elden-ring/cover.jpg 600w",
  );
  expect(set("elden-ring", "shot").srcset).toMatch(
    /^\/images\/elden-ring\/screenshot-01-800\.webp 800w, /,
  );
  expect(set("hades", "hero").srcset).toBe(
    "/images/hades/hero-960.webp 960w, /images/hades/hero-1920.webp 1920w",
  );
  expect(set("dota-2", "shot").srcset).toMatch(
    /\.600x338\.jpg 600w, https:.*\.1920x1080\.jpg 1920w$/,
  );
  // Before the details are here, and for a game without a screenshot for everybody.
  expect(set("dota-2", "shot", light.games).getAttribute("src")).toBe(
    "/images/dota-2/hero-960.webp",
  );
  expect(set("dota-2", "hero", light.games).getAttribute("src")).toBe(
    "/images/dota-2/hero-960.webp",
  );
});
