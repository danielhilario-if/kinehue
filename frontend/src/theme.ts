export type Mode = "dark" | "light";

export const ACCENTS: { name: string; value: string }[] = [
  { name: "Vermelho", value: "#e5484d" },
  { name: "Azul", value: "#3b82f6" },
  { name: "Verde", value: "#22a06b" },
  { name: "Roxo", value: "#8b5cf6" },
  { name: "Laranja", value: "#f97316" },
  { name: "Rosa", value: "#ec4899" },
];

export interface Theme {
  mode: Mode;
  accent: string;
}

const KEY = "kinehue:theme";

export function loadTheme(): Theme {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "");
    if (t && (t.mode === "dark" || t.mode === "light") && typeof t.accent === "string") return t;
  } catch {
    /* sem tema salvo */
  }
  const prefersLight = window.matchMedia?.("(prefers-color-scheme: light)").matches;
  return { mode: prefersLight ? "light" : "dark", accent: ACCENTS[0].value };
}

export function applyTheme(t: Theme) {
  const root = document.documentElement;
  root.dataset.theme = t.mode;
  root.style.setProperty("--accent", t.accent);
  root.style.setProperty("--accent-soft", `${t.accent}33`);
  localStorage.setItem(KEY, JSON.stringify(t));
}
