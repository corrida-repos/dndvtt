import { useEffect, useRef, useState } from "react";
export function Tiles({
  src,
  w,
  h,
  masked,
  viewer,
}: {
  src: string;
  w: number;
  h: number;
  masked?: boolean;
  viewer?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [fallback, set] = useState(
    () => matchMedia("(pointer: coarse)").matches || w * h > 16000000,
  );
  const tiles: { x: number; y: number; url: string }[] = [];
  for (let x = 0; x < w; x += 1024)
    for (let y = 0; y < h; y += 1024)
      tiles.push({
        x,
        y,
        url:
          src +
          "/" +
          x / 1024 +
          "/" +
          y / 1024 +
          (masked
            ? "?player=1" +
              (viewer ? "&viewer=" + encodeURIComponent(viewer) : "")
            : ""),
      });
  useEffect(() => {
    if (fallback) return;
    let dead = false,
      dispose = () => {};
    async function paint() {
      const { Application, Sprite, Texture } = await import("pixi.js");
      if (dead) return;
      const app = new Application();
      await app.init({
        width: w,
        height: h,
        autoStart: false,
        background: 0x10181f,
        preference: "webgl",
      });
      dispose = () =>
        app.destroy(true, {
          children: true,
          texture: true,
          textureSource: true,
        });
      if (dead) {
        dispose();
        return;
      }
      host.current!.append(app.canvas);
      await Promise.all(
        tiles.map(async (t) => {
          const img = new Image();
          img.src = t.url;
          await img.decode();
          if (dead) return;
          const sprite = new Sprite(Texture.from(img));
          sprite.position.set(t.x, t.y);
          app.stage.addChild(sprite);
        }),
      );
      if (!dead) app.render();
    }
    paint().catch(() => {
      if (!dead) set(true);
    });
    return () => {
      dead = true;
      dispose();
    };
  }, [src, fallback, viewer, masked]);
  return fallback ? (
    <>
      {tiles.map((t) => (
        <img
          key={t.url}
          className="absolute"
          alt=""
          draggable={false}
          style={{
            left: t.x,
            top: t.y,
            maxWidth: "none",
            pointerEvents: "none",
          }}
          src={t.url}
        />
      ))}
    </>
  ) : (
    <div ref={host} />
  );
}
