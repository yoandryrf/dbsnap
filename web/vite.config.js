import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The build goes to ../static, which the Go binary embeds. Fixed file names keep its diffs small,
// and nothing is inlined because the page's security policy only allows files from the server.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../static",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      output: { entryFileNames: "app.js", assetFileNames: (file) => (file.names[0]?.endsWith(".css") ? "app.css" : "[name][extname]") },
    },
  },
});
