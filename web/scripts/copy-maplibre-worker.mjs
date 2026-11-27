// MapLibre 6 charge un web worker séparé. Le bundler ne le publie pas : on le copie
// dans public/ (à chaque dev/build, pour rester aligné sur la version installée).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/package.json"));
const target = join(import.meta.dirname, "..", "public", "maplibre");
mkdirSync(target, { recursive: true });
copyFileSync(join(dist, "dist", "maplibre-gl-worker.mjs"), join(target, "maplibre-gl-worker.mjs"));
