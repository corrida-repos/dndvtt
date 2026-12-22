import { createServer, type Server, type IncomingMessage } from "node:http";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { resolve } from "node:path";

export class HomeHost {
  private publicPort = -1;
  private ticket = "";
  private local = "";
  publicUrl = "";
  private ready = false;
  get inviteOrigin() {
    return this.ready ? this.publicUrl : "";
  }
  player(req: IncomingMessage) {
    return req.socket.localPort === this.publicPort;
  }
  allowed(req: IncomingMessage) {
    const origin = this.player(req) ? this.publicUrl : this.local;
    return (
      !!origin &&
      (this.player(req) || "http://" + req.headers.host === origin) &&
      (!req.headers.origin || req.headers.origin === origin)
    );
  }
  redeem(token: string) {
    if (!this.ticket || token !== this.ticket) return false;
    this.ticket = "";
    return true;
  }
  async start(app: Server) {
    const address = app.address();
    if (!address || typeof address === "string")
      throw Error("Missing local server");
    this.local = "http://127.0.0.1:" + address.port;
    // Keep the DM and player trust boundary independent of forwarded headers.
    const gateway = createServer();
    gateway.on("request", (req, res) => {
      if (!this.allowed(req)) {
        res.writeHead(403);
        res.end();
        return;
      }
      app.emit("request", req, res);
    });
    gateway.on("upgrade", (req, socket, head) => {
      if (!this.allowed(req)) {
        socket.destroy();
        return;
      }
      app.emit("upgrade", req, socket, head);
    });
    gateway.listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const endpoint = gateway.address();
    if (!endpoint || typeof endpoint === "string")
      throw Error("Missing player port");
    this.publicPort = endpoint.port;
    const tunnel = spawn(
      process.env.CLOUDFLARED ||
        (process.platform === "win32"
          ? resolve("cloudflared.exe")
          : "cloudflared"),
      [
        "tunnel",
        "--no-autoupdate",
        "--url",
        "http://127.0.0.1:" + endpoint.port,
      ],
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    const stop = () => {
      tunnel.kill();
      process.exit(0);
    };
    process.once("exit", () => tunnel.kill());
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    const offline = () => {
      this.ready = false;
      this.publicUrl = "";
      gateway.close();
      console.error(
        "Player tunnel unavailable. You can prepare locally. Restart Waystone to retry.",
      );
    };
    tunnel.once("error", (e) => console.error(e.message));
    tunnel.once("close", offline);
    for (const input of [tunnel.stdout, tunnel.stderr]) {
      createInterface({ input }).on("line", (line) => {
        const url = line.match(
          /https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=[\s|]|$)/i,
        )?.[0];
        if (url && !this.publicUrl) this.publicUrl = url;
        if (/Registered tunnel connection/i.test(line)) this.ready = true;
        if (
          this.inviteOrigin &&
          (url || /Registered tunnel connection/i.test(line))
        ) {
          console.log(
            "Player tunnel online at " +
              this.publicUrl +
              "\nUse Invite inside a room to copy its link.",
          );
        }
        if (/\bERR\b/.test(line)) console.error(line);
      });
    }
    const open = (automatic = true) => {
      this.ticket = randomUUID();
      const url = this.local + "/host/" + this.ticket;
      console.log("Private one-use dashboard link (do not share)\n" + url);
      if (automatic && process.platform === "win32")
        spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
          stdio: "ignore",
        }).on("error", () => console.error("Open the private link above."));
    };
    console.log(
      "Keep this window open. Press Enter to reopen the dashboard or Q then Enter to stop.\nWrong browser profile? Type P then Enter. Paste the new private link into the correct profile.",
    );
    open(process.env.WAYSTONE_AUTO_OPEN !== "0");
    createInterface({ input: process.stdin }).on("line", (line) => {
      if (line.trim().toLowerCase() === "q") stop();
      else open(line.trim().toLowerCase() !== "p");
    });
  }
}
