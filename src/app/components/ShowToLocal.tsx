import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { type LocalCard, nativeAttrs, usePack } from "../pack-context.ts";

interface Props {
  card: LocalCard;
  /** Optional request phrases (e.g. "please point"), shown small beneath. */
  footer: string[];
  onClose: () => void;
}

/** Keeps the screen awake while shown; silently does nothing where unsupported or denied. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const acquire = async () => {
      try {
        if (active && document.visibilityState === "visible" && "wakeLock" in navigator)
          lock = await navigator.wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/** PRD §6.2 Show-to-Local: full-screen native script, high contrast, one-tap exit. */
export function ShowToLocal({ card, footer, onClose }: Props) {
  const { meta } = usePack();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useWakeLock();

  useEffect(() => {
    const el = root.current;
    close.current?.focus();
    el?.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={root}
      className="show-local"
      role="dialog"
      aria-modal="true"
      aria-label="Show to local"
    >
      <div className="show-local-bar">
        <button ref={close} type="button" className="show-local-close" onClick={onClose}>
          <span aria-hidden="true">✕ </span>Close
        </button>
        {card.play && (
          <button type="button" className="show-local-play" onClick={card.play}>
            <span aria-hidden="true">▶ </span>Play
          </button>
        )}
      </div>
      <p className="show-local-text" {...nativeAttrs(meta)}>
        {card.native}
      </p>
      {footer.length > 0 && (
        <ul className="show-local-footer" {...nativeAttrs(meta)}>
          {footer.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
    </div>,
    document.body,
  );
}
