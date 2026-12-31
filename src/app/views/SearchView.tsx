import { useEffect, useId, useState } from "react";
import { EntryCard } from "../components/EntryCard.tsx";
import { usePack } from "../pack-context.ts";
import { searchEntries } from "../search.ts";
import { loadVoices, pickVoice, type SpeakResult, speak, stopSpeaking } from "../speech.ts";
import { PLAYBACK_RATES } from "../store.ts";

export function SearchView() {
  const { pack, state, update } = usePack();
  const [query, setQuery] = useState("");
  const hits = searchEntries(pack, query, state.context);
  const inputId = useId();

  return (
    <div className="view">
      <h1>Search</h1>
      <form onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={inputId} className="field-label">
          Search phrases (script, romanization, or English)
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </form>
      <fieldset className="segmented">
        <legend className="field-label">Playback speed</legend>
        {PLAYBACK_RATES.map((rate) => (
          <label key={rate}>
            <input
              type="radio"
              name="search-rate"
              checked={state.playbackRate === rate}
              onChange={() => update({ playbackRate: rate })}
            />
            <span>{rate}×</span>
          </label>
        ))}
      </fieldset>
      {query.trim() && (
        <p className="progress" role="status">
          {hits.length === 0 ? "No matches in this pack." : `${hits.length} match(es)`}
        </p>
      )}
      {hits.map((h) => (
        <EntryCard key={h.entry.id} entry={h.entry} />
      ))}
      <Scratchpad />
    </div>
  );
}

const SCRATCH_RATES = [0.5, 0.75, 1] as const;

/** PRD §6.3 paste-and-read-aloud: OS TTS only; never invents translation or IPA. */
function Scratchpad() {
  const { meta } = usePack();
  const [text, setText] = useState("");
  const [rate, setRate] = useState<number>(0.75);
  const [result, setResult] = useState<SpeakResult | null>(null);
  const [hasVoice, setHasVoice] = useState<boolean | null>(null);
  const id = useId();

  useEffect(() => {
    let live = true;
    void loadVoices().then((voices) => {
      if (live) setHasVoice(pickVoice(voices, meta.speechLang) !== undefined);
    });
    return () => {
      live = false;
      stopSpeaking();
    };
  }, [meta.speechLang]);

  const read = async () => {
    setResult(null);
    setResult(await speak(text, meta.speechLang, rate));
  };

  return (
    <section className="card scratchpad" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Read aloud</h2>
      <p className="note">
        Paste or type any {meta.languageName} text to hear it with your device’s offline voice. No
        translation or transcription is generated.
      </p>
      {hasVoice === false && (
        <p className="notice" role="status">
          No offline {meta.languageName} voice ({meta.speechLang}) is installed on this device. Add
          one in your system’s text-to-speech settings to use read-aloud.
        </p>
      )}
      <label htmlFor={id} className="visually-hidden">
        Text to read aloud
      </label>
      <textarea
        id={id}
        lang={meta.speechLang}
        dir="auto"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="card-actions">
        <button type="button" className="primary" disabled={!text.trim()} onClick={read}>
          Read aloud
        </button>
        <button type="button" className="text-button" onClick={stopSpeaking}>
          Stop
        </button>
        <label className="inline-select">
          <span className="context-label">Speed</span>
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {SCRATCH_RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
      {result === "no-voice" && hasVoice !== false && (
        <p className="notice" role="status">
          No offline voice is available for this language.
        </p>
      )}
      {result === "unsupported" && (
        <p className="notice" role="status">
          This browser cannot read text aloud.
        </p>
      )}
      {result === "error" && (
        <p className="notice" role="status">
          Reading stopped because of a speech error. Try again.
        </p>
      )}
    </section>
  );
}
