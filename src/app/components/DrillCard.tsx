import { useMemo, useState } from "react";
import type { Drill, Entry } from "../../core/schema.ts";
import { checkNumberAnswer, checkTextAnswer } from "../drills.ts";
import { usePack } from "../pack-context.ts";
import { AudioButton } from "./AudioButton.tsx";
import { NativeText } from "./PhraseLines.tsx";

const TITLES: Record<Drill["type"], string> = {
  minimal_pair: "Which one did you hear?",
  tone_stress_id: "Which one did you hear?",
  reply_comprehension: "What did they say?",
  numbers_at_speed: "Type the number you hear",
  dictation: "Type what you hear",
  production: "Say it, then check",
};

type Outcome = { correct: boolean; detail: string } | null;

interface Props {
  drill: Drill;
  onAnswered: (drillId: string, correct: boolean) => void;
}

/** One drill; every type needs an explicit answer (no blur-to-reveal). */
export function DrillCard({ drill, onAnswered }: Props) {
  const { entry, resolve } = usePack();
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [typed, setTyped] = useState("");
  const [attempted, setAttempted] = useState(false);
  const prompt = drill.promptEntryId ? entry(drill.promptEntryId) : undefined;
  const choices = useMemo(
    () => (drill.choiceEntryIds ?? []).map(entry).filter((e): e is Entry => e !== undefined),
    [drill.choiceEntryIds, entry],
  );
  const rate = drill.playbackRate ?? 1;
  const resolvedPrompt = prompt ? resolve(prompt) : undefined;
  const finish = (correct: boolean, detail: string) => {
    setOutcome({ correct, detail });
    onAnswered(drill.id, correct);
  };

  const audio = resolvedPrompt ? (
    <AudioButton
      text={resolvedPrompt.native}
      audioId={resolvedPrompt.audioId}
      label="drill prompt"
      rate={rate}
    />
  ) : drill.generatedNumber !== undefined ? (
    <AudioButton text={String(drill.generatedNumber)} label="number" rate={rate} />
  ) : null;

  const answerOf = (e: Entry) => {
    const r = resolve(e);
    return `${r.native} (${r.romanization})`;
  };

  let body: React.ReactNode;
  if (choices.length >= 2 && drill.type !== "production") {
    body = (
      <fieldset className="choices">
        <legend className="visually-hidden">Answer choices</legend>
        {choices.map((c) => {
          const r = resolve(c);
          return (
            <button
              key={c.id}
              type="button"
              className="choice"
              disabled={outcome !== null}
              aria-pressed={outcome !== null && c.id === drill.promptEntryId}
              onClick={() =>
                finish(c.id === drill.promptEntryId, prompt ? `Answer: ${answerOf(prompt)}` : "")
              }
            >
              <NativeText>{r.native}</NativeText>
              {/* Meaning helps tell apart words spelled alike (e.g. homographs). */}
              <span className="choice-sub">
                {[r.romanization !== r.native ? r.romanization : null, c.glossEn]
                  .filter(Boolean)
                  .join(" — ")}
              </span>
            </button>
          );
        })}
      </fieldset>
    );
  } else if (drill.type === "numbers_at_speed" || drill.type === "dictation") {
    const expected = drill.expectedAnswer ?? "";
    const isNumber = drill.type === "numbers_at_speed";
    body = (
      <form
        className="answer-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed.trim()) return;
          const ok = isNumber
            ? checkNumberAnswer(typed, expected)
            : checkTextAnswer(typed, expected);
          finish(ok, `Answer: ${expected}`);
        }}
      >
        <label>
          <span className="visually-hidden">Your answer</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            inputMode={isNumber ? "numeric" : "text"}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={outcome !== null}
            placeholder={isNumber ? "Number" : "What you heard"}
          />
        </label>
        <button type="submit" className="primary" disabled={outcome !== null || !typed.trim()}>
          Check
        </button>
      </form>
    );
  } else if (prompt) {
    body = (
      <div className="production">
        <p>
          Say: <strong>{prompt.glossEn}</strong>
        </p>
        {!attempted ? (
          <button type="button" className="primary" onClick={() => setAttempted(true)}>
            I said it — check
          </button>
        ) : (
          <>
            <p className="production-answer">
              <NativeText>{resolve(prompt).native}</NativeText> · {resolve(prompt).romanization}
            </p>
            {outcome === null && (
              <fieldset className="choices">
                <legend className="visually-hidden">How did it go?</legend>
                <button type="button" className="choice" onClick={() => finish(true, "")}>
                  Got it
                </button>
                <button type="button" className="choice" onClick={() => finish(false, "")}>
                  Not yet
                </button>
              </fieldset>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <section className="card drill" aria-label={TITLES[drill.type]}>
      <div className="card-head">
        <span className="card-role">{TITLES[drill.type]}</span>
      </div>
      {drill.type !== "production" && audio}
      {body}
      {outcome && (
        <p className={`outcome ${outcome.correct ? "ok" : "miss"}`} role="status">
          <span aria-hidden="true">{outcome.correct ? "✓ " : "✗ "}</span>
          {outcome.correct ? "Correct." : "Not quite."} {outcome.detail}
        </p>
      )}
    </section>
  );
}
