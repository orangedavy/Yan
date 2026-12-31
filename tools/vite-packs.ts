/**
 * Vite plugin that ships the packs listed in `packs/build.json` (or the file named by
 * `YAN_PACKS_CONFIG`, e.g. `packs/build.fixtures.json` for the e2e stub-pack build):
 * - validates each pack at draft tier and fails the build on blockers;
 * - serves pack JSON + audio in dev and emits them into `dist/packs/<id>/` on build;
 * - exposes `virtual:yan-packs` (pack index, bundles, native font stack) and
 *   `virtual:yan-fonts` (font CSS imports), so the shell never names a language.
 */
import { createReadStream, readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import type { Plugin } from "vite";
import { type LanguagePack, type TripBundle, TripBundleSchema } from "../src/core/schema.ts";
import { classify, validateBundle, validatePack } from "./validator/validate.ts";

interface BuildConfig {
  packs: string[];
  bundles: string[];
  nativeFonts: Array<{ family: string; css: string[] }>;
}

export interface PackIndexItem {
  id: string;
  languageName: string;
  nativeName: string;
  speechLang: string;
  scriptDirection: "ltr" | "rtl";
  /** Path under the app base URL, ending in "/". */
  path: string;
}

const PACKS_VIRTUAL = "virtual:yan-packs";
const FONTS_VIRTUAL = "virtual:yan-fonts";
const MIME: Record<string, string> = {
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
};

interface LoadedPack {
  pack: LanguagePack;
  dir: string;
}

const configFile = (root: string) =>
  resolve(root, process.env.YAN_PACKS_CONFIG ?? "packs/build.json");

function loadAll(root: string) {
  const packsDir = join(root, "packs");
  const config: BuildConfig = JSON.parse(readFileSync(configFile(root), "utf8"));
  const loaded: LoadedPack[] = [];
  const errors: string[] = [];

  for (const rel of config.packs) {
    const dir = join(packsDir, rel);
    const raw = JSON.parse(readFileSync(join(dir, "pack.json"), "utf8"));
    const { pack, issues } = validatePack(raw, { packDir: dir });
    for (const i of classify(issues, "draft").filter((x) => x.severity === "blocker"))
      errors.push(`${rel}: [${i.code}] ${i.path}: ${i.message}`);
    if (pack) loaded.push({ pack, dir });
  }

  const ids = new Set(loaded.map((l) => l.pack.id));
  if (ids.size !== loaded.length) errors.push("packs/build.json lists duplicate pack ids");
  const bundles: TripBundle[] = [];
  for (const rel of config.bundles) {
    const raw = JSON.parse(readFileSync(join(packsDir, rel), "utf8"));
    for (const i of validateBundle(raw, ids)) errors.push(`${rel}: [${i.code}] ${i.message}`);
    const parsed = TripBundleSchema.safeParse(raw);
    if (parsed.success) bundles.push(parsed.data);
  }
  if (errors.length > 0)
    throw new Error(`Pack validation failed (draft tier):\n  ${errors.join("\n  ")}`);
  return { config, loaded, bundles };
}

const indexItem = ({ pack }: LoadedPack): PackIndexItem => ({
  id: pack.id,
  languageName: pack.languageName,
  nativeName: pack.nativeName,
  speechLang: pack.speechLang,
  scriptDirection: pack.scriptDirection,
  path: `packs/${pack.id}/`,
});

export function yanPacks(): Plugin {
  let root = process.cwd();
  let base = "/";
  let state: ReturnType<typeof loadAll> | null = null;
  const current = () => {
    state ??= loadAll(root);
    return state;
  };

  return {
    name: "yan-packs",
    configResolved(config) {
      root = config.root;
      base = config.base;
    },
    buildStart() {
      state = loadAll(root);
      this.addWatchFile(configFile(root));
    },
    resolveId(id) {
      if (id === PACKS_VIRTUAL || id === FONTS_VIRTUAL) return `\0${id}`;
      return null;
    },
    load(id) {
      if (id === `\0${FONTS_VIRTUAL}`) {
        return current()
          .config.nativeFonts.flatMap((f) => f.css)
          .map((css) => `import ${JSON.stringify(css)};`)
          .join("\n");
      }
      if (id === `\0${PACKS_VIRTUAL}`) {
        const { config, loaded, bundles } = current();
        const fontStack = config.nativeFonts.map((f) => JSON.stringify(f.family)).join(", ");
        return [
          `export const packs = ${JSON.stringify(loaded.map(indexItem))};`,
          `export const bundles = ${JSON.stringify(bundles)};`,
          `export const nativeFontStack = ${JSON.stringify(fontStack)};`,
        ].join("\n");
      }
      return null;
    },
    configureServer(server) {
      server.watcher.add(join(root, "packs"));
      server.watcher.on("change", (file) => {
        if (file.startsWith(join(root, "packs"))) state = null;
      });
      server.middlewares.use((req, res, next) => {
        let url: string;
        try {
          url = decodeURIComponent((req.url ?? "").split("?")[0] ?? "");
        } catch {
          return next();
        }
        const prefix = `${base}packs/`;
        if (!url.startsWith(prefix)) return next();
        const [packId, ...rest] = url.slice(prefix.length).split("/");
        const entry = current().loaded.find((l) => l.pack.id === packId);
        if (!entry) return next();
        const file = resolve(entry.dir, rest.join("/"));
        const rel = relative(entry.dir, file);
        if (!rel || rel.startsWith("..") || isAbsolute(rel)) return next();
        try {
          if (!statSync(file).isFile()) return next();
        } catch {
          return next();
        }
        res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
        createReadStream(file)
          .on("error", (err) => next(err))
          .pipe(res);
      });
    },
    generateBundle() {
      for (const { pack, dir } of current().loaded) {
        this.emitFile({
          type: "asset",
          fileName: `packs/${pack.id}/pack.json`,
          source: JSON.stringify(pack),
        });
        for (const clip of Object.values(pack.audioManifest)) {
          this.emitFile({
            type: "asset",
            fileName: `packs/${pack.id}/audio/${clip.filePath}`,
            source: readFileSync(join(dir, "audio", clip.filePath)),
          });
        }
      }
    },
  };
}
