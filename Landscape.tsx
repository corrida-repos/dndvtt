export default function Landscape() {
  let seed = 812;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = (n: number, fn: (i: number) => any) =>
    Array.from({ length: n }, (_, i) => fn(i));
  function ridge(
    h: number,
    amp: number,
    rough: number,
    fill: string,
    trees = false,
  ) {
    let y = 0,
      d = "M-10 920",
      pines = "";
    for (let i = -5; i < 610; i++) {
      const x = i * 2;
      y = y * 0.95 + (rand() - 0.5) * rough;
      const v =
        h +
        Math.sin(x * 0.006 + amp) * amp +
        Math.sin(x * 0.014) * amp * 0.25 +
        y;
      d += "L" + x + " " + v.toFixed(1);
      if (trees && rand() < 0.4) {
        const l = rand() * (h - 500) * 0.58 + 8;
        pines += "M" + x + " " + v.toFixed(1);
        for (let k = 0; k < 8; k++)
          pines +=
            "l" +
            (-l * (1 - k / 9) * 0.157).toFixed(1) +
            " 0 " +
            (l * (1 - k / 9) * 0.157).toFixed(1) +
            " " +
            (-l / 8).toFixed(1);
        pines += "l" + (l * 0.14).toFixed(1) + " " + l.toFixed(1) + "z";
      }
    }
    return <path fill={fill} d={d + "L1220 920Z" + pines} />;
  }
  return (
    <svg
      className="land"
      viewBox="0 0 1200 900"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#0d1d2b" />
          <stop offset=".35" stopColor="#32636c" />
          <stop offset=".62" stopColor="#f4bb79" />
          <stop offset="1" stopColor="#16343b" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#ffe1a0" stopOpacity=".72" />
          <stop offset="1" stopColor="#fdb068" stopOpacity="0" />
        </radialGradient>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".54"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <rect width="1200" height="900" fill="url(#sky)" />
      {list(300, (i) => (
        <circle
          key={i}
          cx={rand() * 1200}
          cy={rand() * 400}
          r={rand() * 1.4}
          fill="#ffefcb"
          opacity={rand()}
        />
      ))}
      <circle cx="650" cy="369" r="338" fill="url(#halo)" />
      <g fill="none" stroke="#f8ce90" opacity=".58">
        <circle cx="650" cy="369" r="201" />
        <circle cx="650" cy="369" r="209" />
        <path d="M650 85V213M641 131l9-21 9 21-9 21zM389 369H907" />
      </g>
      <circle cx="650" cy="369" r="147" fill="#ffe1a2" />
      {list(36, (i) => (
        <ellipse
          key={i}
          cx={rand() * 1200}
          cy={rand() * 220 + 295}
          rx={rand() * 220}
          ry={rand() * 4}
          fill="#ffd7a3"
          opacity=".17"
        />
      ))}
      {ridge(466, 50, 13, "#977f69")}
      {ridge(505, 61, 9, "#516568")}
      <g fill="#203d46">
        <path d="M360 680L457 566 531 539 556 493 600 475 730 456 760 502 791 534 845 607 1000 680Z" />
        {[
          [566, 437, 24],
          [591, 392, 35],
          [609, 347, 22],
          [635, 305, 34],
          [664, 376, 25],
          [697, 354, 24],
          [728, 420, 21],
        ].map(([x, y, w]) => (
          <g key={x} transform={"translate(" + x + " " + y + ")"}>
            <rect width={w} height={505 - y} />
            <path
              d={"M-5 0L" + w / 2 + " " + -w * 2.35 + "L" + (w + 5) + " 0Z"}
            />
            <path stroke="#203d46" d={"M" + w / 2 + " 0v-" + w * 3} />
            <path
              fill="#d6924c"
              d={"M" + w / 2 + " " + -w * 3 + "q20 9 36 2q-15 9 -36 7z"}
            />
            {list(5, (i) => (
              <rect
                key={i}
                fill="#ffce74"
                opacity={rand()}
                x={w * 0.32}
                y={9 + i * 19}
                width="3"
                height="8"
              />
            ))}
          </g>
        ))}
        <path d="M740 460Q825 526 950 441V473Q920 466 912 537H899Q886 440 845 550H834Q794 449 780 538L740 494Z" />
        {list(8, (i) => (
          <path
            key={i}
            transform={
              "translate(" +
              (765 + rand() * 117) +
              " " +
              (230 + rand() * 101) +
              ") scale(" +
              (0.4 + rand()) +
              ")"
            }
            d="M-10-4Q-4-4 0 0Q5-6 12-5Q3-2 0 4Z"
          />
        ))}
      </g>
      {ridge(598, 38, 5, "#30545a", true)}
      {ridge(672, 67, 6, "#163840", true)}
      <path
        fill="#ba9970"
        opacity=".65"
        d="M620 654q245 34 63 62t60 120H337q83-83 283-116t0-66"
      />
      {ridge(814, 110, 7, "#0a222b", true)}
      {ridge(877, 77, 6, "#07151d", true)}
      <rect
        width="100%"
        height="100%"
        filter="url(#grain)"
        opacity=".16"
        style={{ mixBlendMode: "overlay" }}
      />
    </svg>
  );
}
