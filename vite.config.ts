import { defineConfig } from "vite";
export default defineConfig({
  build: { rollupOptions: { input: ["index.html", "bluetooth/index.html", "geo/index.html"] } },
});
