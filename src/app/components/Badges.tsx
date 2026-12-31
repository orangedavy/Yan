import type { DepthLevel, VerificationStatus } from "../../core/schema.ts";

/** Status is always conveyed with text and an icon, never colour alone. */
export function StatusBadge({ status }: { status: VerificationStatus }) {
  if (status === "verified") return null;
  return (
    <span className="badge badge-draft" title="Draft content: not yet checked against a source">
      <span aria-hidden="true">⚠︎ </span>Unverified
    </span>
  );
}

const DEPTH_LABEL: Record<DepthLevel, string> = {
  core: "Core",
  script: "Script",
  linguist: "Linguist",
};

export function DepthBadge({ depth }: { depth: DepthLevel }) {
  if (depth === "core") return null;
  return <span className={`badge badge-${depth}`}>{DEPTH_LABEL[depth]}</span>;
}
