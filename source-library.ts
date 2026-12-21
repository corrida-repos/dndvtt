import { api } from "./api";

export const sourceRoot =
  "https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/";
const manifestUrl =
  "https://api.github.com/repos/5etools-mirror-3/5etools-src/git/trees/main?recursive=1";
export type SourceSearchResult = {
  path: string;
  location: string;
  name: string;
  source: string;
  kind: string;
};
export type CachedSource = { path: string; bytes: number };

export async function savedBook(path: string) {
  const response = await fetch(
    "/api/compendium/book?path=" + encodeURIComponent(path),
  );
  if ([403, 404].includes(response.status)) return;
  if (!response.ok) throw Error("Source library unavailable.");
  return response.json();
}
export async function storeBook(path: string, data: unknown) {
  return api("compendium/book", { path, data });
}
export async function fetchSource(path: string, signal?: AbortSignal) {
  const response = await fetch(
    sourceRoot + path.split("/").map(encodeURIComponent).join("/"),
    {
      credentials: "omit",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(22000)])
        : AbortSignal.timeout(22000),
    },
  );
  if (!response.ok) throw Error("Source unavailable: " + path);
  return response.json();
}
export async function syncSources(
  progress: (message: string) => void,
  signal: AbortSignal,
) {
  const [manifest, cached] = await Promise.all([
    fetch(manifestUrl, {
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
    }).then(async (r) => {
      if (!r.ok) throw Error("Source manifest unavailable.");
      return r.json();
    }),
    api("compendium") as Promise<CachedSource[]>,
  ]);
  if (manifest.truncated || !Array.isArray(manifest.tree))
    throw Error("Source manifest is incomplete.");
  const files = manifest.tree
    .filter(
      (entry: any) =>
        entry.type === "blob" && /^data\/[\w./-]+\.json$/.test(entry.path),
    )
    .map((entry: any) => String(entry.path).slice(5));
  const present = new Set(cached.map((file) => file.path));
  const missing = files.filter((path: string) => !present.has(path));
  let done = files.length - missing.length;
  const failed: string[] = [];
  progress(`${done} / ${files.length} source files saved`);
  for (let i = 0; i < missing.length; i += 4) {
    if (signal.aborted) break;
    await Promise.all(
      missing.slice(i, i + 4).map(async (path: string) => {
        try {
          await storeBook(path, await fetchSource(path, signal));
          done++;
        } catch {
          if (!signal.aborted) failed.push(path);
        }
        progress(
          `${done} / ${files.length} source files saved${failed.length ? " · " + failed.length + " unavailable" : ""}`,
        );
      }),
    );
  }
  return { total: files.length, done, failed, cancelled: signal.aborted };
}

export function sourceFilePath(file: File) {
  const relative = file.webkitRelativePath || "";
  const marker = relative.lastIndexOf("/data/");
  if (marker >= 0) return relative.slice(marker + 6);
  if (relative.startsWith("data/")) return relative.slice(5);
  if (relative) return relative.split("/").slice(1).join("/");
  return "imports/" + file.name.replace(/[^\w.-]/g, "_");
}
