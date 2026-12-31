import type { ReactNode } from "react";
import { nativeAttrs, usePack } from "../pack-context.ts";

export function NativeText({ children, as = "span" }: { children: ReactNode; as?: "span" | "p" }) {
  const { meta } = usePack();
  const Tag = as;
  return (
    <Tag className="native" {...nativeAttrs(meta)}>
      {children}
    </Tag>
  );
}

interface Props {
  native: ReactNode;
  /** Plain native text; romanization is hidden when identical (Latin-script packs). */
  nativeText: string;
  romanization: string;
  ipa: string;
  prosodyLabel?: string | undefined;
  gloss: string;
}

/** PRD §4 display cap: native; romanization; IPA + prosody label — then the English gloss. */
export function PhraseLines({ native, nativeText, romanization, ipa, prosodyLabel, gloss }: Props) {
  const { state } = usePack();
  return (
    <div className="phrase">
      <div className="phrase-native">{native}</div>
      {state.showRomanization && romanization !== nativeText && (
        <div className="phrase-roman">{romanization}</div>
      )}
      {state.showIpa && (
        <div className="phrase-ipa">
          <span lang="und-fonipa">/{ipa}/</span>
          {prosodyLabel && <span className="prosody"> · {prosodyLabel}</span>}
        </div>
      )}
      <div className="phrase-gloss">{gloss}</div>
    </div>
  );
}
