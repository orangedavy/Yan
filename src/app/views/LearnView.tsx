import { useState } from "react";
import type { DepthLevel, Lesson, VerificationStatus } from "../../core/schema.ts";
import { DepthBadge, StatusBadge } from "../components/Badges.tsx";
import { DrillCard } from "../components/DrillCard.tsx";
import { EntryCard } from "../components/EntryCard.tsx";
import { usePack } from "../pack-context.ts";
import { nextLesson } from "../progress.ts";

export function LearnView() {
  const { pack, state } = usePack();
  const [openId, setOpenId] = useState<string | null>(null);
  const done = new Set(state.completedLessonIds);
  const open = pack.lessons.find((l) => l.id === openId);
  if (open) return <LessonView key={open.id} lesson={open} onExit={setOpenId} />;

  const next = nextLesson(pack.lessons, done);
  const units = Map.groupBy(
    [...pack.lessons].sort((a, b) => a.order - b.order),
    (l) => l.unitId,
  );
  return (
    <div className="view">
      <h1>Learn</h1>
      <p className="progress">
        {done.size} of {pack.lessons.length} lessons complete
      </p>
      {next ? (
        <button type="button" className="primary cta" onClick={() => setOpenId(next.id)}>
          {done.size === 0 ? "Start" : "Continue"}: {next.title}
          <span className="cta-sub"> · about {next.estimatedMinutes} min</span>
        </button>
      ) : (
        <p className="all-done">
          <span aria-hidden="true">✓ </span>All lessons complete.
        </p>
      )}
      {[...units.values()].map((lessons) => (
        <section key={lessons[0]?.unitId} className="unit">
          <h2>{lessons[0]?.unitTitle}</h2>
          <ol className="lesson-list">
            {lessons.map((l) => (
              <li key={l.id}>
                <button type="button" className="lesson-row" onClick={() => setOpenId(l.id)}>
                  <span className="check" aria-hidden="true">
                    {done.has(l.id) ? "✓" : "○"}
                  </span>
                  <span className="lesson-title">{l.title}</span>
                  <span className="lesson-meta">
                    {l.estimatedMinutes} min
                    <span className="visually-hidden">
                      {done.has(l.id) ? ", complete" : ", not complete"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

interface Rule {
  id: string;
  title: string;
  depth: DepthLevel;
  status: VerificationStatus;
  body: React.ReactNode;
}

function RuleCard({ rule }: { rule: Rule }) {
  return (
    <article className={`card rule depth-${rule.depth}`}>
      <div className="card-head">
        <h3>{rule.title}</h3>
        <DepthBadge depth={rule.depth} />
        <StatusBadge status={rule.status} />
      </div>
      {rule.body}
    </article>
  );
}

/** Linguist-tier material sits behind an explicit, optional expandable (PRD §6.1). */
function DepthSplit<T extends { depth: DepthLevel }>({
  items,
  render,
}: {
  items: T[];
  render: (item: T) => React.ReactNode;
}) {
  const main = items.filter((i) => i.depth !== "linguist");
  const deep = items.filter((i) => i.depth === "linguist");
  return (
    <>
      {main.map(render)}
      {deep.length > 0 && (
        <details className="linguist">
          <summary>Linguist notes (optional, {deep.length})</summary>
          {deep.map(render)}
        </details>
      )}
    </>
  );
}

function LessonView({ lesson, onExit }: { lesson: Lesson; onExit: (id: string | null) => void }) {
  const { pack, state, update, entry } = usePack();
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const ids = new Set(lesson.entryIds);
  const entries = lesson.entryIds.map(entry).filter((e) => e !== undefined);
  const drills = lesson.drillIds
    .map((id) => pack.drills.find((d) => d.id === id))
    .filter((d) => d !== undefined);
  const touches = (list: readonly string[]) => list.some((id) => ids.has(id));

  const rules: Rule[] = [
    ...pack.sounds
      .filter((r) => touches(r.minimalPairEntryIds.flat()) || lesson.layer === "sounds")
      .map((r) => ({
        ...r,
        body: (
          <>
            <p>{r.explanation}</p>
            {r.contrastWith.length > 0 && (
              <p className="note">Contrast with: {r.contrastWith.join(", ")}</p>
            )}
          </>
        ),
      })),
    ...pack.scriptRules
      .filter((r) => touches(r.exampleEntryIds))
      .map((r) => ({ ...r, body: <p>{r.explanation}</p> })),
    ...pack.patterns
      .filter((p) =>
        touches([
          ...p.exampleEntryIds,
          ...(p.negationEntryIds ?? []),
          ...(p.questionEntryIds ?? []),
        ]),
      )
      .map((p) => ({
        ...p,
        depth: "core" as const,
        body: (
          <>
            <p className="formula">{p.formula}</p>
            <p>{p.explanation}</p>
          </>
        ),
      })),
  ];
  if (touches(pack.numberSystem.baseEntryIds)) {
    rules.push({
      id: "number-system",
      title: "Numbers",
      depth: "core",
      status: pack.numberSystem.status,
      body: <p>{pack.numberSystem.formationRule}</p>,
    });
  }

  const complete = state.completedLessonIds.includes(lesson.id);
  const allAnswered = drills.every((d) => d.id in answered);
  const next = nextLesson(pack.lessons, new Set([...state.completedLessonIds, lesson.id]));
  const goTo = (id: string | null) => {
    onExit(id);
    window.scrollTo(0, 0);
  };

  return (
    <div className="view">
      <button type="button" className="text-button back" onClick={() => goTo(null)}>
        <span aria-hidden="true">← </span>All lessons
      </button>
      <h1>{lesson.title}</h1>
      <p className="progress">
        {lesson.unitTitle} · about {lesson.estimatedMinutes} min
      </p>

      {rules.length > 0 && (
        <DepthSplit items={rules} render={(r) => <RuleCard key={r.id} rule={r} />} />
      )}
      {lesson.layer === "culture" && <CultureSection />}
      <DepthSplit items={entries} render={(e) => <EntryCard key={e.id} entry={e} />} />

      {drills.length > 0 && <h2>Practice</h2>}
      {drills.map((d) => (
        <DrillCard
          key={d.id}
          drill={d}
          onAnswered={(id, ok) => setAnswered((a) => ({ ...a, [id]: ok }))}
        />
      ))}

      {complete ? (
        <div className="lesson-done">
          <p className="all-done" role="status">
            <span aria-hidden="true">✓ </span>Lesson complete.
          </p>
          {next && next.id !== lesson.id && (
            <button type="button" className="primary cta" onClick={() => goTo(next.id)}>
              Next: {next.title}
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="primary cta"
          disabled={!allAnswered}
          onClick={() => update({ completedLessonIds: [...state.completedLessonIds, lesson.id] })}
        >
          {allAnswered ? "Mark complete" : `Answer all ${drills.length} drills to finish`}
        </button>
      )}
    </div>
  );
}

const SEVERITY: Record<string, string> = {
  law: "Law",
  strong_norm: "Strong norm",
  preference: "Preference",
};

export function CultureSection() {
  const { pack } = usePack();
  const label = (d: string) => d.replace(/_/g, " ");
  return (
    <section className="culture">
      {pack.cultureRules.map((r) => (
        <article key={r.id} className="card rule">
          <div className="card-head">
            <span className={`badge badge-${r.severity}`}>{SEVERITY[r.severity]}</span>
            <span className="card-role">{label(r.domain)}</span>
            <StatusBadge status={r.status} />
          </div>
          <p className="rule-text">{r.rule}</p>
          <p>{r.why}</p>
          <p className="note">When: {r.whenItApplies}</p>
          {r.validPeriod && <p className="note">Valid: {r.validPeriod}</p>}
          <p className="note">
            Source:{" "}
            {r.source.url ? (
              <a href={r.source.url} target="_blank" rel="noreferrer">
                {r.source.title}
              </a>
            ) : (
              r.source.title
            )}{" "}
            (checked {r.source.dateChecked})
          </p>
        </article>
      ))}
      <details>
        <summary>Coverage by domain</summary>
        <ul className="coverage">
          {pack.cultureCoverage.map((c) => (
            <li key={c.domain}>
              <strong>{label(c.domain)}</strong>: {c.coverage.replace(/_/g, " ")}
              {c.note ? ` — ${c.note}` : ""}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
