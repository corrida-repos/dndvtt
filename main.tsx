import { CharacterPicker, type Roster } from "./Beyond";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Dices,
  DoorOpen,
  Eye,
  EyeOff,
  KeyRound,
  ArrowRight,
  Plus,
  Copy,
  Trash2,
  Pencil,
  RefreshCw,
  Hexagon,
  Layers,
  LogOut,
} from "lucide-react";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/cinzel/latin-600.css";
import "./style.css";
import Landscape from "./Landscape";
import Table from "./Table";
import { api } from "./api";
import { InviteButton } from "./Invite";
import { feedbackUrl } from "./feedback";
function Brand() {
  return (
    <div className="brand">
      <svg
        width="40"
        height="44"
        viewBox="0 0 40 44"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <path d="M20 2L38 12V32L20 42L2 32V12ZM2 12L20 9L38 12L32 30L20 42L8 30L2 12M20 2V9L8 30H32L20 9M2 32L8 30M32 30L38 32" />
      </svg>
      Waystone
    </div>
  );
}
const [, route, key] = location.pathname.split("/");
type Viewer = { dm: boolean; room: string; name: string };
function Login({ onLogin }: { onLogin: (user: Viewer) => void }) {
  const join = route === "join",
    [show, set] = useState(false),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [roster, load] = useState<Roster>(),
    [chosen, select] = useState("");
  useEffect(() => {
    if (!join) return;
    let active = true;
    const refresh = async () => {
      try {
        const roster = await api("roster/" + key);
        if (active) load(roster);
      } catch (e: any) {
        if (active) fail(e.message);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const campaign = join && roster?.campaign;
  const allowed =
    !join ||
    (!!roster &&
      (!campaign ||
        (roster.ready &&
          roster.characters.some((c) => c.id === chosen && !c.taken))));
  return (
    <main className={join ? "login guest" : "login"}>
      <section className="art">
        <Landscape />
        <Brand />
        <div className="caption">
          <div className="orn">✦</div>
          <h2>Adventure awaits.</h2>
          <p>Gather your party around a shared virtual tabletop.</p>
        </div>
      </section>
      <section className="entry">
        <Brand />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            fail("");
            if (!allowed) return;
            wait(true);
            const value = new FormData(e.currentTarget).get("value");
            try {
              const u = await api(
                join ? "join" : "login",
                join
                  ? {
                      name: value,
                      invite: key,
                      character: campaign ? chosen : undefined,
                    }
                  : { password: value },
              );
              const viewer = await api("me");
              if (!viewer || viewer.dm !== u.dm || viewer.room !== u.room) {
                throw new Error(
                  "Your browser didn’t retain the session. Allow cookies for this preview and try again.",
                );
              }
              history.replaceState(null, "", join ? "/room/" + u.room : "/");
              onLogin(viewer);
            } catch (e: any) {
              fail(
                e.name === "TimeoutError"
                  ? "Sign-in timed out. Refresh to check your session or try again."
                  : e.message,
              );
              wait(false);
            }
          }}
        >
          <div className="sigil">
            <Hexagon size={64} strokeWidth={0.8} />
            {join ? <Dices /> : <KeyRound />}
          </div>
          <h1>
            {campaign
              ? "Choose your character"
              : join
                ? "Join the party"
                : "Welcome back"}
          </h1>
          {join && !roster ? (
            <p>Checking invitation…</p>
          ) : campaign && roster ? (
            <CharacterPicker
              invite={key}
              roster={roster}
              select={select}
              selected={chosen}
            />
          ) : (
            <>
              <p>
                {join
                  ? "Choose a display name for this session."
                  : "Sign in to manage your tabletop rooms."}
              </p>
              <label htmlFor="value">
                {join ? "Display name" : "DM password"}
              </label>
              <div className="field">
                {join ? <DoorOpen /> : <KeyRound />}
                <input
                  id="value"
                  name="value"
                  autoComplete={join ? "nickname" : "current-password"}
                  type={show || join ? "text" : "password"}
                  required
                  maxLength={join ? 64 : 512}
                  placeholder={join ? "Enter your name" : "Enter your password"}
                />
                {!join && (
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => set(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                )}
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary w-full" disabled={busy || !allowed}>
            {busy ? "Connecting…" : join ? "Join room" : "Sign in"}
            <ArrowRight />
          </button>
          {!join && (
            <>
              <div className="orn">✦</div>
              <p className="hint">
                Joining as a player?
                <br />
                Use the invite link from your DM.
              </p>
            </>
          )}
        </form>
        <a
          className="feedbackLink"
          href={feedbackUrl}
          target="_blank"
          rel="noreferrer"
        >
          Send feedback
        </a>
        <small>WAYSTONE &nbsp; / &nbsp; VIRTUAL TABLETOP</small>
      </section>
    </main>
  );
}
function ConnectionCheck() {
  const [hosting, setHosting] = useState<{ home: boolean; origin: string }>(),
    [hostingError, setHostingError] = useState(""),
    [busy, setBusy] = useState(false),
    [verifiedOrigin, setVerifiedOrigin] = useState(""),
    [status, setStatus] = useState(
      "Check that three guests can reach your table.",
    );
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const next = await api("hosting");
        if (active) {
          setHosting(next);
          setHostingError("");
        }
      } catch (e) {
        if (active)
          setHostingError(
            e instanceof Error
              ? e.message
              : "Could not check the player connection.",
          );
      }
    };
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  if (!hosting?.home && !hostingError) return null;
  if (hosting && !hosting.home) return null;
  return (
    <section className="networkCheck row">
      <button
        className="on"
        disabled={busy || !hosting?.origin}
        onClick={async () => {
          setBusy(true);
          setVerifiedOrigin("");
          setStatus("Joining through Cloudflare…");
          try {
            const r = await api("check", {});
            setVerifiedOrigin(hosting?.origin || "");
            setStatus(
              "Three guests verified movement, fog and reconnection. Ping took " +
                r.relay +
                " ms.",
            );
          } catch (e: any) {
            setStatus(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Testing…" : "Test connection"}
      </button>
      <div>
        <p role="status">
          {hostingError
            ? hostingError
            : hosting?.origin
              ? verifiedOrigin === hosting.origin
                ? "Player connection verified. You can share room invitations."
                : "Player tunnel registered. Test the connection to verify guests can reach it."
              : "Player connection is not ready yet. You can prepare locally while it starts."}
        </p>
        <p role="status">{status}</p>
      </div>
    </section>
  );
}
function Dashboard() {
  const [rooms, set] = useState<any[]>([]),
    [name, change] = useState("");
  function load() {
    api("rooms").then(set);
  }
  useEffect(load, []);
  async function action(action: string, r?: any) {
    try {
      const n = action === "rename" ? prompt("Room name", r.name) : name;
      if (
        (action === "rename" && !n) ||
        (["rotate", "delete"].includes(action) &&
          !confirm(
            action === "rotate"
              ? "Disconnect players and replace invite link?"
              : "Permanently delete this room?",
          ))
      )
        return;
      const result = await api("rooms", { action, name: n, id: r?.id });
      if (action === "create") location.href = "/room/" + result.id;
      else load();
    } catch (e: any) {
      alert(e.message);
    }
  }
  return (
    <div className="dash">
      <header>
        <Brand />
        <div className="row">
          <a
            className="feedbackLink"
            href={feedbackUrl}
            target="_blank"
            rel="noreferrer"
          >
            Send feedback
          </a>
          <button
            onClick={async () => {
              await api("logout", {});
              location.reload();
            }}
          >
            <LogOut /> Sign out
          </button>
        </div>
      </header>
      <main>
        <div className="hero">
          <Landscape />
          <h1>Your rooms</h1>
          <p>Create a tabletop or resume your adventure.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              action("create");
            }}
          >
            <input
              required
              maxLength={64}
              placeholder="New room name"
              value={name}
              onChange={(e) => change(e.target.value)}
            />
            <button className="primary">
              <Plus /> Create room
            </button>
          </form>
        </div>
        <ConnectionCheck />
        <div className="cards">
          {rooms.map((r) => (
            <article key={r.id}>
              <h2>{r.name}</h2>
              <p>
                <Layers /> {r.count} scenes
              </p>
              <div className="row">
                <a className="primary" href={"/room/" + r.id}>
                  Open room <ArrowRight />
                </a>
                <InviteButton invite={r.invite} compact />
                {[
                  ["rename", Pencil],
                  ["duplicate", Copy],
                  ["rotate", RefreshCw],
                  ["delete", Trash2],
                ].map(([k, I]: any) => (
                  <button key={k} title={k} onClick={() => action(k, r)}>
                    <I />
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
function App() {
  const [user, set] = useState<Viewer | null>(null);
  useEffect(() => {
    if (route !== "join")
      api("me").then(
        (initial) => set((current) => current ?? initial),
        () => {},
      );
  }, []);
  if (!user) return <Login onLogin={set} />;
  if (route === "room" || !user.dm)
    return <Table room={user.dm ? key : user.room} />;
  return <Dashboard />;
}
createRoot(document.getElementById("root")!).render(<App />);
