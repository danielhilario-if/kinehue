import { useCallback, useEffect, useRef, useState } from "react";
import { detectInArea } from "../liveDetect";
import type { Area, Roi } from "../types";

interface Props {
  src: string;
  width: number;   // resolução original do vídeo
  height: number;
  areas: Area[];
  selected: number | null;
  drawing: boolean;
  onSelect: (i: number | null) => void;
  onDrawn: (roi: Roi) => void;
  onMove: (i: number, roi: Roi) => void;
  /** Vídeo pronto para tocar: quando presente, o quadro vem dele (reprodução, avanço quadro a quadro). */
  video?: HTMLVideoElement | null;
  /** Desenha a detecção aproximada sobre o vídeo */
  live?: boolean;
  /** Modo "clique no marcador" (calibração): o clique devolve o ponto em pixels do vídeo */
  picking?: boolean;
  onPick?: (x: number, y: number) => void;
}

type Drag =
  | { kind: "new"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "move"; index: number; dx: number; dy: number; roi: Roi }
  | null;

/** Mostra o quadro e as áreas. Desenha novas áreas e permite arrastar as existentes.
 *  Coordenadas sempre convertidas para a resolução original do vídeo. */
export default function FrameCanvas({ src, width, height, areas, selected, drawing, onSelect, onDrawn, onMove, video, live, picking, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [drag, setDrag] = useState<Drag>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  const paint = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    const useVideo = !!video && video.readyState >= 2;
    if (useVideo) ctx.drawImage(video!, 0, 0, c.width, c.height);
    else if (img) ctx.drawImage(img, 0, 0, c.width, c.height);
    const s = c.width / width;
    const lw = Math.max(2, c.width / 500);
    areas.forEach((a, i) => {
      let [x, y, w, h] = a.roi;
      if (drag?.kind === "move" && drag.index === i) [x, y, w, h] = drag.roi;
      ctx.lineWidth = i === selected ? lw * 2 : lw;
      ctx.strokeStyle = a.color;
      ctx.setLineDash(i === selected ? [] : [8, 6]);
      ctx.strokeRect(x * s, y * s, w * s, h * s);
      ctx.setLineDash([]);
      ctx.font = `${Math.max(12, c.width / 60)}px system-ui`;
      const label = a.name;
      const tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = "rgba(0,0,0,.65)";
      ctx.fillRect(x * s, y * s - 24 - lw, tw, 22);
      ctx.fillStyle = a.color;
      ctx.fillText(label, x * s + 5, y * s - 8 - lw);
      if (useVideo && live) {
        let found = detectInArea(video!, video!.videoWidth, width, a);
        if (a.single && found.length > 1) found = [found.reduce((m, p) => (p.n > m.n ? p : m))];
        for (const p of found) {
          ctx.beginPath();
          ctx.arc(p.x * s, p.y * s, Math.max(2, a.radius * s), 0, Math.PI * 2);
          if (a.style === "ring") {
            ctx.lineWidth = Math.max(1, a.thickness * s);
            ctx.strokeStyle = a.color;
            ctx.stroke();
          } else {
            ctx.fillStyle = a.color;
            ctx.fill();
          }
        }
      }
    });
    if (drag?.kind === "new") {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = lw;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0);
      ctx.setLineDash([]);
    }
  }, [img, areas, selected, drag, width, video, live]);

  useEffect(paint, [paint]);

  // Com vídeo: redesenha a cada quadro novo e depois de cada busca
  useEffect(() => {
    if (!video) return;
    let stop = false, handle = 0;
    const rvfc = "requestVideoFrameCallback" in video;
    const loop = () => {
      if (stop) return;
      paint();
      handle = rvfc ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    };
    handle = rvfc ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    const events = ["seeked", "loadeddata", "pause"];
    events.forEach((e) => video.addEventListener(e, paint));
    return () => {
      stop = true;
      if (rvfc) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
      events.forEach((e) => video.removeEventListener(e, paint));
    };
  }, [video, paint]);

  function pos(e: React.MouseEvent) {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }
  const scale = () => canvas.current!.width / width;

  function hit(x: number, y: number) {
    const s = scale();
    for (let i = areas.length - 1; i >= 0; i--) {
      const [ax, ay, aw, ah] = areas[i].roi;
      if (x >= ax * s && x <= (ax + aw) * s && y >= ay * s && y <= (ay + ah) * s) return i;
    }
    return null;
  }

  function down(e: React.MouseEvent) {
    const p = pos(e);
    if (picking) {
      const s = scale();
      onPick?.(Math.round(p.x / s), Math.round(p.y / s));
      return;
    }
    if (drawing) {
      setDrag({ kind: "new", x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    const i = hit(p.x, p.y);
    onSelect(i);
    if (i !== null) {
      const s = scale();
      setDrag({ kind: "move", index: i, dx: p.x / s - areas[i].roi[0], dy: p.y / s - areas[i].roi[1], roi: areas[i].roi });
    }
  }

  function move(e: React.MouseEvent) {
    if (!drag) return;
    const p = pos(e);
    if (drag.kind === "new") setDrag({ ...drag, x1: p.x, y1: p.y });
    else {
      const s = scale();
      const [, , w, h] = drag.roi;
      const x = Math.round(Math.min(Math.max(0, p.x / s - drag.dx), width - w));
      const y = Math.round(Math.min(Math.max(0, p.y / s - drag.dy), height - h));
      setDrag({ ...drag, roi: [x, y, w, h] });
    }
  }

  function up() {
    if (!drag) return;
    const s = scale();
    if (drag.kind === "new") {
      const x = Math.min(drag.x0, drag.x1) / s, y = Math.min(drag.y0, drag.y1) / s;
      const w = Math.abs(drag.x1 - drag.x0) / s, h = Math.abs(drag.y1 - drag.y0) / s;
      if (w >= 4 && h >= 4) {
        const rx = Math.max(0, Math.round(x)), ry = Math.max(0, Math.round(y));
        onDrawn([rx, ry, Math.min(Math.round(w), width - rx), Math.min(Math.round(h), height - ry)]);
      }
    } else {
      const r = drag.roi, o = areas[drag.index].roi;
      if (r[0] !== o[0] || r[1] !== o[1]) onMove(drag.index, r);
    }
    setDrag(null);
  }

  // Canvas interno em até 1600 px de largura; o CSS ajusta à tela
  const cw = Math.min(1600, width);
  const ch = Math.round((cw * height) / width);
  return (
    <canvas
      ref={canvas}
      width={cw}
      height={ch}
      className={`frame ${drawing ? "drawing" : ""} ${picking ? "picking" : ""}`}
      onMouseDown={down}
      onMouseMove={move}
      onMouseUp={up}
      onMouseLeave={up}
    />
  );
}
