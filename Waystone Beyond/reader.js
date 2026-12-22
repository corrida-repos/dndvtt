// Only rendered character data is used. Never read account tokens or cookies.
(() => {
  const native = globalThis.waystoneNative;
  const readerVersion = "1.2.5";
  async function sendReaderMessage(message) {
    if (native) return native.send(message);
    if (!chrome.runtime?.id) return;
    return chrome.runtime.sendMessage(message);
  }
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
      if (
        a.closest(
          '.glc-game-log,ol[class*="GameLogEntries"],li[class*="GameLogEntry"],[data-testid="game-log"]',
        )
      )
        continue;
      const card = a.closest(
        'article,li,.ddb-campaigns-character-card,[class*="campaign" i][class*="characters" i],[class*="characterCard" i],[class*="character-card" i]',
      );
      if (!card) continue;
      const name =
        txt(
          first(
            card,
            '.ddb-campaigns-character-card-header-upper-character-info-primary,[class*="name" i],h3,h4',
          ),
        ) || txt(a);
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
      '.ct-health-summary,.ct-status-summary-mobile__hp,[class*="healthSummary" i],[class*="hitPoints" i]',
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
        '.ddbc-armor-class-box__value,.ct-armor-class-box__value,.ct-combat-mobile__extra--ac .ct-combat-mobile__extra-value,[class*="armorClassBox" i],[class*="armor-class" i],[class*="armorClass" i]',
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
    const mobileInitBox = Array.from(
      document.querySelectorAll(
        '.ct-combat-mobile__extras [class*="boxMobile"]',
      ),
    ).find((el) =>
      /^initiative$/i.test(txt(get(el, '[class*="labelMobile"]'))),
    );
    const initiative =
      number(
        read(
          '.ddbc-initiative-box__value,.ct-initiative-box__value,[class*="initiativeBox" i],[class*="initiative-box" i]',
        ),
      ) ?? number(txt(mobileInitBox));
    const initBox =
      first(
        document,
        '.ddbc-initiative-box,.ct-initiative-box,[class*="initiativeBox" i],[class*="initiative-box" i]',
      ) || mobileInitBox;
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
        '.ddbc-speed-box__box-value,.ct-speed-box__box-value,.ddbc-speed-box__value,.ct-combat-mobile__extra--speed .ct-combat-mobile__extra-value,[class*="speedBox" i],[class*="speed-box" i]',
      ),
    );
    const mobilePerception = Array.from(
      document.querySelectorAll('[class*="minimalItem"]'),
    ).find((el) =>
      /^perception$/i.test(txt(get(el, '[class*="calloutLabel"]'))),
    );
    const passive =
      number(
        read('.ct-senses__callout-value,[class*="senses"] [class*="callout"]'),
      ) ?? number(txt(mobilePerception));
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
        const row = category === "Saves" ? el.parentElement || el : el;
        const boxes = Array.from(
          row.querySelectorAll('input[type="checkbox"]'),
        );
        return (
          txt(row).replace(/\s+/g, " ") +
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
  // Only watch rendered dice results in the paired campaign. No chat or sheet text.
  function readLog() {
    const root = document.querySelector(
      '.glc-game-log,[class*="GameLog_GameLog"],ol[class*="GameLogEntries"],[data-testid="game-log"]',
    );
    const entries = document.querySelectorAll(
      'ol > li[class*="GameLogEntry"], .glc-game-log li[data-roll-id], [data-testid="game-log"] [data-roll-id]',
    );
    const rows = [];
    for (const entry of Array.from(entries).slice(0, 40)) {
      if (entry.querySelector('[class*="Pending"],[aria-busy="true"]'))
        continue;
      const read = (selector, n = 100) =>
        txt(entry.querySelector(selector)).replace(/\s+/g, " ").slice(0, n);
      const link = entry.querySelector('a[href*="/characters/"]');
      const character = link?.pathname?.match(
        /\/characters\/(\d{1,15})\/?$/,
      )?.[1];
      const who = (
        txt(link) ||
        read(
          '[class*="CharacterName"],[class*="RollerName"],[class*="GameLogEntry_Line"] > span:first-child,[class*="MessageContainer"] > [class*="-Line-Flex"]:first-child > span:first-child,[data-testid="roll-author"]',
        ) ||
        entry.getAttribute("data-character-name") ||
        read('[class*="MessageContainer"] > [class*="-Line-Flex"]:first-child')
      )
        .trim()
        .slice(0, 80);
      if (!who) continue;
      const at =
        Date.parse(entry.querySelector("time[datetime]")?.dateTime || "") || 0;
      const event =
        entry.getAttribute("data-roll-id") ||
        entry.getAttribute("data-message-id") ||
        "";
      const mark = (
        entry.getAttribute("data-visibility") ||
        read(
          '[class*="RollTarget"],[class*="RollAudience"],[data-testid="roll-visibility"]',
        )
      ).trim();
      const privacy = [
        entry.className,
        mark,
        ...Array.from(
          entry.querySelectorAll(
            "[aria-label],[title],[class*=Private i],[class*=Whisper i]",
          ),
          (el) =>
            [el.className, el.getAttribute("aria-label"), el.title].join(" "),
        ),
      ].join(" ");
      const audience =
        /private|whisper|hidden|only me|only you|self only|dm only|dungeon master|blind roll|secret roll|only myself|\b(?:self|dm|gm)\b/i.test(
          privacy,
        )
          ? "private"
          : /^(?:to )?(?:everyone|public|all players)$/i.test(mark)
            ? "everyone"
            : "unknown";
      const groups = entry.querySelectorAll('[class*="DiceResultContainer"]');
      for (const [index, group] of Array.from(
        groups.length ? groups : [entry],
      ).entries()) {
        const find = (selector) =>
          txt(group.querySelector(selector))
            .replaceAll("−", "-")
            .replace(/\s+/g, " ");
        // A single log entry can contain both an attack and damage.
        const field = (selector) =>
          find(selector) || (groups.length <= 1 ? read(selector) : "");
        const action = field(
          '[class*="RollAction"],[class*="DiceMessage_Action"],[class*="-ActionName"],[class$="-Action"],[class*="-Action "],[data-testid="roll-action"]',
        );
        const type = field(
          '[class*="-RollType"],[class*="DiceMessage_RollType"],[data-testid="roll-type"]',
        );
        const label = /^initiative(?: check)?$/i.test(type)
          ? type
          : action &&
              type &&
              action !== type &&
              !/^initiative(?: check)?$/i.test(action)
            ? action + " · " + type
            : action ||
              type ||
              entry.getAttribute("data-roll-type") ||
              "Dice roll";
        const value = find(
          '[class*="TotalContainer"] > [class*="Total-"] span,[class*="DiceMessage_Total__"],[data-testid="roll-total"],[class*="RollTotal"],[class*="TotalContainer"] > [class*="Total-"]',
        );
        if (!/^[+-]?\d{1,5}$/.test(value)) continue;
        const formula = find(
          '[class*="-Line-Notation"],[class*="DiceMessage_Notation"],[data-testid="roll-formula"]',
        ).slice(0, 100);
        const detail = find(
          '[class*="-Line-Breakdown"],[class*="DiceMessage_Breakdown"],[data-testid="roll-breakdown"]',
        ).slice(0, 180);
        rows.push({
          who,
          character,
          at: Math.max(0, at),
          event: event ? event.slice(0, 140) + "/" + index : "",
          label: label.slice(0, 100),
          formula,
          detail,
          total: Number(value),
          audience,
        });
        if (rows.length === 40) break;
      }
      if (rows.length === 40) break;
    }
    // Older entries have no message ID. Count equal results from oldest to
    // newest so a later identical roll gets its own identity without changing
    // an existing row when the dice breakdown is expanded or collapsed.
    const occurrences = new Map();
    for (const row of [...rows].reverse()) {
      if (row.event) continue;
      const signature = JSON.stringify([
        row.at,
        row.character,
        row.who,
        row.label,
        row.total,
      ]);
      row.occurrence = occurrences.get(signature) || 0;
      occurrences.set(signature, row.occurrence + 1);
    }
    return { open: !!root || entries.length > 0, rows };
  }
  let epoch = 0,
    previous = "",
    heartbeat = 0,
    checking = false;
  async function logSync() {
    if (
      checking ||
      (!native && !chrome.runtime?.id) ||
      !/^\/campaigns\/\d+\/?$/.test(location.pathname)
    )
      return;
    if (!epoch && Date.now() - heartbeat < 5000) return;
    checking = true;
    try {
      const data = epoch ? readLog() : {};
      const json = JSON.stringify(data);
      if (epoch && previous === json && Date.now() - heartbeat < 20000) return;
      const response = await sendReaderMessage({
        type: "gameLog",
        log: {
          epoch,
          ...data,
          readerVersion: native
            ? readerVersion
            : chrome.runtime.getManifest?.().version,
        },
      });
      const next = response?.enabled || 0;
      previous = next === epoch ? json : "";
      epoch = next;
      heartbeat = Date.now();
    } catch {
      epoch = 0;
      heartbeat = Date.now();
    } finally {
      checking = false;
    }
  }
  setInterval(logSync, 2000);
  logSync();
  let last = "",
    sent = 0,
    busy = false,
    rereadCampaign = false,
    rereadSheet = false;
  async function sync() {
    if (busy || (!native && !chrome.runtime?.id)) return;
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
        const status = await sendReaderMessage({ type: "poll", id });
        if (!status?.refresh) return;
      }
      const reply = await sendReaderMessage(data);
      if (reply?.ok) {
        last = json;
        sent = Date.now();
        if (native && data.type === "roster")
          await native.openSheets(reply.waiting || []);
      }
    } catch {
    } finally {
      busy = false;
      if (rereadCampaign) refreshCampaign();
      else if (rereadSheet) refreshSheet();
    }
  }
  function refreshCampaign() {
    // Let an in-flight roster finish before invalidating its cached snapshot.
    if (busy) {
      rereadCampaign = true;
      return;
    }
    rereadCampaign = false;
    last = "";
    sent = 0;
    void sync().then(() => {
      epoch = 0;
      previous = "";
      heartbeat = 0;
      void logSync();
    });
  }
  function refreshSheet() {
    if (busy) {
      rereadSheet = true;
      return;
    }
    rereadSheet = false;
    last = "";
    sent = 0;
    void sync();
  }
  if (!native)
    chrome.runtime.onMessage?.addListener((msg, _sender, reply) => {
      if (
        msg.type === "readCampaign" &&
        location.pathname.replace(/\/$/, "") === "/campaigns/" + msg.id
      ) {
        reply({ ready: true });
        refreshCampaign();
        return;
      }
      if (
        msg.type !== "readSheet" ||
        !location.pathname.replace(/\/$/, "").endsWith("/characters/" + msg.id)
      )
        return;
      reply({ ready: true });
      refreshSheet();
    });
  let timer, logTimer;
  new MutationObserver(() => {
    clearTimeout(logTimer);
    logTimer = setTimeout(logSync, 300);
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
