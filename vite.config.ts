import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type HtmlTagDescriptor, type Plugin } from "vite";
import { gameDetails } from "./scripts/split-catalog.ts";

// The Spring Boot backend (see backend/). In development, Vite serves the React app on
// http://localhost:5173 and forwards API and image requests to Spring Boot.
const backendUrl = process.env["BACKEND_URL"] ?? "http://127.0.0.1:8090";

/** Asks for what src/lib/early.ts waits for together with the scripts, so waiting costs nothing. */
const earlyAnswers: Plugin = {
  name: "early-answers",
  transformIndexHtml: () =>
    ["/api/catalog", "/api/features"].map(
      (path) =>
        ({
          tag: "link",
          attrs: {
            rel: "preload",
            href: `${process.env["VITE_API_ORIGIN"] ?? ""}${path}`,
            as: "fetch",
            crossorigin: true,
          },
          injectTo: "head",
        }) satisfies HtmlTagDescriptor,
    ),
};

export default defineConfig({
  plugins: [
    earlyAnswers,
    gameDetails(),
    // Generates src/routeTree.gen.ts from the files in src/routes and code-splits each page.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    // Resolves the "@/..." imports from the paths in tsconfig.json.
    tsconfigPaths: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": backendUrl,
      "/images": backendUrl,
      "/media": backendUrl,
    },
  },
  build: {
    // `npm run build` writes the finished site straight into Spring Boot's static folder,
    // so the Java app serves the React app and the API from one address.
    outDir: "backend/src/main/resources/static",
    emptyOutDir: true,
  },
});
