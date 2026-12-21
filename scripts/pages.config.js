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
  "src/data/catalog.json": ['"/images/', `"${base}images/`],
  "src/lib/api.ts": [
    'const method = options.method ?? "GET";',
    `if (path) throw new ApiError("This is a preview. Accounts, reviews and messages are switched off here.", 0);
     const method = options.method ?? "GET";`,
  ],
};

export default mergeConfig(site, {
  root,
  base,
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
