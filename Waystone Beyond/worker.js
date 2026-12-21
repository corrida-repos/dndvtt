const local = "http://127.0.0.1:3377";
const valid = (id) => /^[1-9]\d{0,14}$/.test(id);
async function post(pair, payload) {
  const r = await fetch(local + "/api/bridge", {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: pair.code,
      campaign: pair.campaign,
      ...payload,
    }),
  });
  if (!r.ok) throw Error("Waystone declined the update");
  return r.json();
}
async function portrait(url) {
  if (/^data:image\/(png|webp|jpeg);base64,/.test(url) && url.length < 650000)
    return url.split(",")[1];
  const u = new URL(url);
  if (
    !["www.dndbeyond.com", "media.dndbeyond.com"].includes(u.hostname) ||
    u.protocol !== "https:" ||
    !u.pathname.startsWith("/avatars/")
  )
    return;
  const r = await fetch(u, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return;
  const blob = await r.blob();
  if (blob.size > 5000000) return;
  const image = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(384, 384);
  const side = Math.min(image.width, image.height);
  canvas
    .getContext("2d")
    .drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      384,
      384,
    );
  image.close();
  const bytes = new Uint8Array(
    await (
      await canvas.convertToBlob({ type: "image/webp", quality: 0.9 })
    ).arrayBuffer(),
  );
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
// Tabs opened before the extension was installed may have no live reader.
async function askReader(tabs, path, message) {
  for (const tab of tabs) {
    if (!tab.url || tab.id == null) continue;
    const url = new URL(tab.url);
    if (
      url.origin !== "https://www.dndbeyond.com" ||
      !url.pathname.replace(/\/$/, "").endsWith(path)
    )
      continue;
    try {
      const reply = await chrome.tabs.sendMessage(tab.id, message);
      if (reply?.ready) return true;
    } catch {
      // Try the next matching tab before opening a fresh one.
    }
  }
  return false;
}
async function openSheet(tabs, id, previous) {
  const path = "/characters/" + id;
  if (await askReader(tabs, path, { type: "readSheet", id })) return 2;
  const url = "https://www.dndbeyond.com" + path;
  if (!previous) {
    try {
      await chrome.tabs.create({ url, active: false });
      return 1;
    } catch {
      // Some embedded browsers cannot create tabs in the background.
    }
  }
  try {
    await chrome.tabs.create({ url });
    return 2;
  } catch {
    // A failed tab must neither block the rest of the roster nor prevent retry.
  }
  return previous || 0;
}
async function handle(msg, sender) {
  const page = new URL(sender.url);
  if (msg.type === "pair") {
    if (
      page.origin !== local ||
      !page.pathname.startsWith("/room/") ||
      !valid(msg.campaign) ||
      !msg.code
    )
      return;
    const pair = {
      campaign: msg.campaign,
      code: msg.code,
      ids: [],
      opened: {},
    };
    await chrome.storage.local.set({ pair });
    const tabs = await chrome.tabs
      .query({
        url: "https://www.dndbeyond.com/*",
      })
      .catch(() => []);
    const path = "/campaigns/" + msg.campaign;
    if (
      !(await askReader(tabs, path, { type: "readCampaign", id: msg.campaign }))
    )
      await chrome.tabs.create({ url: "https://www.dndbeyond.com" + path });
    return { ok: true };
  }
  if (page.origin !== "https://www.dndbeyond.com") return;
  const { pair } = await chrome.storage.local.get("pair");
  if (!pair) return;
  const campaign = page.pathname.match(/^\/campaigns\/(\d+)\/?$/)?.[1];
  const id = page.pathname.match(
    /^\/(?:profile\/[^/]+\/)?characters\/(\d+)\/?$/,
  )?.[1];
  if (msg.type === "gameLog" && campaign === pair.campaign && pair.ids.length)
    return post(pair, { log: msg.log });
  if (msg.type === "roster" && campaign === pair.campaign) {
    const result = await post(pair, { roster: msg.roster });
    const ids = msg.roster.map((c) => c.id).filter(valid);
    const waiting = Array.isArray(result.waiting)
      ? new Set(result.waiting)
      : undefined;
    const opened = Object.fromEntries(
      ids.map((id) => [id, pair.opened?.[id] || 0]),
    );
    // Update membership before asking a sheet to send its first snapshot.
    await chrome.storage.local.set({ pair: { ...pair, ids, opened } });
    const pending = ids.filter(
      (id) =>
        !pair.ids.includes(id) ||
        (!opened[id] && (!waiting || waiting.has(id))) ||
        (opened[id] === 1 && waiting?.has(id)),
    );
    if (pending.length) {
      const tabs = await chrome.tabs
        .query({
          url: "https://www.dndbeyond.com/*",
        })
        .catch(() => []);
      for (const id of pending)
        opened[id] = await openSheet(tabs, id, opened[id]);
      await chrome.storage.local.set({ pair: { ...pair, ids, opened } });
    }
    return { ok: true };
  }
  if (msg.type === "poll" && id && msg.id === id && pair.ids.includes(id))
    return post(pair, { poll: id });
  if (
    msg.type !== "sheet" ||
    !id ||
    id !== msg.character?.id ||
    !pair.ids.includes(id)
  )
    return;
  const character = msg.character;
  const key = pair.code + ":" + id;
  const cached = (await chrome.storage.session.get(key))[key];
  if (msg.art && cached !== msg.art)
    character.portrait = await portrait(msg.art).catch(() => undefined);
  let result;
  try {
    result = await post(pair, { character });
  } catch (error) {
    if (!character.portrait) throw error;
    // A bad portrait must not block a valid stat snapshot.
    delete character.portrait;
    result = await post(pair, { character });
  }
  if (character.portrait && result.portrait)
    await chrome.storage.session.set({ [key]: msg.art });
  return { ok: true, art: result.portrait };
}
let pairing = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const run = () => handle(message, sender);
  const task =
    message?.type === "pair" || message?.type === "roster"
      ? (pairing = pairing.catch(() => {}).then(run))
      : run();
  task.then(
    (r) => reply(r || { ok: false }),
    () => reply({ ok: false }),
  );
  return true;
});
