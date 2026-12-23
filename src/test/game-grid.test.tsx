import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { expect, it, vi } from "vitest";
import { GameGrid } from "@/components/GameGrid";
import { GAMES, type Game } from "@/data/catalog";

vi.mock("@/components/GameCard", () => ({
  GameCard: ({ game }: { game: Game }) => <a href={`#${game.slug}`}>{game.title}</a>,
}));

it("opens a long list 60 games at a time and remembers how far when you come back", () => {
  const games = GAMES.slice(0, 130);
  const list = createRef<HTMLUListElement>();
  const grid = <GameGrid games={games} list={list} />;
  const page = render(grid);
  expect(list.current?.children).toHaveLength(60);

  fireEvent.click(screen.getByText("Show 60 more"));
  expect(list.current?.children).toHaveLength(120);
  expect(document.activeElement).toHaveTextContent(games[60]!.title);

  page.unmount();
  render(grid);
  fireEvent.click(screen.getByText("Show 10 more"));
  expect(list.current?.children).toHaveLength(130);
  expect(screen.queryByText(/^Show/)).toBeNull();
});
