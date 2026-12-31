/** Renders public/icons/icon.svg into the PNG sizes the web manifest needs. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const dir = resolve(import.meta.dirname, "../public/icons");
const svg = readFileSync(resolve(dir, "icon.svg"), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, padding] of [
  ["icon-192.png", 192, 0],
  ["icon-512.png", 512, 0],
  // Maskable icons keep content inside the central 80% safe zone.
  ["icon-maskable-512.png", 512, 0.12],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  const inset = Math.round(size * padding);
  await page.setContent(
    `<body style="margin:0;background:#1f2a44"><div style="padding:${inset}px">${svg.replace("<svg", `<svg width="${size - 2 * inset}" height="${size - 2 * inset}"`)}</div></body>`,
  );
  await page.screenshot({ path: resolve(dir, name), omitBackground: false });
  console.log(name);
}
await browser.close();
