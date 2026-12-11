import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Spring Boot backend (see backend/). In development, Vite serves the React app on
// http://localhost:5173 and forwards API and image requests to Spring Boot.
const backendUrl = process.env["BACKEND_URL"] ?? "http://127.0.0.1:8090";

export default defineConfig({
  plugins: [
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
    },
  },
  build: {
    // `npm run build` writes the finished site straight into Spring Boot's static folder,
    // so the Java app serves the React app and the API from one address.
    outDir: "backend/src/main/resources/static",
    emptyOutDir: true,
  },
});
