import { describe, expect, it } from "vitest";
import { checkNumberAnswer, checkTextAnswer, parseNumber } from "../src/app/drills.ts";
import { nextLesson } from "../src/app/progress.ts";
import { repairEntryIds } from "../src/app/repair.ts";
import { searchEntries } from "../src/app/search.ts";
import { chunkText, pickVoice } from "../src/app/speech.ts";
import { sanitizeAppState, sanitizePackState } from "../src/app/store.ts";
import { loadFixture } from "./helpers.ts";

describe("device voice selection", () => {
  const v = (lang: string, localService = true) => ({ lang, localService, name: lang });

  it("prefers an exact tag, then the same primary language, local voices only", () => {
    expect(pickVoice([v("ab-YY"), v("ab-XX")], "ab-XX")?.lang).toBe("ab-XX");
    expect(pickVoice([v("ab_YY")], "ab-XX")?.lang).toBe("ab_YY");
    expect(pickVoice([v("ab-XX", false)], "ab-XX")).toBeUndefined();
    expect(pickVoice([v("cd-XX")], "ab-XX")).toBeUndefined();
  });

  it("splits long text into short utterances without losing words", () => {
    const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkText(text, 50);
    expect(chunks.every((c) => c.length <= 50)).toBe(true);
    expect(chunks.join(" ").split(/\s+/)).toEqual(text.split(" "));
  });
});

describe("pack search", () => {
  const pack = loadFixture();
  const formal = { formality: "formal", addresseeNumber: "one" };
  const glosses = (q: string, ctx: Record<string, string> = formal) =>
    searchEntries(pack, q, ctx).map((h) => h.entry.glossEn);

  it("matches native, romanization, informal spellings, and gloss", () => {
    expect(glosses("قهوا")[0]).toBe("coffee");
    expect(glosses("QAHWA")[0]).toBe("coffee");
    expect(glosses("koo")[0]).toBe("where");
    expect(glosses("sold")).toContain("sold out");
    expect(glosses("   ")).toEqual([]);
  });

  it("searches the variant shown for the active context", () => {
    expect(glosses("salu", formal)).toEqual([]);
    expect(glosses("salu", { formality: "casual", addresseeNumber: "one" })).toContain(
      "hello (polite)",
    );
  });
});

describe("drill answers", () => {
  it("accepts numbers written with any decimal digits", () => {
    expect(parseNumber("١٢")).toBe(12);
    expect(parseNumber("１２")).toBe(12);
    expect(checkNumberAnswer(" 12 ", "12")).toBe(true);
    expect(checkNumberAnswer("21", "12")).toBe(false);
    expect(checkNumberAnswer("", "12")).toBe(false);
  });

  it("compares dictation case- and spacing-insensitively but requires an answer", () => {
    expect(checkTextAnswer("  KU ", "ku")).toBe(true);
    expect(checkTextAnswer("", "")).toBe(false);
  });
});

describe("saved state", () => {
  const pack = loadFixture();

  it("drops unknown lessons and context options, keeping valid choices", () => {
    const s = sanitizePackState(
      {
        completedLessonIds: ["l.1", "gone", "l.1"],
        context: { formality: "casual", addresseeNumber: "nope", removed: "x" },
        showIpa: false,
        playbackRate: 3,
      },
      pack,
    );
    expect(s).toEqual({
      v: 1,
      completedLessonIds: ["l.1"],
      context: { formality: "casual", addresseeNumber: "one" },
      showIpa: false,
      showRomanization: true,
      playbackRate: 1,
    });
  });

  it("falls back to the first bundled pack when the saved one is gone", () => {
    expect(sanitizeAppState({ activePackId: "gone" }, ["a", "b"]).activePackId).toBe("a");
    expect(sanitizeAppState(null, []).activePackId).toBeNull();
  });
});

describe("navigation helpers", () => {
  const pack = loadFixture();

  it("uses repair-script phrases for the Quick Repair bar", () => {
    expect(repairEntryIds(pack)).toEqual(["x.slow", "x.repeat", "x.write", "x.point"]);
    pack.scripts = pack.scripts.filter((s) => s.category !== "repair");
    expect(repairEntryIds(pack)).toEqual(["x.repeat", "x.slow"]);
  });

  it("suggests the next lesson whose prerequisites are complete", () => {
    expect(nextLesson(pack.lessons, new Set())?.id).toBe("l.1");
    expect(nextLesson(pack.lessons, new Set(["l.1", "l.3"]))?.id).toBe("l.2");
    expect(nextLesson(pack.lessons, new Set(pack.lessons.map((l) => l.id)))).toBeUndefined();
  });
});
