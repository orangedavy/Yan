/**
 * Local-only persistence (PRD §7): per-pack progress and display settings in
 * IndexedDB, with versioned sanitising so pack edits never break saved state.
 */
import { del, get, keys, set } from "idb-keyval";
import { defaultContext } from "../core/context.ts";
import type { LanguagePack } from "../core/schema.ts";

export const PLAYBACK_RATES = [0.75, 1] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export interface PackState {
  v: 1;
  completedLessonIds: string[];
  context: Record<string, string>;
  showIpa: boolean;
  showRomanization: boolean;
  playbackRate: PlaybackRate;
}

export interface AppState {
  v: 1;
  activePackId: string | null;
}

const PACK_PREFIX = "yan:pack:";
const APP_KEY = "yan:app";

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** Coerce any stored value (older versions, imports, removed lessons/options) to a valid state. */
export function sanitizePackState(raw: unknown, pack: LanguagePack): PackState {
  const r = isRecord(raw) ? raw : {};
  const lessonIds = new Set(pack.lessons.map((l) => l.id));
  const completed = Array.isArray(r.completedLessonIds)
    ? r.completedLessonIds.filter((id): id is string => typeof id === "string" && lessonIds.has(id))
    : [];
  const stored = isRecord(r.context) ? r.context : {};
  const context = defaultContext(pack.contextDimensions);
  for (const dim of pack.contextDimensions) {
    const opt = stored[dim.id];
    if (typeof opt === "string" && dim.options.some((o) => o.id === opt)) context[dim.id] = opt;
  }
  const rate = PLAYBACK_RATES.find((x) => x === r.playbackRate) ?? 1;
  return {
    v: 1,
    completedLessonIds: [...new Set(completed)],
    context,
    showIpa: typeof r.showIpa === "boolean" ? r.showIpa : true,
    showRomanization: typeof r.showRomanization === "boolean" ? r.showRomanization : true,
    playbackRate: rate,
  };
}

export function sanitizeAppState(raw: unknown, packIds: readonly string[]): AppState {
  const r = isRecord(raw) ? raw : {};
  const active = typeof r.activePackId === "string" && packIds.includes(r.activePackId);
  return { v: 1, activePackId: active ? (r.activePackId as string) : (packIds[0] ?? null) };
}

export const loadPackState = async (pack: LanguagePack) =>
  sanitizePackState(await get(PACK_PREFIX + pack.id), pack);
export const savePackState = (packId: string, state: PackState) => set(PACK_PREFIX + packId, state);
export const loadAppState = async (packIds: readonly string[]) =>
  sanitizeAppState(await get(APP_KEY), packIds);
export const saveAppState = (state: AppState) => set(APP_KEY, state);

export interface ExportFile {
  format: "yan-progress";
  v: 1;
  exportedAt: string;
  app: unknown;
  packs: Record<string, unknown>;
}

export async function exportAll(): Promise<ExportFile> {
  const packs: Record<string, unknown> = {};
  for (const key of await keys()) {
    if (typeof key === "string" && key.startsWith(PACK_PREFIX))
      packs[key.slice(PACK_PREFIX.length)] = await get(key);
  }
  return {
    format: "yan-progress",
    v: 1,
    exportedAt: new Date().toISOString(),
    app: await get(APP_KEY),
    packs,
  };
}

/** Raw import; values are sanitised against each pack when next loaded. */
export async function importAll(raw: unknown): Promise<number> {
  if (!isRecord(raw) || raw.format !== "yan-progress" || !isRecord(raw.packs))
    throw new Error("Not a Yán progress file.");
  if (raw.app !== undefined) await set(APP_KEY, raw.app);
  const entries = Object.entries(raw.packs);
  for (const [id, value] of entries) await set(PACK_PREFIX + id, value);
  return entries.length;
}

export async function resetPack(packId: string) {
  await del(PACK_PREFIX + packId);
}

export type PersistStatus = "persisted" | "best-effort" | "unsupported";

/** Ask the browser not to evict progress; never throws. */
export async function requestPersistence(): Promise<PersistStatus> {
  const storage = globalThis.navigator?.storage;
  if (!storage?.persist) return "unsupported";
  try {
    if (await storage.persisted()) return "persisted";
    return (await storage.persist()) ? "persisted" : "best-effort";
  } catch {
    return "best-effort";
  }
}
