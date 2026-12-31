import type { PackIndexItem } from "virtual:yan-packs";
import { createContext, useContext } from "react";
import type { ResolvedText } from "../core/context.ts";
import type { Entry, LanguagePack } from "../core/schema.ts";
import type { PackState } from "./store.ts";

export interface LocalCard {
  native: string;
  /** Plays the phrase; omitted when nothing can be played. */
  play?: () => void;
}

export interface PackContextValue {
  meta: PackIndexItem;
  pack: LanguagePack;
  state: PackState;
  update: (patch: Partial<PackState>) => void;
  resolve: (entry: Entry) => ResolvedText;
  entry: (id: string) => Entry | undefined;
  showLocal: (card: LocalCard) => void;
}

export const PackContext = createContext<PackContextValue | null>(null);

export function usePack(): PackContextValue {
  const value = useContext(PackContext);
  if (!value) throw new Error("usePack outside PackContext");
  return value;
}

/** lang/dir attributes for target-language text, taken from pack data. */
export function nativeAttrs(meta: PackIndexItem) {
  return { lang: meta.speechLang, dir: meta.scriptDirection } as const;
}
