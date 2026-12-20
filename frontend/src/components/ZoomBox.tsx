import { Hand, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { useI18n } from "../i18n";

const MIN = 1, MAX = 8;

interface View { z: number; x: number; y: number }

/** Zoom só dentro do quadro do vídeo: o resto da página não muda.
 *  Roda do mouse ou pinça no trackpad = zoom no ponto do cursor; arrastar com a mão (ou o botão do meio) = mover;
 *  teclas + / − / 0 com o cursor sobre o vídeo. `dragPans`: arrastar com o botão esquerdo também move (janela de resultado). */
export default function ZoomBox({ children, className = "", style, innerRef, dragPans = false, onClick, modal = false, aspect }: {
  children?: ReactNode; className?: string; style?: CSSProperties; innerRef?: Ref<HTMLDivElement>;
  dragPans?: boolean; onClick?: () => void; modal?: boolean;
  /** Proporção do conteúdo (largura/altura). Com ela, o conteúdo fica centralizado e o zoom não mostra as faixas pretas. */
  aspect?: number;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<View>({ z: 1, x: 0, y: 0 });
  const [hand, setHand] = useState(false);
  const [panning, setPanning] = useState(false);
  const hover = useRef(false);
  const moved = useRef(false);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  /** Retângulo do conteúdo dentro da caixa (inteiro, centralizado, como object-fit: contain). */
  const rect = useCallback(() => {
    const b = box.current;
    const W = b?.clientWidth ?? 0, H = b?.clientHeight ?? 0, a = aspectRef.current;
    if (!a || !W || !H) return { W, H, ox: 0, oy: 0, iw: W, ih: H };
    const iw = Math.min(W, H * a), ih = iw / a;
    return { W, H, ox: (W - iw) / 2, oy: (H - ih) / 2, iw, ih };
  }, []);

  // Mantém o conteúdo cobrindo a caixa (sem bordas vazias ao mover); se ele é menor que a caixa, fica centralizado
  const clamp = useCallback((z: number, x: number, y: number): View => {
    if (z <= 1) return { z: 1, x: 0, y: 0 };
    const { W, H, ox, oy, iw, ih } = rect();
    const fit = (t: number, O: number, I: number, B: number) =>
      I * z >= B ? Math.min(-O, Math.max(B - O - I * z, t)) : (B - I * z) / 2 - O;
    return { z, x: fit(x, ox, iw, W), y: fit(y, oy, ih, H) };
  }, [rect]);

  /** Novo estado com zoom z2 mantendo fixo o ponto (px, py) da caixa. */
  const around = useCallback((cur: View, z2: number, px: number, py: number) => {
    const { ox, oy } = rect();
    const z = Math.min(MAX, Math.max(MIN, z2));
    const u = (px - ox - cur.x) / cur.z, w = (py - oy - cur.y) / cur.z;
    return clamp(z, px - ox - u * z, py - oy - w * z);
  }, [rect, clamp]);

  /** Zoom pelos botões/teclas: em torno do centro da caixa. */
  const zoomTo = useCallback((z2: number) => {
    setV((cur) => { const { W, H } = rect(); return around(cur, z2, W / 2, H / 2); });
  }, [rect, around]);

  // Roda do mouse / pinça (o React registra wheel como passivo, então é preciso addEventListener)
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = b.getBoundingClientRect();
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      setV((cur) => around(cur, cur.z * k, e.clientX - r.left, e.clientY - r.top));
    };
    b.addEventListener("wheel", onWheel, { passive: false });
    return () => b.removeEventListener("wheel", onWheel);
  }, [around]);

  // Teclas + / − / 0 quando o cursor está sobre o vídeo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!hover.current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!modal && document.body.dataset.viewer) return;
      const tg = e.target as HTMLElement;
      if (tg.tagName === "INPUT" && (tg as HTMLInputElement).type !== "range") return;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(v.z * 1.5); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomTo(v.z / 1.5); }
      else if (e.key === "0") { e.preventDefault(); setV({ z: 1, x: 0, y: 0 }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [v.z, zoomTo, modal]);

  // Se a caixa muda de tamanho (janela redimensionada), reajusta os limites
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: b.clientWidth, h: b.clientHeight });
      setV((cur) => clamp(cur.z, cur.x, cur.y));
    });
    ro.observe(b);
    return () => ro.disconnect();
  }, [clamp]);

  function pointerDown(e: React.PointerEvent) {
    moved.current = false;
    if ((e.target as HTMLElement).closest(".zoom-ctrl")) return;
    const pan = e.button === 1 || (e.button === 0 && (hand || (dragPans && v.z > 1)));
    if (!pan || v.z <= 1) return;
    // Impede que o quadro receba o clique (desenhar/mover área)
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, start = v;
    setPanning(true);
    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3) moved.current = true;
      setV(clamp(start.z, start.x + ev.clientX - sx, start.y + ev.clientY - sy));
    };
    const onUp = () => {
      setPanning(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const zoomed = v.z > 1.001;
  const panMode = zoomed && (hand || dragPans);
  return (
    <div ref={box} style={style}
      className={`zoom-box ${className} ${panMode ? "pan" : ""} ${panning ? "panning" : ""}`}
      onPointerDownCapture={pointerDown}
      onMouseDownCapture={(e) => { if (e.button === 1 || (hand && zoomed)) { e.preventDefault(); e.stopPropagation(); } }}
      onClickCapture={(e) => { if (moved.current) e.stopPropagation(); }}
      onClick={(e) => {
        if (moved.current) { moved.current = false; return; } // foi um arrasto, não um clique
        if (!(e.target as HTMLElement).closest(".zoom-ctrl")) onClick?.();
      }}
      onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}>
      <div ref={innerRef} className="zoom-inner" style={{
        transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})`,
        ...(aspect && size.w ? (() => { const r = rect(); return { left: r.ox, top: r.oy, width: r.iw, height: r.ih, right: "auto", bottom: "auto" }; })() : {}),
      }}>
        {children}
      </div>
      <div className="zoom-ctrl" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => zoomTo(v.z / 1.5)} disabled={!zoomed} title={t("zoom.out")} aria-label={t("zoom.out")}>
          <ZoomOut size={16} />
        </button>
        <span className="zoom-pct">{Math.round(v.z * 100)}%</span>
        <button type="button" onClick={() => zoomTo(v.z * 1.5)} disabled={v.z >= MAX} title={t("zoom.in")} aria-label={t("zoom.in")}>
          <ZoomIn size={16} />
        </button>
        <button type="button" onClick={() => setV({ z: 1, x: 0, y: 0 })} disabled={!zoomed} title={t("zoom.fit")} aria-label={t("zoom.fit")}>
          <Maximize size={16} />
        </button>
        {!dragPans && (
          <button type="button" className={hand ? "on" : ""} onClick={() => setHand(!hand)} disabled={!zoomed}
            title={t("zoom.hand")} aria-label={t("zoom.hand")} aria-pressed={hand}>
            <Hand size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
