import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { filedUnder, type Game } from "@/data/catalog";
import { factsOf } from "@/data/facts";
import rawTrailers from "@/data/trailers.json";

const TRAILERS = rawTrailers as Record<string, { name: string; hls: string }>;
const HLS = "application/vnd.apple.mpegurl";

/** The official trailer, streamed from Steam. This file loads when somebody asks for a trailer. */
export default function Trailer({ game, onClose }: { game: Game; onClose: () => void }) {
  const trailer = game.trailer ?? filedUnder(TRAILERS, game.slug);
  const [broken, setBroken] = useState(false);
  const app = factsOf(game)?.app;
  useEffect(() => {
    // Safari, and Chrome and Edge since 2025, play this kind of stream themselves.
    if (!document.createElement("video").canPlayType(HLS)) setBroken(true);
  }, []);
  return (
    <Sheet title={trailer?.name ?? game.title} onClose={onClose} className="trailer">
      {(close) => (
        <>
          {broken || !trailer ? (
            <p role="alert">This browser can&apos;t play the trailer here. Steam&apos;s page can</p>
          ) : (
            <video
              controls
              playsInline
              preload="metadata"
              poster={game.heroUrl ?? undefined}
              onError={() => setBroken(true)}
            >
              <source src={trailer.hls} type={HLS} onError={() => setBroken(true)} />
            </video>
          )}
          <p className="meta">Streamed from Steam, without captions</p>
          <div className="form-end">
            {app && (
              <a
                className="btn"
                href={`https://store.steampowered.com/app/${app}/`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Watch it on Steam
              </a>
            )}
            <button type="button" className="btn ghost" onClick={close}>
              Close
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
