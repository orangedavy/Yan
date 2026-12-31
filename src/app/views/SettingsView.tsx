import type { PackIndexItem } from "virtual:yan-packs";
import { useRef, useState } from "react";
import { ContextBar } from "../components/ContextBar.tsx";
import { usePack } from "../pack-context.ts";
import { exportAll, importAll, type PersistStatus, PLAYBACK_RATES, resetPack } from "../store.ts";

interface Props {
  packs: readonly PackIndexItem[];
  onSwitchPack: (id: string) => void;
  persist: PersistStatus;
  onImported: () => Promise<void>;
  bundleSummary: React.ReactNode;
}

const PERSIST_TEXT: Record<PersistStatus, string> = {
  persisted: "Progress is stored persistently on this device.",
  "best-effort":
    "The browser may clear progress if storage runs low. Export a backup before travelling.",
  unsupported: "This browser cannot guarantee persistent storage. Export a backup regularly.",
};

export function SettingsView({ packs, onSwitchPack, persist, onImported, bundleSummary }: Props) {
  const { meta, pack, state, update } = usePack();
  const credits = [
    ...new Map(
      Object.values(pack.audioManifest).flatMap((m) =>
        m.attribution ? [[m.attribution.sourceUrl, m.attribution] as const] : [],
      ),
    ).values(),
  ];
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const download = async () => {
    const blob = new Blob([JSON.stringify(await exportAll(), null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `yan-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMessage("Progress exported.");
  };

  const upload = async (file: File) => {
    try {
      const n = await importAll(JSON.parse(await file.text()));
      await onImported();
      setMessage(`Imported progress for ${n} pack(s).`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Import failed.");
    }
  };

  return (
    <div className="view">
      <h1>Settings</h1>

      {packs.length > 1 && (
        <section>
          <h2>Language pack</h2>
          <fieldset className="segmented stacked">
            <legend className="visually-hidden">Active language pack</legend>
            {packs.map((p) => (
              <label key={p.id}>
                <input
                  type="radio"
                  name="pack"
                  checked={p.id === meta.id}
                  onChange={() => onSwitchPack(p.id)}
                />
                <span>
                  {p.languageName}{" "}
                  <span lang={p.speechLang} dir={p.scriptDirection}>
                    ({p.nativeName})
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        </section>
      )}
      {bundleSummary}

      <section>
        <h2>Display</h2>
        <label className="switch">
          <input
            type="checkbox"
            checked={state.showRomanization}
            onChange={(e) => update({ showRomanization: e.target.checked })}
          />
          <span>Show romanization</span>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={state.showIpa}
            onChange={(e) => update({ showIpa: e.target.checked })}
          />
          <span>Show IPA and prosody</span>
        </label>
        <fieldset className="segmented">
          <legend className="field-label">Playback speed</legend>
          {PLAYBACK_RATES.map((rate) => (
            <label key={rate}>
              <input
                type="radio"
                name="settings-rate"
                checked={state.playbackRate === rate}
                onChange={() => update({ playbackRate: rate })}
              />
              <span>{rate}×</span>
            </label>
          ))}
        </fieldset>
      </section>

      <section>
        <h2>Speaking context</h2>
        <ContextBar />
      </section>

      <section>
        <h2>Progress</h2>
        <p className="note">{PERSIST_TEXT[persist]}</p>
        <div className="card-actions">
          <button type="button" className="text-button" onClick={download}>
            Export progress
          </button>
          <button type="button" className="text-button" onClick={() => fileInput.current?.click()}>
            Import progress
          </button>
          <button
            type="button"
            className="text-button danger"
            onClick={async () => {
              if (!window.confirm(`Reset all progress and settings for ${meta.languageName}?`))
                return;
              await resetPack(meta.id);
              await onImported();
              setMessage("Progress reset.");
            }}
          >
            Reset this pack
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        <p role="status" className="note">
          {message}
        </p>
      </section>

      {credits.length > 0 && (
        <section>
          <h2>Audio credits</h2>
          <p className="note">
            Clips marked “Native speaker” are openly licensed recordings, trimmed and
            level-adjusted.
          </p>
          <ul className="credits">
            {credits.map((c) => (
              <li key={c.sourceUrl}>
                <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                  {c.author}
                </a>
                ,{" "}
                <a href={c.licenseUrl} target="_blank" rel="noreferrer">
                  {c.license}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>About</h2>
        <p className="note">
          Yán teaches the skeleton of a language for routine transactions. Coverage goal: 80% of
          routine transactions. It is not a fluency course.
        </p>
        <p className="note">
          Audio is synthetic practice audio unless marked “Native speaker”. Items marked
          “Unverified” have not yet been checked against a named source or a competent speaker.
        </p>
        <p className="note">
          Works fully offline once installed. Fonts: Noto Sans and Charis SIL, SIL Open Font License
          1.1.
        </p>
      </section>
    </div>
  );
}
