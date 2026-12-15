const paths: Record<string, string> = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  compass: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 7l-3 7-7 3 3-7z",
  survey: "M9 5H5v17h14V5h-4M9 2h6v5H9zM8 12h8m-8 5h5",
  environment: "M1 20 9 6l5 8 3-5 6 11ZM20 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  inspector: "M1 12h6l3-9 4 18 3-9h6",
  target:
    "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.5",
  pin: "M20 10Q20 15 12 22 4 15 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  play: "M6 4v16l14-8z",
  chip: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  theme: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 3v18",
};
export const icon = (k: string) =>
  `<i><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg></i>`;
export const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export function dial(angle: number | null, marks: number[] = []) {
  return `<svg viewBox="-120 -120 240 240" width="100%" aria-hidden="true"><circle r="115" fill="var(--bg)" stroke="var(--line)"/><circle r="69" stroke="var(--line)" fill="none"/>
 ${Array.from({ length: 72 }, (_, i) => `<path transform="rotate(${5 * i})" stroke="${i ? "var(--muted)" : "var(--accent)"}" d="M0 -108v${i % 3 ? 4 : 10}"/>`).join("")}
 ${dirs.map((d, i) => `<text text-anchor="middle" x="${85 * Math.sin((i * Math.PI) / 4)}" y="${5 - 85 * Math.cos((i * Math.PI) / 4)}" fill="${i ? "var(--muted)" : "var(--accent)"}" font-size="${i % 2 ? 11 : 16}" font-weight="600">${d}</text>`).join("")}
 ${marks.length ? marks.map((v, i) => `<path stroke="var(--accent)" stroke-width="2" transform="rotate(${v})" d="M0 0V-60"/><text x="${60 * Math.sin((v * Math.PI) / 180)}" y="${5 - 60 * Math.cos((v * Math.PI) / 180)}" fill="var(--ink)">${i + 1}</text>`).join("") : `<g transform="rotate(${angle ?? 0})" opacity="${angle === null ? 0.48 : 1}"><path d="M0 -64 14 0 0 10 -14 0Z" fill="var(--accent)"/><path d="M0 64 14 0 0 -7 -14 0Z" fill="var(--muted)"/><circle r="7" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/></g>`}
 </svg>`;
}
export function topo(canvas: HTMLCanvasElement) {
  canvas.width = 1600;
  canvas.height = 500;
  const c = canvas.getContext("2d");
  if (!c) return;
  c.scale(2, 2);
  c.strokeStyle = "#64dec119";
  for (let x = 0; x < 800; x += 40) c.strokeRect(x, 0, 40, 260);
  for (let y = 0; y < 260; y += 40) c.strokeRect(0, y, 800, 40);
  const field = (x: number, y: number) =>
    Math.sin(x / 96 + y / 75) +
    Math.cos(x / 53 - y / 97) +
    0.45 * Math.sin(y / 38 + x / 48) +
    0.13 * Math.cos(x / 21 + y / 19) +
    0.04 * Math.sin(x / 9 - y / 16);
  const level = (x: number, y: number) => Math.floor(10 * field(x, y));
  for (let x = 0; x < 800; x++)
    for (let y = 0; y < 250; y++) {
      const a = level(x, y);
      if (a !== level(x + 1, y) || a !== level(x, y + 1)) {
        c.fillStyle = a % 5 ? "#54dab164" : "#6cffc99c";
        c.fillRect(x, y, 1.1, 1.1);
      }
    }
  c.translate(557, 124);
  for (const r of [91, 61, 32, 13, 6]) {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = r === 6 ? "#85ffdd" : "#36f6c31a";
    c.fill();
    c.strokeStyle = r > 60 ? "#82ffdf80" : "#82ffdf";
    c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    c.fillStyle = "#92ffe0";
    c.fillRect(-0.6, 19, 1.2, 23);
    c.rotate(Math.PI / 2);
  }
}
