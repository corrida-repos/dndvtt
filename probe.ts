import { io, type Socket } from "socket.io-client";

// No DM cookies or campaign data are sent to the public endpoint.
export async function testPlayers(
  url: string,
  invite: string,
  room: string,
  scene: string,
  origin = url,
) {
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
      socket.once("view", (v) =>
        v.scene.id === scene && !v.dm ? ok() : fail(Error("Wrong room")),
      );
    });
    return socket;
  }
  try {
    const a = await join("Scout");
    const b = await join("Guide");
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
    return { elapsed: Date.now() - start, relay: Date.now() - sent };
  } finally {
    for (const socket of clients) socket.close();
  }
}
