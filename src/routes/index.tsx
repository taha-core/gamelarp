import { createFileRoute } from "@tanstack/react-router";
import { FeaturedStage } from "@/components/home/FeaturedStage";
import { PickYourPain } from "@/components/home/PickYourPain";
import {
  FreshDrops,
  Lanes,
  Cast,
  PainChart,
  QuickPicks,
  Spill,
  StartHere,
} from "@/components/home/sections";
import { Page } from "@/components/Page";
import { CATALOG, GAMES } from "@/data/catalog";

const TITLE = "GameLarp — Find Your Next Larp";
const DESCRIPTION = `${GAMES.length} games rated by how much they hurt. Check the pain level, the hours and real screenshots, then post your own review.`;

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

/** Sections can be left out under Admin, Home page. */
const shown = (section: string) => !CATALOG.hidden?.includes(section);

function HomePage() {
  return (
    <Page className="home">
      <FeaturedStage />
      {shown("wall") && <PickYourPain />}
      {shown("fresh") && <FreshDrops />}
      {shown("top") && <PainChart />}
      {shown("start") && <StartHere />}
      {shown("lanes") && <Lanes />}
      {shown("picks") && <QuickPicks />}
      {shown("cast") && <Cast />}
      {shown("spill") && <Spill />}
    </Page>
  );
}
