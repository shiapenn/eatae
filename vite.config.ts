import { defineConfig, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { statSync } from "node:fs";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  cacheDir: ".vite-cache-v4",
  server: {
    host: "::",
    port: 8080,
    // Workspace file updates do not reliably emit native filesystem events.
    // Polling invalidates Vite's transformed-module cache on real source changes.
    watch: { usePolling: true, interval: 250 },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    {
      name: "eatae-source-freshness",
      apply: "serve",
      configureServer(server: ViteDevServer) {
        const servedMtimes = new Map<string, number>();
        server.middlewares.use((req, _res, next) => {
          const pathname = req.url?.split("?")[0];
          if (pathname?.startsWith("/src/")) {
            const file = path.resolve(server.config.root, `.${decodeURIComponent(pathname)}`);
            if (file.startsWith(`${server.config.root}/src/`)) {
              try {
                const mtime = statSync(file).mtimeMs;
                if (servedMtimes.get(file) !== mtime) {
                  // Revalidate real Vite transforms after missed watcher events.
                  // Do not rewrite sources or substitute browser modules.
                  for (const module of server.moduleGraph.getModulesByFile(file) ?? []) {
                    server.moduleGraph.invalidateModule(module);
                  }
                  servedMtimes.set(file, mtime);
                }
              } catch {
                /* Missing paths are handled by Vite normally. */
              }
            }
          }
          next();
        });
      },
    },
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
