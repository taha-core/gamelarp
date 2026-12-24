import rawCutouts from "./cutouts.json";
import { LINEUP } from "./lineup";
import { backdropSizes, cutoutUrl, type Cutout } from "./scene-files";

/**
 * Asks for the first scene's background on the home page while the server is still being asked for
 * the catalog, so the art is there together with the title.
 * shortcut: goes by the built-in lineup, so with another first game under Admin, Home page this is
 * one picture too many; have the server name the game in index.html if that becomes common.
 */
export function askForArt() {
  const scene = (rawCutouts as Record<string, Cutout | undefined>)[LINEUP[0]!]?.backdrop;
  if (!scene || window.location.pathname !== import.meta.env.BASE_URL) return;
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.fetchPriority = "high";
  link.imageSizes = backdropSizes({ backdrop: scene });
  link.imageSrcset = scene.copies.map((w) => `${cutoutUrl(scene.src, w)} ${w}w`).join(", ");
  document.head.append(link);
}
