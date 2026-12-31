/**
 * PRD §8.8 universality scan: shell source must not branch on pack/language
 * identity or contain target-language strings. Banned tokens are derived from
 * whatever packs exist, so this file itself stays language-agnostic.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import type { LanguagePack } from "../../src/core/schema.ts";
import type { Issue } from "./validate.ts";

const SCANNED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".html"]);
/**
 * Identity fields: comparing them with a literal (or switching on them) hard-codes a
 * specific language. Variable-to-variable comparisons (e.g. voice matching) are fine.
 */
const LANGUAGE_FIELDS = String.raw`\.(?:languageName|nativeName|speechLang|romanizationSystem)\b`;
const PACK_ID = String.raw`(?:\bpackId\b|\b\w*(?:[Pp]ack|[Bb]undle)\w*\??\.id\b)`;
const IDENTITY = `(?:${LANGUAGE_FIELDS}|${PACK_ID})`;
const CMP = "(?:===|!==|==|!=)";
const LITERAL = "[\"'`]";
const IDENTITY_BRANCH = new RegExp(
  [
    String.raw`${IDENTITY}\s*${CMP}\s*${LITERAL}`,
    String.raw`${LITERAL}\s*${CMP}\s*[\w.?]*${IDENTITY}`,
    String.raw`${IDENTITY}\s*\.\s*(?:startsWith|endsWith|includes|match|localeCompare)\(\s*${LITERAL}`,
    String.raw`switch\s*\([^)]*${IDENTITY}\s*\)`,
  ].join("|"),
);
/** Scripts that never identify a target language here: Latin, shared punctuation/digits, combining marks. */
const NEUTRAL_SCRIPTS = /[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
/** Shorter romanized words collide with English UI copy (e.g. "are", "mai"). */
const MIN_TOKEN_LENGTH = 5;

export function listSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...listSourceFiles(full));
    else if (SCANNED_EXTENSIONS.has(extname(name)) && !/\.test\.[jt]sx?$/.test(name))
      files.push(full);
  }
  return files;
}

function packTokens(packs: readonly LanguagePack[]) {
  const words = new Set<string>();
  const literals = new Set<string>();
  const scriptChars = new Set<string>();
  for (const pack of packs) {
    for (const w of [pack.languageName, pack.nativeName]) words.add(w.toLowerCase());
    for (const l of [pack.id, pack.speechLang, pack.speechLang.split("-")[0] ?? ""])
      literals.add(l);
    const strings = Object.values(pack.entries).flatMap((e) => [
      e.native,
      e.romanization,
      ...(e.variants ?? []).flatMap((v) => [v.native, v.romanization]),
    ]);
    for (const s of strings) {
      if (s.length >= MIN_TOKEN_LENGTH) words.add(s.toLowerCase());
      for (const ch of s) if (/\p{L}/u.test(ch) && !NEUTRAL_SCRIPTS.test(ch)) scriptChars.add(ch);
    }
  }
  literals.delete("");
  return { words, literals, scriptChars };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function scanUniversality(
  sourceDir: string,
  packs: readonly LanguagePack[],
  rootDir: string = sourceDir,
): Issue[] {
  const { words, literals, scriptChars } = packTokens(packs);
  const wordRes = [...words].map((w) => ({
    w,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`, "iu"),
  }));
  const literalRe =
    literals.size > 0
      ? new RegExp(`["'\`](?:${[...literals].map(escapeRe).join("|")})["'\`]`, "i")
      : null;

  const issues: Issue[] = [];
  for (const file of listSourceFiles(sourceDir)) {
    const rel = relative(rootDir, file);
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        const path = `${rel}:${i + 1}`;
        const flag = (message: string) =>
          issues.push({ code: "universality", path, message, blocksAt: "verified" });
        if (IDENTITY_BRANCH.test(line)) flag("branches on pack/language identity");
        if (literalRe?.test(line)) flag("hard-coded pack id or language tag literal");
        const char = [...line].find((ch) => scriptChars.has(ch));
        if (char) flag(`contains target-language script character "${char}"`);
        const hit = wordRes.find(({ re }) => re.test(line));
        if (hit) flag(`contains target-language string "${hit.w}"`);
      });
  }
  return issues;
}
