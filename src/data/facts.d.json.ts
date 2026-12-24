import type { GameFacts } from "./facts";

declare const facts: {
  source: string;
  region: string;
  updated: string;
  games: Record<string, GameFacts | undefined>;
};
export default facts;
