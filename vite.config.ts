import { defineConfig } from "vite";

// Relative base so the same build works on Vercel and inside an itch.io frame.
export default defineConfig({
  base: "./",
  build: { chunkSizeWarningLimit: 900 },
});
