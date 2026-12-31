import type { Lesson } from "../core/schema.ts";

/** Next action: first incomplete lesson whose prerequisites are done, else first incomplete. */
export function nextLesson(lessons: readonly Lesson[], done: ReadonlySet<string>) {
  const ordered = [...lessons].sort((a, b) => a.order - b.order);
  return (
    ordered.find((l) => !done.has(l.id) && l.prerequisiteLessonIds.every((p) => done.has(p))) ??
    ordered.find((l) => !done.has(l.id))
  );
}
