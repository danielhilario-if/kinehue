import { useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";

export interface ChartLine { key: string; name: string; color: string; series: (number | null)[] }

/** Ângulo × tempo: uma ou mais séries (linhas de 2 px), grade discreta, cursor no quadro atual,
 *  mira com os valores ao passar o mouse e clique para ir ao quadro. Com mais de uma série, legenda acima. */
export default function AngleChart({ lines, fps, frame, onSeek }: {
  lines: ChartLine[]; fps: number; frame: number; onSeek: (f: number) => void;
}) {
  const { t } = useI18n();
  const W = 1000, H = 260, L = 52, R = 14, T = 14, B = 34;
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.max(1, ...lines.map((l) => l.series.length));
  const dur = n / (fps || 30);

  const { lo, hi, ticks, paths } = useMemo(() => {
    const vals = lines.flatMap((l) => l.series.filter((v): v is number => v !== null));
    let lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 1;
    if (hi - lo < 4) { const m = (hi + lo) / 2; lo = m - 2; hi = m + 2; }
    const step = [1, 2, 5, 10, 15, 20, 30, 45, 60, 90].find((s) => (hi - lo) / s <= 6) ?? 90;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
    // linha interrompida nos quadros sem ângulo
    const paths = lines.map((l) => {
      let path = "", pen = false;
      l.series.forEach((v, i) => {
        if (v === null) { pen = false; return; }
        const x = L + (i / Math.max(1, n - 1)) * (W - L - R), y = T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
        path += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
        pen = true;
      });
      return path;
    });
    return { lo, hi, ticks, paths };
  }, [lines, n]);

  const X = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const tStep = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => dur / s <= 10) ?? 300;
  const tTicks: number[] = [];
  for (let s = 0; s <= dur + 1e-9; s += tStep) tTicks.push(s);

  function frameAt(e: React.MouseEvent) {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    return Math.round(Math.min(1, Math.max(0, (x - L) / (W - L - R))) * (n - 1));
  }
  const cur = Math.min(frame, n - 1);
  const val = (l: ChartLine, i: number) => l.series[i] ?? null;
  const many = lines.length > 1;

  return (
    <div className="angle-chart">
      {many && (
        <div className="chart-legend">
          {lines.map((l) => <span key={l.key}><span className="line-chip" style={{ background: l.color }} /> {l.name}</span>)}
        </div>
      )}
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("ang.chartLabel")}
        onMouseMove={(e) => setHover(frameAt(e))} onMouseLeave={() => setHover(null)}
        onClick={(e) => onSeek(frameAt(e))}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" />
            <text x={L - 8} y={Y(v) + 4} className="tick" textAnchor="end">{v}°</text>
          </g>
        ))}
        {tTicks.map((s) => (
          <text key={s} x={X(s * (fps || 30))} y={H - 12} className="tick" textAnchor="middle">
            {Number(s.toFixed(1))} s
          </text>
        ))}
        {lines.map((l, k) => (
          <path key={l.key} d={paths[k]} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* quadro atual do vídeo */}
        <line x1={X(cur)} x2={X(cur)} y1={T} y2={H - B} className="cursor" />
        {lines.map((l) => val(l, cur) !== null && <circle key={l.key} cx={X(cur)} cy={Y(val(l, cur)!)} r={5} fill={l.color} className="dot" />)}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} className="hover" />
            {lines.map((l) => val(l, hover) !== null && <circle key={l.key} cx={X(hover)} cy={Y(val(l, hover)!)} r={4.5} fill={l.color} className="dot" />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className={`chart-tip ${many ? "many" : ""}`} style={{ left: `${(X(hover) / W) * 100}%` }}>
          {many ? lines.map((l) => {
            const v = val(l, hover);
            return (
              <span key={l.key} className="tip-row">
                <span className="line-chip" style={{ background: l.color }} /> {l.name}
                <strong>{v === null ? t("ang.noAngle") : `${v.toFixed(1)}°`}</strong>
              </span>
            );
          }) : (
            <strong>{val(lines[0], hover) === null ? t("ang.noAngle") : `${val(lines[0], hover)!.toFixed(1)}°`}</strong>
          )}
          <span>{(hover / (fps || 30)).toFixed(2)} s · {t("ang.frame", { n: hover })}</span>
        </div>
      )}
    </div>
  );
}
