/** Writes editor JSON Schemas generated from the Zod source of truth. */
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { LanguagePackSchema, TripBundleSchema } from "../src/core/schema.ts";

const outDir = resolve(import.meta.dirname, "../schema");
for (const [name, schema] of [
  ["language-pack", LanguagePackSchema],
  ["trip-bundle", TripBundleSchema],
] as const) {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  writeFileSync(join(outDir, `${name}.schema.json`), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`schema/${name}.schema.json`);
}
