import { useState } from "react";
import { composeBuilder, makeDimensionKey, parseDimensionKey } from "../../core/context.ts";
import type { BuilderGroup, Entry, InteractionScript } from "../../core/schema.ts";
import { AudioButton, usePlayback } from "../components/AudioButton.tsx";
import { StatusBadge } from "../components/Badges.tsx";
import { EntryCard } from "../components/EntryCard.tsx";
import { NativeText, PhraseLines } from "../components/PhraseLines.tsx";
import { usePack } from "../pack-context.ts";
import { repairEntryIds } from "../repair.ts";

const CATEGORY_LABEL: Record<InteractionScript["category"], string> = {
  greeting: "Greeting",
  ordering: "Ordering",
  paying: "Paying",
  directions_transport: "Directions & transport",
  lodging: "Lodging",
  shopping: "Shopping",
  health_allergy: "Health & allergies",
  mobility: "Mobility",
  emergency: "Emergency",
  repair: "Repair",
};

export function UseView({ bundleNotes }: { bundleNotes: React.ReactNode }) {
  const { pack } = usePack();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = pack.scripts.find((s) => s.id === openId);

  return (
    <div className="view use-view">
      {open ? (
        <ScriptView script={open} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <h1>Use</h1>
          {pack.scripts.length > 0 && (
            <section>
              <h2>Conversations</h2>
              <ul className="script-list">
                {pack.scripts.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="lesson-row" onClick={() => setOpenId(s.id)}>
                      <span className="lesson-title">{s.title}</span>
                      <span className="lesson-meta">{CATEGORY_LABEL[s.category]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pack.builderGroups.length > 0 && (
            <section>
              <h2>Phrase builders</h2>
              {pack.builderGroups.map((g) => (
                <BuilderCard key={g.id} group={g} />
              ))}
            </section>
          )}
          {bundleNotes}
        </>
      )}
      <QuickRepairBar />
    </div>
  );
}

function ScriptView({ script, onBack }: { script: InteractionScript; onBack: () => void }) {
  const { entry } = usePack();
  const list = (ids: string[]) => ids.map(entry).filter((e): e is Entry => e !== undefined);
  return (
    <>
      <button type="button" className="text-button back" onClick={onBack}>
        <span aria-hidden="true">← </span>All conversations
      </button>
      <h1>{script.title}</h1>
      <ol className="steps">
        {[...script.steps]
          .sort((a, b) => a.stepOrder - b.stepOrder)
          .map((step) => {
            const say = entry(step.sayEntryId);
            return (
              <li key={step.stepOrder} className="step">
                <h2 className="step-label">{step.label}</h2>
                {say && <EntryCard entry={say} tag="Say" />}
                {step.likelyReplyIds.length > 0 && (
                  <div className="replies">
                    <h3>Likely replies</h3>
                    {list(step.likelyReplyIds).map((e) => (
                      <EntryCard key={e.id} entry={e} tag="You may hear" />
                    ))}
                  </div>
                )}
                {step.repairIds.length > 0 && (
                  <details className="repairs">
                    <summary>If stuck ({step.repairIds.length})</summary>
                    {list(step.repairIds).map((e) => (
                      <EntryCard key={e.id} entry={e} tag="Repair" />
                    ))}
                  </details>
                )}
              </li>
            );
          })}
      </ol>
    </>
  );
}

const optionLabel = (gloss: string, romanization: string) =>
  gloss.toLowerCase() === romanization.toLowerCase() ? gloss : `${gloss} — ${romanization}`;

/** Fixed-frame builder (PRD §5): pre-inflected slot options, no generated morphology. */
function BuilderCard({ group }: { group: BuilderGroup }) {
  const { pack, state, entry, resolve, showLocal } = usePack();
  const [choices, setChoices] = useState<Record<string, string>>(() =>
    Object.fromEntries(group.slots.map((s) => [s.slotId, s.optionEntryIds[0] ?? ""])),
  );
  const phrase = composeBuilder(group, choices, pack.entries, state.context);
  // A pregenerated clip is used only if it was synthesised from exactly this text.
  const combo = (group.pregeneratedCombos ?? []).find(
    (c) =>
      group.slots.every((s) => c.slotChoices[s.slotId] === choices[s.slotId]) &&
      composeBuilder(
        group,
        c.slotChoices,
        pack.entries,
        Object.fromEntries(parseDimensionKey(c.dimensionKey)),
      ).native === phrase.native,
  );
  const { play } = usePlayback(phrase.native, combo?.audioId);
  const draft = group.slots.some((s) => {
    const e = entry(choices[s.slotId] ?? "");
    return e ? resolve(e).status === "draft" : false;
  });

  return (
    <article
      className="card builder"
      data-builder-id={group.id}
      data-context={makeDimensionKey(state.context)}
    >
      <div className="card-head">
        <h3>{group.title}</h3>
        <StatusBadge status={draft ? "draft" : "verified"} />
      </div>
      <div className="slots">
        {group.slots.map((slot) => (
          <label key={slot.slotId} className="slot">
            <span className="context-label">{slot.label}</span>
            <select
              value={choices[slot.slotId]}
              onChange={(e) => setChoices((c) => ({ ...c, [slot.slotId]: e.target.value }))}
            >
              {slot.optionEntryIds.map((id) => {
                const e = entry(id);
                return (
                  <option key={id} value={id}>
                    {e ? optionLabel(e.glossEn, resolve(e).romanization) : id}
                  </option>
                );
              })}
            </select>
          </label>
        ))}
      </div>
      <PhraseLines
        native={<NativeText>{phrase.native}</NativeText>}
        nativeText={phrase.native}
        romanization={phrase.romanization}
        ipa={phrase.ipa}
        gloss={phrase.glossEn}
      />
      <div className="card-actions">
        <AudioButton text={phrase.native} audioId={combo?.audioId} label={phrase.glossEn} />
        <button
          type="button"
          className="text-button"
          onClick={() => showLocal({ native: phrase.native, play })}
          aria-label={`Show “${phrase.glossEn}” full screen`}
        >
          Show
        </button>
      </div>
    </article>
  );
}

/** Persistent Quick Repair bar: one tap shows the phrase full screen with audio. */
function QuickRepairBar() {
  const { pack, entry, resolve } = usePack();
  const ids = repairEntryIds(pack);
  if (ids.length === 0) return null;
  return (
    <nav className="quick-repair" aria-label="Quick repair phrases">
      {ids.map((id) => {
        const e = entry(id);
        return e ? <RepairChip key={id} entry={e} native={resolve(e).native} /> : null;
      })}
    </nav>
  );
}

function RepairChip({ entry, native }: { entry: Entry; native: string }) {
  const { resolve, showLocal } = usePack();
  const { play } = usePlayback(native, resolve(entry).audioId);
  return (
    <button
      type="button"
      className="chip"
      onClick={() => {
        showLocal({ native, play });
        void play();
      }}
    >
      {entry.glossEn}
    </button>
  );
}
