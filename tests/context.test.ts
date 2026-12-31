import { describe, expect, it } from "vitest";
import { composeBuilder, makeDimensionKey, resolveEntry } from "../src/core/context.ts";
import type { Entry } from "../src/core/schema.ts";
import { loadFixture } from "./helpers.ts";

const variant = (dimensionKey: string, native: string) => ({
  dimensionKey,
  native,
  romanization: native,
  ipa: native,
  status: "draft" as const,
});

const entry: Entry = {
  id: "e",
  native: "base",
  romanization: "base",
  ipa: "base",
  glossEn: "x",
  layer: "chunks",
  depth: "core",
  status: "draft",
  variants: [
    variant("a=1", "a1-first"),
    variant("b=2", "b2"),
    variant("a=1", "a1-dup"),
    variant("a=1,b=1", "a1b1"),
    variant("a=2,b=2", "a2b2"),
  ],
};

describe("§5 variant fallback", () => {
  it("prefers an exact dimensionKey match", () => {
    expect(resolveEntry(entry, { b: "1", a: "1" })).toMatchObject({ native: "a1b1", via: "exact" });
  });

  it("falls back to the variant matching the most dimensions, ties to the first declared", () => {
    expect(resolveEntry(entry, { a: "1", b: "3" })).toMatchObject({
      native: "a1-first",
      via: "partial",
    });
  });

  it("never picks a variant that contradicts the active context", () => {
    expect(resolveEntry(entry, { a: "3", b: "3" })).toMatchObject({ native: "base", via: "base" });
  });

  it("builds sorted dimension keys", () => {
    expect(makeDimensionKey({ z: "1", a: "2" })).toBe("a=2,z=1");
  });
});

describe("fixed-frame builders", () => {
  it("uses the context frame and resolved slot entries", () => {
    const pack = loadFixture();
    const group = pack.builderGroups[0];
    if (!group) throw new Error("fixture has no builder");
    const ctx = { formality: "casual", addresseeNumber: "one" };
    expect(composeBuilder(group, { item: "v.tea" }, pack.entries, ctx)).toEqual({
      native: "چای رید",
      romanization: "chay rid",
      ipa: "tʃaj rid",
      glossEn: "want tea",
    });
  });
});
