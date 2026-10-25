import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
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
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
