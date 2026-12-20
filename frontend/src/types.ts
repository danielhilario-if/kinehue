export type Roi = [number, number, number, number];

export interface Area {
  name: string;
  roi: Roi;
  h_min: number;
  h_max: number;
  s_min: number;
  s_max: number;
  v_min: number;
  v_max: number;
  radius: number;
  color: string;
  min_area: number;
  style: "fill" | "ring";
  thickness: number;
  /** Um marcador por área: com várias manchas, fica com a mais próxima do quadro anterior */
  single?: boolean;
}

export interface VideoInfo {
  id: string;
  name: string;
  project: string;
  width: number;
  height: number;
  fps: number;
  frame_count: number;
  duration: number;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  name: string;
  institution: string;
  date_joined: string;
  avatar: { kind: "initials" | "emoji" | "image"; emoji: string; color: string; url: string | null };
}

export interface Job {
  id: string;
  video: string;
  video_name: string;
  output_name: string;
  params: { areas: Area[] };
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  progress: number;
  result: null | {
    frames: number;
    fps: number;
    detected: Record<string, number>;
    detection_rate: Record<string, number>;
    encoder: string;
    warning?: string;
  };
  error: string;
  created_at: string;
  finished_at: string | null;
}

export const COLOR_NAMES: Record<string, string> = {
  Vermelho: "#ff0000", Verde: "#00ff00", Azul: "#0000ff", Amarelo: "#ffff00", Laranja: "#ff8c00",
  Magenta: "#ff00ff", Ciano: "#00ffff", Branco: "#ffffff", Preto: "#000000",
};

const PALETTE = ["#ff0000", "#ffff00", "#00ff00", "#ff00ff", "#00ffff", "#ff8c00"];

export function newArea(roi: Roi, existing: Area[], base?: Area, label: (n: number) => string = (n) => `Área ${n}`): Area {
  let n = existing.length + 1;
  while (existing.some((a) => a.name === label(n))) n++;
  const defaults: Omit<Area, "name" | "roi" | "color"> = {
    h_min: 90, h_max: 130, s_min: 50, s_max: 255, v_min: 50, v_max: 255,
    radius: 13, min_area: 5, style: "fill", thickness: 3, single: false,
  };
  const src = base ? { ...base } : { ...defaults, color: PALETTE[0] };
  return { ...defaults, ...src, name: label(n), roi, color: base ? base.color : PALETTE[(n - 1) % PALETTE.length] };
}

/** Aceita o JSON do app e o do marcadores.py (nome, raio, cor por nome). */
export function areaFromJson(input: object): Area {
  const d = input as Record<string, unknown>;
  const cor = d.cor as string | undefined;
  const a = newArea((d.roi as Roi) ?? [0, 0, 10, 10], []);
  return {
    ...a,
    ...(d as Partial<Area>),
    name: (d.name as string) ?? (d.nome as string) ?? a.name,
    radius: Number(d.radius ?? d.raio ?? a.radius),
    color: (d.color as string) ?? (cor ? COLOR_NAMES[cor] ?? cor : a.color),
  };
}
