import type { ReactNode } from "react";
import type { Entry } from "../../core/schema.ts";
import { usePack } from "../pack-context.ts";
import { AudioButton, usePlayback } from "./AudioButton.tsx";
import { DepthBadge, StatusBadge } from "./Badges.tsx";
import { NativeText, PhraseLines } from "./PhraseLines.tsx";

interface Props {
  entry: Entry;
  /** Optional label for the entry's part in a conversation, e.g. "Say". */
  tag?: string;
  children?: ReactNode;
}

/** One entry resolved for the active context: native, romanization, IPA, gloss, audio, Show. */
export function EntryCard({ entry, tag, children }: Props) {
  const { resolve, showLocal } = usePack();
  const r = resolve(entry);
  const { play } = usePlayback(r.native, r.audioId);
  return (
    <article className={`card depth-${entry.depth}`} data-entry-id={entry.id}>
      {(tag || entry.depth !== "core" || r.status === "draft") && (
        <div className="card-head">
          {tag && <span className="card-role">{tag}</span>}
          <DepthBadge depth={entry.depth} />
          <StatusBadge status={r.status} />
        </div>
      )}
      <PhraseLines
        native={<NativeText>{r.native}</NativeText>}
        nativeText={r.native}
        romanization={r.romanization}
        ipa={r.ipa}
        prosodyLabel={r.prosodyLabel}
        gloss={entry.glossEn}
      />
      {entry.registerNote && <p className="note">Register: {entry.registerNote}</p>}
      {entry.notes && <p className="note">{entry.notes}</p>}
      <div className="card-actions">
        <AudioButton text={r.native} audioId={r.audioId} label={entry.glossEn} />
        <button
          type="button"
          className="text-button"
          onClick={() => showLocal({ native: r.native, play })}
          aria-label={`Show “${entry.glossEn}” full screen`}
        >
          Show
        </button>
      </div>
      {children}
    </article>
  );
}
