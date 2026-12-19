import React, { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";

// Keep the source on the DM's machine. The canvas is both the preview
// and the only image sent to the server.
export function PortraitCrop({
  canvas,
  busy,
}: {
  canvas: React.RefObject<HTMLCanvasElement | null>;
  busy: (pending: boolean) => void;
}) {
  const [image, setImage] = useState<ImageBitmap>();
  const [error, setError] = useState("");
  const [zoom, Z] = useState(1),
    [x, X] = useState(50),
    [y, Y] = useState(50),
    [round, R] = useState(true);
  const generation = useRef(0);
  function center() {
    Z(1);
    X(50);
    Y(50);
  }
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => () => image?.close(), [image]);
  useEffect(() => {
    if (!image || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!;
    const side = Math.min(image.width, image.height) / zoom;
    ctx.clearRect(0, 0, 512, 512);
    ctx.save();
    if (round) {
      ctx.beginPath();
      ctx.arc(256, 256, 256, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      image,
      ((image.width - side) * x) / 100,
      ((image.height - side) * y) / 100,
      side,
      side,
      0,
      0,
      512,
      512,
    );
    ctx.restore();
  }, [canvas, image, x, y, zoom, round]);
  function clear() {
    generation.current++;
    setImage(undefined);
    setError("");
    busy(false);
    center();
  }
  async function load(file: File) {
    clear();
    const id = generation.current;
    busy(true);
    try {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > 25 * 1024 * 1024
      )
        throw Error();
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (id !== generation.current) {
        bitmap.close();
        return;
      }
      if (bitmap.width * bitmap.height > 50000000) {
        bitmap.close();
        throw Error();
      }
      setImage(bitmap);
      busy(false);
    } catch {
      if (generation.current === id)
        setError(
          "Choose a readable PNG, JPEG or WebP up to 25 MB and 50 megapixels.",
        );
    }
  }
  return (
    <div className="portraitCrop">
      <label>
        Custom portrait
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void load(f);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {image && (
        <>
          <canvas
            width={512}
            height={512}
            ref={canvas}
            aria-label="Token preview"
          />
          <div className="cluster">
            <button
              aria-pressed={round}
              className={round ? "on" : ""}
              onClick={() => R(true)}
            >
              Round
            </button>
            <button
              aria-pressed={!round}
              className={!round ? "on" : ""}
              onClick={() => R(false)}
            >
              Square
            </button>
            <button onClick={center}>
              <RotateCcw />
              Center
            </button>
          </div>
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              step=".05"
              value={zoom}
              onChange={(e) => Z(+e.target.value)}
            />
          </label>
          {(image.width > image.height || zoom > 1) && (
            <label>
              Horizontal position
              <input
                type="range"
                value={x}
                onChange={(e) => X(+e.target.value)}
              />
            </label>
          )}
          {(image.height > image.width || zoom > 1) && (
            <label>
              Vertical position
              <input
                type="range"
                value={y}
                onChange={(e) => Y(+e.target.value)}
              />
            </label>
          )}
        </>
      )}
      {(image || error) && (
        <button onClick={clear}>Remove custom picture</button>
      )}
    </div>
  );
}
