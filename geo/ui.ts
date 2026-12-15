import { finite } from "./math.ts";
export const el = (id: string) => document.getElementById(id) as HTMLElement;
export const input = (id: string) => el(id) as HTMLInputElement;
export const fmt = (n: unknown, u = "", digits = 1) => (finite(n) ? n.toFixed(digits) + u : "—");
export function escapeText(value: string) {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}
export const metrics = (data: Record<string, string | number>) =>
  Object.entries(data)
    .map(([key, v]) => `<div class="metric">${key}<b>${escapeText(String(v))}</b></div>`)
    .join("");
let timer = 0;
export function notice(message: string) {
  el("notice").textContent = message;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    el("notice").textContent = "";
  }, 4000);
}
