// Builds each widget into one self-contained HTML file in dist/ (MCP Apps resources are a single document).
// apps/server reads dist/<name>.html and serves it as ui://nana/<name>.html.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const WIDGETS = ["quote-card", "profile-card", "chart-card"];
mkdirSync("dist", { recursive: true });
const css = readFileSync("src/card.css", "utf8");

for (const w of WIDGETS) {
  const out = await build({
    entryPoints: [`src/${w}.ts`],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none",
  });
  // "</script" inside the bundle would end the tag early.
  const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nana</title><style>${css}</style></head><body><main id="root"></main><script>${js}</script></body></html>`;
  writeFileSync(`dist/${w}.html`, html);
  console.log(`dist/${w}.html ${(html.length / 1024).toFixed(0)} KB`);
}
