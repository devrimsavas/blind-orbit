// Builds the cockpit model with its baked shadows: npm run bake
// Run it again after changing anything in tools/cockpit or dashboardLayout.ts.
import { writeFileSync } from "node:fs";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  // Its own cache, so baking never disturbs a running "npm run dev".
  cacheDir: "node_modules/.vite-bake",
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { buildCockpitFile } = await vite.ssrLoadModule("/tools/cockpit/build.ts");
const file = buildCockpitFile();
writeFileSync("public/models/cockpit.bin", file);
console.log(`public/models/cockpit.bin: ${Math.round(file.length / 1024)} KB`);
await vite.close();
