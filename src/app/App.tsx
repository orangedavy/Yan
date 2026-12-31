import { packs, bundles as rawBundles } from "virtual:yan-packs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveEntry } from "../core/context.ts";
import type { LanguagePack, TripBundle } from "../core/schema.ts";
import { ContextBar } from "./components/ContextBar.tsx";
import { ShowToLocal } from "./components/ShowToLocal.tsx";
import { UpdateBanner } from "./components/UpdateBanner.tsx";
import { type LocalCard, nativeAttrs, PackContext, type PackContextValue } from "./pack-context.ts";
import { repairEntryIds } from "./repair.ts";
import {
  loadAppState,
  loadPackState,
  type PackState,
  type PersistStatus,
  requestPersistence,
  saveAppState,
  savePackState,
} from "./store.ts";
import { LearnView } from "./views/LearnView.tsx";
import { SearchView } from "./views/SearchView.tsx";
import { SettingsView } from "./views/SettingsView.tsx";
import { UseView } from "./views/UseView.tsx";

const bundles = rawBundles as TripBundle[];

const TABS = [
  { id: "learn", label: "Learn", icon: "◎" },
  { id: "use", label: "Use", icon: "◆" },
  { id: "search", label: "Search", icon: "⌕" },
  { id: "settings", label: "Settings", icon: "⚙︎" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const tabFromHash = (): Tab => TABS.find((t) => `#${t.id}` === window.location.hash)?.id ?? "learn";

async function fetchPack(path: string): Promise<LanguagePack> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}pack.json`);
  if (!res.ok) throw new Error(`Could not load pack (${res.status}).`);
  return res.json();
}

export function App() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pack, setPack] = useState<LanguagePack | null>(null);
  const [state, setState] = useState<PackState | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [local, setLocal] = useState<LocalCard | null>(null);
  const [persist, setPersist] = useState<PersistStatus>("best-effort");

  useEffect(() => {
    void requestPersistence().then(setPersist);
    void loadAppState(packs.map((p) => p.id)).then((s) => setActiveId(s.activePackId));
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const meta = packs.find((p) => p.id === activeId);
  useEffect(() => {
    if (!meta) return;
    let live = true;
    setPack(null);
    setState(null);
    fetchPack(meta.path)
      .then(async (p) => {
        const s = await loadPackState(p);
        if (live) {
          setPack(p);
          setState(s);
        }
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [meta]);

  useEffect(() => {
    if (meta) document.title = `Yán · ${meta.languageName}`;
  }, [meta]);

  // Latest state in a ref so updates save immediately (not inside a React updater, which may re-run).
  const stateRef = useRef(state);
  stateRef.current = state;
  const update = useCallback(
    (patch: Partial<PackState>) => {
      const current = stateRef.current;
      if (!current || !meta) return;
      const next = { ...current, ...patch };
      stateRef.current = next;
      setState(next);
      void savePackState(meta.id, next);
    },
    [meta],
  );

  const value = useMemo<PackContextValue | null>(() => {
    if (!meta || !pack || !state) return null;
    return {
      meta,
      pack,
      state,
      update,
      resolve: (e) => resolveEntry(e, state.context),
      entry: (id) => pack.entries[id],
      showLocal: setLocal,
    };
  }, [meta, pack, state, update]);

  const goTab = (t: Tab) => {
    window.location.hash = t;
    setTab(t);
    window.scrollTo(0, 0);
  };

  if (packs.length === 0)
    return <p className="view">No language packs are bundled in this build.</p>;
  if (error) return <p className="view notice">{error}</p>;
  if (!value || !meta)
    return (
      <p className="view" aria-busy="true">
        Loading…
      </p>
    );

  const activeBundles = bundles.filter((b) => b.packs.some((p) => p.packId === meta.id));
  const footer = repairEntryIds(value.pack)
    .map((id) => value.pack.entries[id])
    .filter((e) => e !== undefined)
    .map((e) => value.resolve(e).native);

  return (
    <PackContext.Provider value={value}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <div className="app-title">
          <span className="brand">Yán</span>
          <span className="pack-name">
            {meta.languageName} · <span {...nativeAttrs(meta)}>{meta.nativeName}</span>
          </span>
        </div>
        {tab !== "settings" && <ContextBar />}
      </header>
      <UpdateBanner />
      <main id="main">
        {tab === "learn" && <LearnView />}
        {tab === "use" && (
          <UseView
            bundleNotes={activeBundles.flatMap((b) =>
              (b.cultureAppendices ?? []).map((a) => (
                <section key={`${b.id}-${a.title}`} className="card">
                  <h2>{a.title}</h2>
                  <ul>
                    {a.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  <p className="note">
                    Source: {a.source.title} (checked {a.source.dateChecked})
                  </p>
                </section>
              )),
            )}
          />
        )}
        {tab === "search" && <SearchView />}
        {tab === "settings" && (
          <SettingsView
            packs={packs}
            persist={persist}
            onSwitchPack={(id) => {
              setActiveId(id);
              void saveAppState({ v: 1, activePackId: id });
            }}
            onImported={async () => {
              // Re-read saved state in place so Settings stays mounted (and its status message visible).
              const app = await loadAppState(packs.map((p) => p.id));
              if (app.activePackId !== meta.id) setActiveId(app.activePackId);
              else setState(await loadPackState(value.pack));
            }}
            bundleSummary={activeBundles.map((b) => (
              <section key={b.id}>
                <h2>{b.title}</h2>
                <ul>
                  {b.packs.map((p) => (
                    <li key={p.packId}>
                      {packs.find((x) => x.id === p.packId)?.languageName ?? p.packId}:{" "}
                      {p.allocationPercent}% of study time
                    </li>
                  ))}
                </ul>
                <p className="note">{b.allocationNote}</p>
              </section>
            ))}
          />
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => goTab(t.id)}
          >
            <span aria-hidden="true" className="nav-icon">
              {t.icon}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {local && <ShowToLocal card={local} footer={footer} onClose={() => setLocal(null)} />}
    </PackContext.Provider>
  );
}
