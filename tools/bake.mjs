// Builds the cockpit and ship models with their baked shadows: npm run bake
// Run it again after changing anything in tools/models or dashboardLayout.ts.
import { writeFileSync } from "node:fs";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  // Its own cache, so baking never disturbs a running "npm run dev".
  cacheDir: "node_modules/.vite-bake",
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { buildModels } = await vite.ssrLoadModule("/tools/models/build.ts");
for (const [name, file] of Object.entries(buildModels())) {
  writeFileSync(`public/models/${name}.bin`, file);
  console.log(`public/models/${name}.bin: ${Math.round(file.length / 1024)} KB`);
}
await vite.close();
