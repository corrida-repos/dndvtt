// Only rendered character data is used. Never read account tokens or cookies.
(() => {
  const get = (el, sel) => el?.querySelector(sel);
  const txt = (el) => (el?.innerText || el?.textContent || "").trim();
  const number = (value) => {
    const n = String(value)
      .replaceAll("−", "-")
      .match(/[+-]?\d+/);
    return n ? Number(n[0]) : undefined;
  };
  const first = (root, selectors) =>
    selectors
      .split(",")
      .map((s) => get(root, s))
      .find(Boolean);
  function roster() {
    const rows = new Map();
    const main =
      get(document, "main,#content,.ddb-campaigns-detail") || document.body;
    for (const a of main.querySelectorAll('a[href*="/characters/"]')) {
      const url = new URL(a.href);
      const id = url.pathname.match(
        /^\/(?:profile\/[^/]+\/)?characters\/(\d+)\/?$/,
      )?.[1];
      if (
        !id ||
        url.origin !== location.origin ||
        a.closest(
          'nav,footer,aside,[class*="notes" i],[class*="description" i]',
        )
      )
        continue;
      const card = a.closest(
        'article,li,.ddb-campaigns-character-card,[class*="campaign" i][class*="characters" i],[class*="characterCard" i],[class*="character-card" i]',
      );
      if (!card) continue;
      const name = txt(first(card, '[class*="name" i],h3,h4')) || txt(a);
      const title =
        name && !/^(view|edit|open|view character|view sheet)$/i.test(name)
          ? name.slice(0, 64)
          : "Character " + id;
      if (!rows.has(id) || !title.startsWith("Character "))
        rows.set(id, { id, name: title });
    }
    if (
      !rows.size &&
      !/no (?:active )?characters (?:in|have|yet)/i.test(txt(main))
    )
      return;
    return [...rows.values()];
  }
  function sheet(id) {
    const read = (selectors) => txt(first(document, selectors));
    const name =
      read(
        '.ddbc-character-name,.ct-character-name,[class*="characterName" i],[class*="character-name" i],header h1',
      ) ||
      document.title
        .split(/[|–]/)[0]
        .replace(/['’]s Character Sheet.*/i, "")
        .trim();
    if (!name || name.length > 64) return;
    const scores = {};
    const stats = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];
    for (const el of document.querySelectorAll(
      '.ddbc-ability-summary,.ct-ability-summary,[class*="abilitySummary_" i],[class*="ability-summary" i]',
    )) {
      const key = stats.find((k) =>
        new RegExp(
          "\\b" + k + "(?:ength|terity|stitution|elligence|dom|risma)?\\b",
          "i",
        ).test(txt(el)),
      );
      if (!key) continue;
      const score = txt(
        first(
          el,
          '[class*="__secondary"],[class*="secondary_" i],[class*="score" i]',
        ),
      );
      const values = [score, ...txt(el).split(/\s+/)].filter(
        (v) => /^\d{1,2}$/.test(v) && Number(v) > 0 && Number(v) <= 40,
      );
      if (values.length) scores[key] = Number(values[0]);
    }
    const health = {};
    for (const item of document.querySelectorAll(
      '[class*="hp-item"],[class*="hpItem"],[class*="hitPointsBox"],.ct-quick-info__health [class*="styles_innerContainer"] [class*="styles_item"]',
    )) {
      const text = txt(item);
      if (text.length > 55) continue;
      const value = number(get(item, "input")?.value || text);
      if (/current/i.test(text) && !/max/i.test(text)) health.hp = value;
      if (/max/i.test(text) && !/current/i.test(text)) health.maxHp = value;
    }
    const block = read(
      '.ct-health-summary,[class*="healthSummary" i],[class*="hitPoints" i]',
    );
    const pair = block.match(/(\d+)\s*\/\s*(\d+)/);
    const hp =
      health.hp ??
      number(block.match(/current\s*(\d+)/i)?.[1]) ??
      number(pair?.[1]);
    const maxHp =
      health.maxHp ??
      number(block.match(/max(?:imum)?\s*(\d+)/i)?.[1]) ??
      number(pair?.[2]);
    const ac = number(
      read(
        '.ddbc-armor-class-box__value,.ct-armor-class-box__value,[class*="armorClassBox" i],[class*="armor-class" i],[class*="armorClass" i]',
      ),
    );
    const details = read(
      '.ddbc-character-summary__classes,.ct-character-summary__classes,[class*="characterSummary" i] [class*="classes" i]',
    );
    const level =
      number(
        read(
          '.ddbc-character-progression-summary__level,.ct-character-progression-summary__level,[class*="level" i][class*="progression" i]',
        ).match(/(?:level|lvl)\s*(\d+)/i)?.[1],
      ) || details.match(/\d+/g)?.reduce((a, b) => a + Number(b), 0);
    const initiative = number(
      read(
        '.ddbc-initiative-box__value,.ct-initiative-box__value,[class*="initiativeBox" i],[class*="initiative-box" i]',
      ),
    );
    const initBox = first(
      document,
      '.ddbc-initiative-box,.ct-initiative-box,[class*="initiativeBox" i],[class*="initiative-box" i]',
    );
    const hint = [
      txt(initBox),
      ...Array.from(
        initBox?.querySelectorAll("[aria-label],[title]") || [],
        (x) => x.getAttribute("aria-label") || x.title,
      ),
    ].join(" ");
    const initiativeMode = initBox
      ? /disadvantage/i.test(hint)
        ? "disadvantage"
        : /advantage/i.test(hint)
          ? "advantage"
          : "normal"
      : undefined;
    const speed = number(
      read(
        '.ddbc-speed-box__box-value,.ct-speed-box__box-value,.ddbc-speed-box__value,[class*="speedBox" i],[class*="speed-box" i]',
      ),
    );
    const passive = number(
      read('.ct-senses__callout-value,[class*="senses"] [class*="callout"]'),
    );
    // Capture only known rows from rendered character panels, never the full page.
    const sections = {};
    for (const [category, selector] of Object.entries({
      Skills: '.ct-skills__item,.ddbc-skills__item,[class*="skillRow" i]',
      Saves:
        '.ddbc-saving-throws-summary__ability,.ct-saving-throws-summary__ability,[class*="savingThrowItem" i]',
      Attacks: '.ct-combat-attack,.ddbc-combat-attack,[class*="attackRow" i]',
      Spells: '.ct-spells-spell,.ddbc-spells-spell,[class*="spellRow" i]',
      "Bonus actions":
        '.ct-actions-list__activatable--bonus-action,[data-action-type="bonus-action"],[class*="bonusActionRow" i]',
      Reactions:
        '.ct-actions-list__activatable--reaction,[data-action-type="reaction"],[class*="reactionRow" i]',
      Slots: '.ct-spells-level-casting,[class*="spellSlots" i]',
      Inventory:
        '.ct-equipment-item,.ddbc-equipment-item,[class*="equipmentRow" i]',
      Features:
        '.ct-feature-snippet,.ddbc-feature-snippet,[class*="featureSnippet" i]',
      Resources: '.ct-limited-use,.ddbc-limited-use,[class*="limitedUse" i]',
      Defenses: '.ct-defenses,.ddbc-defenses,[class*="defenses" i]',
      Senses: '.ct-senses,.ddbc-senses,[class*="sensesSummary" i]',
      Forms:
        '.ct-creatures__item,[class*="creatureRow" i],[class*="wildShape" i]',
    })) {
      const rows = Array.from(document.querySelectorAll(selector), (el) => {
        const boxes = Array.from(el.querySelectorAll('input[type="checkbox"]'));
        return (
          txt(el).replace(/\s+/g, " ") +
          (boxes.length
            ? " " + boxes.filter((b) => b.checked).length + "/" + boxes.length
            : "")
        ).slice(0, 320);
      }).filter(Boolean);
      if (rows.length) sections[category] = [...new Set(rows)].slice(0, 100);
    }
    const avatar = first(
      document,
      '.ddbc-character-avatar__portrait,.ct-character-avatar__portrait,[class*="avatar" i] img,[class*="portrait" i],img[src*="/avatars/"]',
    );
    const art =
      avatar &&
      (avatar.currentSrc ||
        avatar.src ||
        getComputedStyle(avatar).backgroundImage.match(
          /url\(["']?(.*?)["']?\)/,
        )?.[1]);
    if (!Object.keys(scores).length && ac === undefined && hp === undefined)
      return;
    return {
      type: "sheet",
      art,
      character: {
        id,
        name,
        sections,
        classes: details.slice(0, 120) || undefined,
        level,
        scores,
        ac,
        hp,
        maxHp,
        initiative,
        initiativeMode,
        speed,
        passive,
      },
    };
  }
  let last = "",
    sent = 0,
    busy = false;
  async function sync() {
    if (busy || !chrome.runtime?.id) return;
    const id = location.pathname.match(
      /^\/(?:profile\/[^/]+\/)?characters\/(\d+)\/?$/,
    )?.[1];
    const campaign = /^\/campaigns\/\d+\/?$/.test(location.pathname);
    if (!campaign && !id) return;
    busy = true;
    try {
      const data = id ? sheet(id) : { type: "roster", roster: roster() };
      if (!data || (campaign && !data.roster)) return;
      const json = JSON.stringify(data);
      if (last === json && Date.now() - sent < 60000) {
        if (!id || Date.now() - sent < 4500) return;
        const status = await chrome.runtime.sendMessage({ type: "poll", id });
        if (!status?.refresh) return;
      }
      const reply = await chrome.runtime.sendMessage(data);
      if (reply?.ok) {
        last = json;
        sent = Date.now();
      }
    } catch {
    } finally {
      busy = false;
    }
  }
  chrome.runtime.onMessage?.addListener((msg, _sender, reply) => {
    if (
      msg.type !== "readSheet" ||
      !location.pathname.replace(/\/$/, "").endsWith("/characters/" + msg.id)
    )
      return;
    last = "";
    sent = 0;
    reply({ ready: true });
    void sync();
  });
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(sync, 900);
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  setInterval(sync, 5000);
  sync();
})();
