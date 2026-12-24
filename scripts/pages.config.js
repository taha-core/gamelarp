// The browse-only site for GitHub Pages, which can't run the Java server or the database.
// Build: npx vite build --config scripts/pages.config.js   (writes ../pages-preview)
import path from "node:path";
import { cpSync, copyFileSync, writeFileSync } from "node:fs";
import { mergeConfig } from "vite";
import site from "../vite.config.ts";

const base = "/gamelarp/"; // the repository's name: https://<user>.github.io/gamelarp/
const root = path.resolve(import.meta.dirname, "..");
const outDir = path.resolve(root, "../pages-preview");

// Each edit must match, so a change in the source stops the build and not the site.
const edits = {
  "src/router.tsx": ["createRouter({", `createRouter({ basepath: "${base}",`],
};

// This site has no server to ask, and GitHub packs the files itself.
const server = ["early-answers", "packed-copies"];
site.plugins = site.plugins.filter((plugin) => !server.includes(plugin.name));

export default mergeConfig(site, {
  root,
  base,
  // Switches off everything that needs the server (src/lib/mode.ts).
  define: { "import.meta.env.VITE_PREVIEW": JSON.stringify("1") },
  build: { outDir, emptyOutDir: true },
  plugins: [
    {
      name: "github-pages",
      enforce: "pre",
      transform(code, id) {
        const edit = edits[path.relative(root, id.split("?")[0]).replaceAll("\\", "/")];
        if (!edit) return;
        if (!code.includes(edit[0])) this.error(`"${edit[0]}" is gone from ${id}`);
        return { code: code.replaceAll(...edit), map: null };
      },
      closeBundle() {
        cpSync(path.join(root, "backend/src/main/resources/public/images"), `${outDir}/images`, {
          recursive: true,
        });
        copyFileSync(`${outDir}/index.html`, `${outDir}/404.html`); // opens links to inner pages
        writeFileSync(`${outDir}/.nojekyll`, "");
      },
    },
  ],
});
