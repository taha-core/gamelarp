import { createFileRoute } from "@tanstack/react-router";
import { FeaturedStage } from "@/components/home/FeaturedStage";
import {
  FreshDrops,
  Lanes,
  PainChart,
  Pitch,
  QuickPicks,
  Spill,
  TitleStrip,
  Trending,
} from "@/components/home/sections";
import { Page } from "@/components/Page";

const TITLE = "GameLarp — Find Your Next Larp";
const DESCRIPTION =
  "Browse 60 legendary and hidden-gem games, check the pain level and drop your own review.";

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

function HomePage() {
  return (
    <Page className="home">
      <FeaturedStage />
      <Pitch />
      <FreshDrops />
      <PainChart />
      <TitleStrip />
      <Trending />
      <Lanes />
      <QuickPicks />
      <Spill />
    </Page>
  );
}
