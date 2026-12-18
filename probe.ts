import { io, type Socket } from "socket.io-client";

import type { Scene } from "./shared.ts";
import { randomUUID } from "node:crypto";

// These tokens only exercise the protocol. No user artwork enters a diagnostic room.
export function probeBoard(): Scene {
  const piece = {
    id: randomUUID(),
    asset: randomUUID(),
    name: "Scout",
    owner: "dm",
    locked: false,
    size: 1,
    x: 1,
    y: 1,
    angle: 0,
  };
  return {
    id: randomUUID(),
    revision: randomUUID(),
    name: "Connection test",
    w: 600,
    h: 600,
    map: "",
    grid: { x: 0, y: 0, size: 60, opacity: 0.2, color: "#ffffff" },
    ink: [],
    dark: false,
    cells: ["8,8"],
    tokens: [
      piece,
      {
        ...piece,
        name: "Private",
        asset: randomUUID(),
        id: randomUUID(),
        x: 8,
        y: 8,
      },
    ],
  };
}
// No DM cookies or campaign data are sent to the public endpoint.
export async function testPlayers(
  url: string,
  invite: string,
  room: string,
  board: Scene,
  origin = url,
) {
  const scene = board.id;
  const [piece, secret] = board.tokens;
  function verify(v: any, x: number) {
    const tokens = v.scene.tokens;
    if (
      v.dm ||
      v.scene.id !== scene ||
      tokens.length !== 1 ||
      tokens[0].id !== piece.id ||
      tokens[0].x !== x ||
      JSON.stringify(v).includes(secret.id)
    )
      throw Error("Unexpected player view");
  }
  const clients: Socket[] = [];
  const signal = AbortSignal.timeout(20000);
  const start = Date.now();
  async function join(name: string) {
    const response = await fetch(url + "/api/join", {
      method: "POST",
      redirect: "error",
      signal,
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ name, invite }),
    });
    const cookie = response.headers
      .getSetCookie()
      .find((c) => c.startsWith("sid="))
      ?.split(";")[0];
    if (!response.ok || !cookie) throw Error("Join failed");
    return connect(cookie, 1);
  }
  async function connect(cookie: string, x: number) {
    signal.throwIfAborted();
    const socket = io(url, {
      forceNew: true,
      reconnection: false,
      auth: { room },
      transports: ["websocket", "polling"],
      tryAllTransports: true,
      extraHeaders: { Cookie: cookie, Origin: origin },
    });
    clients.push(socket);
    await new Promise<void>((ok, fail) => {
      signal.addEventListener(
        "abort",
        () => fail(Error("Connection timeout")),
        { once: true },
      );
      socket.once("connect_error", fail);
      socket.once("view", (v) => {
        try {
          verify(v, x);
          ok();
        } catch (err) {
          fail(err);
        }
      });
    });
    return { socket, cookie };
  }
  try {
    const { socket: a } = await join("Scout");
    const { socket: b } = await join("Guide");
    const spectator = await join("Observer");
    const sent = Date.now();
    await new Promise<void>((ok, fail) => {
      signal.addEventListener("abort", () => fail(Error("Ping timeout")), {
        once: true,
      });
      b.once("ping", (p) => {
        if (p.x === 2) b.emit("act", { scene, type: "ping", x: 4, y: 4 });
      });
      a.on("ping", (p) => {
        if (p.x === 4) ok();
      });
      a.emit("act", { scene, type: "ping", x: 2, y: 2 });
    });
    const relay = Date.now() - sent;
    const moved = [b, spectator.socket].map(
      (socket) =>
        new Promise<void>((ok, fail) => {
          signal.addEventListener("abort", () => fail(Error("Move timeout")), {
            once: true,
          });
          socket.on("view", (v) => {
            if (v.scene.tokens[0]?.x !== 4) return;
            try {
              verify(v, 4);
              ok();
            } catch (err) {
              fail(err);
            }
          });
        }),
    );
    a.emit("act", { scene, type: "drop", id: piece.id, x: 4, y: 3 });
    await Promise.all(moved);
    spectator.socket.close();
    await connect(spectator.cookie, 4);
    return {
      elapsed: Date.now() - start,
      relay,
      players: 3,
      reconnected: true,
    };
  } finally {
    for (const socket of clients) socket.close();
  }
}
