import { useId } from "react";
import { usePack } from "../pack-context.ts";

/** PRD §6.2 context toggle, rendered entirely from pack.contextDimensions. */
export function ContextBar() {
  const { pack, state, update } = usePack();
  const baseId = useId();
  if (pack.contextDimensions.length === 0) return null;
  return (
    <fieldset className="context-bar">
      <legend className="visually-hidden">Speaking context</legend>
      {pack.contextDimensions.map((dim) => {
        const id = `${baseId}-${dim.id}`;
        return (
          <label key={dim.id} htmlFor={id} className="context-field">
            <span className="context-label">{dim.label}</span>
            <select
              id={id}
              value={state.context[dim.id]}
              onChange={(e) => update({ context: { ...state.context, [dim.id]: e.target.value } })}
            >
              {dim.options.map((o) => (
                <option key={o.id} value={o.id} title={o.description}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </fieldset>
  );
}
