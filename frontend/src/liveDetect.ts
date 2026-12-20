import type { Area } from "./types";

/**
 * Detecção aproximada no navegador, só para conferir durante a reprodução.
 * Mesma ideia do núcleo Python (HSV do OpenCV: H 0-180, S e V 0-255; faixa de H que "dá a volta";
 * área mínima; centroide de cada mancha), mas numa cópia reduzida da área e sem o filtro de mediana.
 * O vídeo final continua sendo gerado pelo núcleo Python.
 */
const MAX_SIDE = 240; // lado máximo da área reduzida (desempenho)
const work = document.createElement("canvas");
const wctx = work.getContext("2d", { willReadFrequently: true })!;

export interface Point { x: number; y: number; n: number }

function inRange(h: number, s: number, v: number, a: Area) {
  const hOk = a.h_min <= a.h_max ? h >= a.h_min && h <= a.h_max : h >= a.h_min || h <= a.h_max;
  return hOk && s >= a.s_min && s <= a.s_max && v >= a.v_min && v <= a.v_max;
}

/** Centros (em pixels do vídeo original) dos marcadores encontrados na área. */
export function detectInArea(src: CanvasImageSource, srcW: number, origW: number, area: Area): Point[] {
  const k = srcW / origW; // fonte pode ser uma cópia reduzida (ex.: 720p)
  const [x, y, w, h] = area.roi;
  const sw = w * k, sh = h * k;
  if (sw < 2 || sh < 2) return [];
  const d = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const W = Math.max(1, Math.round(sw * d)), H = Math.max(1, Math.round(sh * d));
  work.width = W;
  work.height = H;
  wctx.drawImage(src, x * k, y * k, sw, sh, 0, 0, W, H);
  const px = wctx.getImageData(0, 0, W, H).data;
  const mask = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const r = px[p], g = px[p + 1], b = px[p + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
    const s = max === 0 ? 0 : (255 * c) / max;
    let hue = 0;
    if (c > 0) {
      if (max === r) hue = (60 * (g - b)) / c;
      else if (max === g) hue = 120 + (60 * (b - r)) / c;
      else hue = 240 + (60 * (r - g)) / c;
      if (hue < 0) hue += 360;
    }
    if (inRange(hue / 2, s, max, area)) mask[i] = 1;
  }
  // manchas conectadas (vizinhança de 4)
  const scale = 1 / (d * k); // pixel reduzido -> pixel original
  const minPix = Math.max(1, area.min_area / (scale * scale));
  const stack = new Int32Array(W * H);
  const found: Point[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let top = 0, n = 0, sx = 0, sy = 0;
    stack[top++] = start;
    mask[start] = 2;
    while (top > 0) {
      const i = stack[--top];
      const cx = i % W, cy = (i / W) | 0;
      n++; sx += cx; sy += cy;
      if (cx > 0 && mask[i - 1] === 1) { mask[i - 1] = 2; stack[top++] = i - 1; }
      if (cx < W - 1 && mask[i + 1] === 1) { mask[i + 1] = 2; stack[top++] = i + 1; }
      if (cy > 0 && mask[i - W] === 1) { mask[i - W] = 2; stack[top++] = i - W; }
      if (cy < H - 1 && mask[i + W] === 1) { mask[i + W] = 2; stack[top++] = i + W; }
    }
    if (n >= minPix) found.push({ x: x + (sx / n + 0.5) * scale, y: y + (sy / n + 0.5) * scale, n });
  }
  return found;
}
