import React, { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { references, referenceKit } from "./References";
import { formatEntries } from "./bestiary";
import {
  savedBook,
  sourceFilePath,
  storeBook,
  syncSources,
  type CachedSource,
  type SourceSearchResult,
} from "./source-library";
import type { KitTemplate, ToolCategory } from "./dm-kits";

function recordText(record: any) {
  if (!record || typeof record !== "object") return "";
  const sections = [
    "entries",
    "entriesHigherLevel",
    "trait",
    "action",
    "bonus",
    "reaction",
    "legendary",
    "spellcasting",
    "effect",
    "trigger",
    "countermeasures",
    "description",
  ];
  return sections
    .flatMap((name) =>
      record[name]
        ? [
            name.charAt(0).toUpperCase() +
              name.slice(1) +
              "\n" +
              formatEntries(record[name]),
          ]
        : [],
    )
    .join("\n\n");
}
export function CompendiumLibrary({
  prepare,
}: {
  prepare: (spec: KitTemplate, category: ToolCategory) => void;
}) {
  const [files, setFiles] = useState<CachedSource[]>([]),
    [status, setStatus] = useState(""),
    [query, setQuery] = useState(""),
    [rows, setRows] = useState<SourceSearchResult[]>([]),
    [selected, setSelected] = useState<SourceSearchResult>(),
    [record, setRecord] = useState<any>(),
    [busy, setBusy] = useState(false);
  const sync = useRef<AbortController | null>(null);
  const searchId = useRef(0);
  const refresh = async () => {
    try {
      setFiles(await api("compendium"));
    } catch (e) {
      setStatus((e as Error).message);
    }
  };
  useEffect(() => {
    void refresh();
    return () => sync.current?.abort();
  }, []);
  async function searchLibrary() {
    const id = ++searchId.current;
    try {
      const found = await api(
        "compendium/search?q=" + encodeURIComponent(query),
      );
      if (id === searchId.current) {
        setRows(found);
        setSelected(undefined);
        setRecord(undefined);
      }
    } catch (e) {
      setStatus((e as Error).message);
    }
  }
  async function open(row: SourceSearchResult) {
    const id = ++searchId.current;
    setSelected(row);
    setRecord(undefined);
    try {
      const source = await savedBook(row.path);
      if (id !== searchId.current) return;
      const location = JSON.parse(row.location) as (string | number)[];
      setRecord(location.reduce((data: any, key) => data?.[key], source));
    } catch (e) {
      setStatus((e as Error).message);
    }
  }
  async function importFiles(input: File[]) {
    setBusy(true);
    let done = 0,
      failed = 0;
    for (const file of input) {
      if (!file.name.endsWith(".json")) continue;
      try {
        if (file.size > 12000000) throw Error("File too large");
        await storeBook(sourceFilePath(file), JSON.parse(await file.text()));
        done++;
      } catch {
        failed++;
      }
      setStatus(done + " saved · " + failed + " skipped");
    }
    setBusy(false);
    void refresh();
  }
  async function syncAll() {
    const controller = new AbortController();
    sync.current = controller;
    setBusy(true);
    try {
      const result = await syncSources(setStatus, controller.signal);
      setStatus(
        result.done +
          " / " +
          result.total +
          " source JSON files saved" +
          (result.cancelled
            ? " · paused"
            : result.failed.length
              ? " · " + result.failed.length + " unavailable"
              : ""),
      );
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      sync.current = null;
      setBusy(false);
      void refresh();
    }
  }
  const playable =
    selected && record
      ? references({ [selected.kind]: [record] })[0]
      : undefined;
  return (
    <details className="toolReference sourceDesk">
      <summary>Source library · {files.length} files saved</summary>
      <p>
        Save source JSON to this Waystone host for offline search and encounter
        preparation.
      </p>
      <div className="cluster">
        <button
          className="primary"
          disabled={busy}
          onClick={() => void syncAll()}
        >
          Save 5etools source library
        </button>
        {sync.current && (
          <button onClick={() => sync.current?.abort()}>Pause download</button>
        )}
      </div>
      <label>
        Import source JSON
        <input
          type="file"
          accept=".json"
          multiple
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void importFiles(files);
          }}
        />
      </label>
      <label>
        Import 5etools data folder
        <input
          type="file"
          multiple
          ref={(node) => {
            node?.setAttribute("webkitdirectory", "");
          }}
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void importFiles(files);
          }}
        />
      </label>
      <output>{status}</output>
      <small>
        {(files.reduce((sum, f) => sum + f.bytes, 0) / 1024 / 1024).toFixed(1)}{" "}
        MB stored on the host.
      </small>
      <label>
        Search source library
        <input
          aria-label="Search source library"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void searchLibrary();
            }
          }}
        />
      </label>
      <button onClick={() => void searchLibrary()}>Search saved sources</button>
      <div className="sourceResults">
        {rows.map((row) => (
          <button
            key={row.path + row.location}
            className={
              selected?.path === row.path && selected.location === row.location
                ? "on"
                : ""
            }
            onClick={() => void open(row)}
          >
            {row.name}{" "}
            <small>
              {row.source} · {row.kind}
            </small>
          </button>
        ))}
      </div>
      {record && selected && (
        <section className="toolReference">
          <h3>{selected.name}</h3>
          <small>
            {selected.source} · {selected.path}
          </small>
          <div className="referenceText">
            {playable?.text ||
              recordText(record) ||
              "Structured source record."}
          </div>
          {playable && (
            <button
              className="primary"
              onClick={() => {
                try {
                  const spec = referenceKit(playable);
                  if (spec.category !== "Reference")
                    prepare(spec, spec.category);
                } catch (e) {
                  setStatus((e as Error).message);
                }
              }}
            >
              Prepare in scene
            </button>
          )}
          <details>
            <summary>Full saved JSON record</summary>
            <pre className="sourceRaw">{JSON.stringify(record, null, 2)}</pre>
          </details>
        </section>
      )}
    </details>
  );
}
