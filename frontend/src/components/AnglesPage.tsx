import { Download, Film, Layers, Loader2, MousePointerClick, Ruler, Trash2, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ALL_ANGLES, api, type Angle, type AngleKind, type AngleMode, type AngleRender, type AnglePoint, type Detections } from "../api";
import { useI18n, type TKey } from "../i18n";
import type { Job, VideoInfo } from "../types";
import AngleChart from "./AngleChart";
import PlayerBar, { usePlayer } from "./PlayerBar";
import ZoomBox from "./ZoomBox";
import { confirmDialog } from "./ConfirmDialog";
import { useJobs } from "./JobsPanel";

/** Tipos de medida: papéis dos pontos (rótulo e letra no vídeo) e medidas possíveis (a primeira é a padrão). */
const KINDS: Record<AngleKind, { roles: { key: TKey; badge: string }[]; modes: AngleMode[]; label: TKey; hint: TKey }> = {
  three: {
    roles: [{ key: "ang.proximal", badge: "P" }, { key: "ang.vertex", badge: "V" }, { key: "ang.distal", badge: "D" }],
    modes: ["internal", "deviation"], label: "ang.kindThree", hint: "ang.kindThreeHint",
  },
  lines: {
    roles: [{ key: "ang.lineA", badge: "A" }, { key: "ang.lineB", badge: "B" }, { key: "ang.lineC", badge: "C" }, { key: "ang.lineD", badge: "D" }],
    modes: ["internal", "signed"], label: "ang.kindLines", hint: "ang.kindLinesHint",
  },
  segment: {
    roles: [{ key: "ang.segA", badge: "A" }, { key: "ang.segB", badge: "B" }],
    modes: ["horizontal", "vertical"], label: "ang.kindSegment", hint: "ang.kindSegmentHint",
  },
};
const KIND_ORDER: AngleKind[] = ["three", "lines", "segment"];
const MODE_KEYS: Record<AngleKind, Partial<Record<AngleMode, TKey>>> = {
  three: { internal: "ang.internal", deviation: "ang.deviation" },
  lines: { internal: "ang.linesInternal", signed: "ang.linesSigned" },
  segment: { horizontal: "ang.segHorizontal", vertical: "ang.segVertical" },
};
const signedMode = (m: AngleMode) => m !== "internal";
// cores sugeridas para os próximos ângulos, em ordem fixa (a pessoa pode trocar)
const COLORS = ["#06b6d4", "#f59e0b", "#a855f7", "#22c55e", "#ef4444", "#3b82f6"];

/** Ferramenta Ângulos: escolhe um processamento, marca três pontos e mede o ângulo 2D quadro a quadro. */
export default function AnglesPage({ jobId, onPickJob, onError }: {
  jobId?: string; onPickJob: (id: string) => void; onError: (m: string) => void;
}) {
  const { t } = useI18n();
  const { jobs } = useJobs();
  const done = jobs.filter((j) => j.status === "done" && j.result);
  const job = done.find((j) => j.id === jobId);

  useEffect(() => {  // sem processamento escolhido: abre o mais recente
    if (!jobId && done.length) onPickJob(done[0].id);
  }, [jobId, done.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page angles-page">
      <div className="row angles-top">
        <label className="field grow">
          <span>{t("ang.job")}</span>
          <select value={jobId ?? ""} onChange={(e) => onPickJob(e.target.value)} disabled={!done.length}>
            {!done.length && <option value="">{t("ang.noJobs")}</option>}
            {done.map((j) => (
              <option key={j.id} value={j.id}>
                {j.output_name} · {new Date(j.created_at).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="note-2d"><TriangleAlert size={16} aria-hidden /> <span>{t("ang.note2d")}</span></p>
      {job ? <AngleTool key={job.id} job={job} onError={onError} />
        : done.length ? <p className="muted">{t("videos.loading")}</p>
        : <p className="muted">{t("ang.noJobsHint")}</p>}
    </div>
  );
}

function AngleTool({ job, onError }: { job: Job; onError: (m: string) => void }) {
  const { t } = useI18n();
  const [det, setDet] = useState<Detections | null>(null);
  const [saved, setSaved] = useState<Angle[]>([]);
  const [current, setCurrent] = useState<Angle | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AngleKind>("three");
  const [points, setPoints] = useState<(AnglePoint | undefined)[]>([]);
  const [picking, setPicking] = useState<number | null>(null);
  const [mode, setMode] = useState<AngleMode>("internal");
  const [invert, setInvert] = useState(false);
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [frame, setFrame] = useState(0);
  const roles = KINDS[kind].roles;

  useEffect(() => {
    api.detections(job.id).then(setDet).catch((e) => onError((e as Error).message));
    api.listAngles(job.id).then((l) => { setSaved(l); setColor(nextColor(l)); }).catch(() => {});
  }, [job.id, onError]);

  const info: VideoInfo = useMemo(() => ({
    id: job.id, name: `${job.output_name}.mp4`, project: "", width: det?.width ?? 0, height: det?.height ?? 0,
    fps: job.result!.fps, frame_count: job.result!.frames, duration: job.result!.frames / (job.result!.fps || 1),
    created_at: job.created_at,
  }), [job, det?.width, det?.height]);
  const player = usePlayer(info, setFrame, setFrame, { src: api.playUrl(job.id), fallbackSrc: api.playUrl(job.id, true) });
  const seek = useCallback((f: number) => { player.seek(f); setFrame(f); }, [player]);

  const load = useCallback(async (slug: string) => {
    try {
      const a = await api.getAngle(job.id, slug);
      setCurrent(a); setName(a.name); setKind(a.kind ?? "three"); setMode(a.mode); setInvert(a.invert); setColor(a.color);
      setPoints(a.points);
      setPicking(null);
    } catch (e) { onError((e as Error).message); }
  }, [job.id, onError]);

  // começa no primeiro quadro com o maior número de marcadores visíveis
  const started = useRef(false);
  useEffect(() => {
    if (!det || !player.ready || started.current) return;
    started.current = true;
    const areas = Object.values(det.areas);
    let f = 0, most = 0;
    for (let i = 0; i < det.frames; i++) {
      const n = areas.reduce((k, a) => k + (a[i]?.length ?? 0), 0);
      if (n > most) { most = n; f = i; }
    }
    if (f) seek(f);
  }, [det, player.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const markersHere = det ? Object.values(det.areas).reduce((n, a) => n + (a[frame]?.length ?? 0), 0) : 0;

  // vídeo com o ângulo: acompanha a geração
  useEffect(() => {
    if (current?.render.status !== "running") return;
    const id = setTimeout(async () => {
      try {
        const a = await api.getAngle(job.id, current.slug);
        setCurrent((c) => (c && c.slug === a.slug ? { ...c, render: a.render } : c));
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 1000);
    return () => clearTimeout(id);
  }, [current, job.id]);

  function chooseKind(k: AngleKind) {
    if (k === kind) return;
    setKind(k); setMode(KINDS[k].modes[0]); setInvert(false);
    setPoints([]); setCurrent(null); setPicking(0);
  }

  function pick(x: number, y: number, tol: number) {
    if (picking === null || !det) return;
    // marcador detectado mais próximo neste quadro; longe de todos = ponto fixo
    let best: AnglePoint | null = null, bd = tol;
    for (const [area, frames] of Object.entries(det.areas)) {
      for (const [mx, my] of frames[frame] ?? []) {
        const d = Math.hypot(mx - x, my - y);
        if (d < bd) { bd = d; best = { kind: "marker", area, x: mx, y: my, frame }; }
      }
    }
    const p: AnglePoint = best ?? { kind: "fixed", x: Math.round(x), y: Math.round(y) };
    const next = roles.map((_, k) => (k === picking ? p : points[k]));
    setPoints(next);
    setCurrent(null);
    const after = roles.findIndex((_, k) => k > picking && !next[k]);
    const first = roles.findIndex((_, k) => !next[k]);
    setPicking(after >= 0 ? after : first >= 0 ? first : null);
  }

  async function calc() {
    const pts = roles.map((_, k) => points[k]);
    if (pts.some((p) => !p)) return;
    setBusy(true);
    try {
      const a = await api.saveAngle(job.id, { name: name.trim() || t("ang.defaultName"), kind, mode, invert, color, points: pts as AnglePoint[] });
      setCurrent(a);
      setName(a.name);
      setSaved((s) => [...s.filter((x) => x.slug !== a.slug), a]);
    } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  }

  function startNew() {
    setCurrent(null); setPoints([]); setName(""); setPicking(0); setColor(nextColor(saved));
  }

  async function remove(a: Angle) {
    if (!(await confirmDialog(t("ang.confirmDelete", { name: a.name }), { ok: t("common.delete"), cancel: t("common.cancel") }))) return;
    const r = await api.deleteAngle(job.id, a.slug);
    if (!r.ok && r.status !== 404) return onError((await r.json().catch(() => ({}))).error ?? r.statusText);
    const rest = saved.filter((x) => x.slug !== a.slug);
    setSaved(rest);
    if (current?.slug === a.slug) { setCurrent(null); setPoints([]); setName(""); setPicking(null); setColor(nextColor(rest)); }
  }

  async function render() {
    if (!current) return;
    try {
      const st = await api.renderAngle(job.id, current.slug);
      setCurrent({ ...current, render: st });
    } catch (e) { onError((e as Error).message); }
  }

  const ready = roles.every((_, k) => points[k]);
  const s = current?.summary;
  const fmt = (v?: number) => (v === undefined ? "–" : `${v.toFixed(1)}°`);
  const describe = (p?: AnglePoint) => !p ? t("ang.unset")
    : p.kind === "marker" ? t("ang.marker", { area: p.area, x: Math.round(p.x), y: Math.round(p.y) })
    : t("ang.fixed", { x: Math.round(p.x), y: Math.round(p.y) });

  return (
    <>
      <div className="angles-grid">
        <section className="angles-stage">
          {det && det.width > 0 ? (
            <ZoomBox className="editor-zoom" style={{
              aspectRatio: `${det.width} / ${det.height}`,
              width: `min(100%, calc((100vh - 330px) * ${det.width / det.height}))`,
            }}>
              <AngleCanvas det={det} video={player.ready ? player.el : null} frame={frame} kind={kind} mode={mode}
                points={points} angle={current} color={color} picking={picking} onPick={pick} />
            </ZoomBox>
          ) : <div className="angles-loading"><Loader2 className="spin" size={22} /></div>}
          <PlayerBar player={player} video={info} frame={frame} showLive={false}
            onSeek={(f) => setFrame(f)} />
        </section>

        <aside className="angles-side card">
          <div className="row between">
            <h3>{current ? current.name : t("ang.new")}</h3>
            {current && <button className="ghost small" onClick={startNew}>{t("ang.newBtn")}</button>}
          </div>
          <label className="field">
            <span>{t("ang.name")}</span>
            <input value={name} maxLength={80} placeholder={t("ang.namePh")} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="field">
            <span>{t("ang.kind")}</span>
            <div className="seg ang-kinds" role="radiogroup" aria-label={t("ang.kind")}>
              {KIND_ORDER.map((k) => (
                <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""}
                  onClick={() => chooseKind(k)}>{t(KINDS[k].label)}</button>
              ))}
            </div>
            <small className="muted ang-kind-hint">{t(KINDS[kind].hint)}</small>
          </div>
          <div className="ang-points">
            {roles.map((r, k) => (
              <div key={`${kind}-${k}`} className={`ang-point ${picking === k ? "picking" : ""}`}>
                <span className="ang-badge">{r.badge}</span>
                <div className="grow">
                  <strong>{t(r.key)}</strong>
                  <small className="muted">{describe(points[k])}</small>
                </div>
                <button className={picking === k ? "primary small" : "small"}
                  onClick={() => setPicking(picking === k ? null : k)}>
                  <MousePointerClick size={15} /> {picking === k ? t("ang.clickNow") : points[k] ? t("ang.change") : t("ang.choose")}
                </button>
              </div>
            ))}
          </div>
          {picking !== null && <p className="hint">{t("ang.pickHint", { role: t(roles[picking].key) })}</p>}
          {picking !== null && det && markersHere === 0 && <p className="hint danger">{t("ang.noMarkersHere")}</p>}
          <fieldset className="ang-mode">
            <legend>{t("ang.measure")}</legend>
            {KINDS[kind].modes.map((m) => (
              <label key={m}><input type="radio" checked={mode === m} onChange={() => setMode(m)} /> {t(MODE_KEYS[kind][m]!)}</label>
            ))}
            {signedMode(mode) && (
              <label className="sub"><input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} /> {t("ang.invert")}</label>
            )}
          </fieldset>
          <label className="row ang-color">
            <span>{t("ang.color")}</span>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <button className="primary big" disabled={!ready || busy} onClick={calc}>
            <Ruler size={17} /> {busy ? t("ang.calculating") : current ? t("ang.recalc") : t("ang.calc")}
          </button>
          {!!saved.length && (
            <div className="ang-saved">
              <span className="muted small">{t("ang.saved")}</span>
              {saved.map((a) => (
                <div key={a.slug} className={`ang-saved-item ${current?.slug === a.slug ? "on" : ""}`}>
                  <button className="link" onClick={() => load(a.slug)}>
                    <span className="chip" style={{ background: a.color }} /> {a.name}
                    <small className="muted">{t(KINDS[a.kind ?? "three"].label)}</small>
                  </button>
                  <button className="icon ghost" onClick={() => remove(a)} title={t("ang.delete")} aria-label={`${t("ang.delete")}: ${a.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {current && current.series && s && (
        <section className="card angles-result">
          <div className="stat-row">
            <Stat label={t("ang.min")} value={fmt(s.min)} sub={s.min_time !== undefined ? `${s.min_time.toFixed(2)} s` : ""}
              onClick={s.min_frame !== undefined ? () => seek(s.min_frame!) : undefined} />
            <Stat label={t("ang.max")} value={fmt(s.max)} sub={s.max_time !== undefined ? `${s.max_time.toFixed(2)} s` : ""}
              onClick={s.max_frame !== undefined ? () => seek(s.max_frame!) : undefined} />
            <Stat label={t("ang.range")} value={fmt(s.range)} />
            <Stat label={t("ang.mean")} value={s.mean === undefined ? "–" : `${s.mean.toFixed(1)}° ± ${(s.sd ?? 0).toFixed(1)}`} />
            <Stat label={t("ang.valid")} value={`${(s.coverage * 100).toFixed(1)}%`} sub={t("ang.validSub", { n: s.valid, total: s.frames })} />
          </div>
          {s.coverage < 0.9 && <p className="hint">⚠ {t("ang.gaps")}</p>}
          <AngleChart lines={[{ key: current.slug, name: current.name, color: current.color, series: current.series }]}
            fps={current.fps} frame={frame} onSeek={seek} />
          <div className="row ang-actions">
            <a className="button" href={api.angleDownloadUrl(job.id, current.slug, "csv")}><Download size={16} /> {t("ang.csv")}</a>
            <RenderButton job={job} slug={current.slug} state={current.render} onState={(r) => setCurrent({ ...current, render: r })}
              onStart={render} labels={{ make: t("ang.videoMake"), download: t("ang.videoDownload") }} />
          </div>
        </section>
      )}

      {saved.length >= 2 && (
        <AllAngles job={job} saved={saved} frame={frame} onSeek={seek} onError={onError} />
      )}
    </>
  );
}

function nextColor(list: Angle[]) {
  const used = new Set(list.map((a) => a.color.toLowerCase()));
  return COLORS.find((c) => !used.has(c)) ?? COLORS[list.length % COLORS.length];
}

/** Botão de gerar/baixar vídeo com acompanhamento do progresso (um ângulo ou todos juntos). */
function RenderButton({ job, slug, state, onState, onStart, labels }: {
  job: Job; slug: string; state: AngleRender; onState: (r: AngleRender) => void; onStart: () => void;
  labels: { make: string; download: string };
}) {
  const { t } = useI18n();
  useEffect(() => {
    if (state.status !== "running" || slug !== ALL_ANGLES) return;
    const id = setTimeout(async () => {
      try { onState((await api.allAngles(job.id)).render); } catch { /* tenta de novo */ }
    }, 1000);
    return () => clearTimeout(id);
  }, [state, slug, job.id, onState]);
  return (
    <>
      {state.status === "done" ? (
        <a className="button primary" href={api.angleDownloadUrl(job.id, slug, "video")}><Film size={16} /> {labels.download}</a>
      ) : state.status === "running" ? (
        <span className="job-pill running"><span className="bar mini"><span style={{ width: `${state.progress * 100}%` }} /></span>
          {t("ang.rendering", { pct: Math.round(state.progress * 100) })}</span>
      ) : (
        <button onClick={onStart}><Film size={16} /> {labels.make}</button>
      )}
      {state.status === "failed" && <span className="danger small">{state.error}</span>}
    </>
  );
}

/** Todos os ângulos salvos juntos: gráfico com uma linha por ângulo, CSV com uma coluna por ângulo
 *  e vídeo com todos desenhados. */
function AllAngles({ job, saved, frame, onSeek, onError }: {
  job: Job; saved: Angle[]; frame: number; onSeek: (f: number) => void; onError: (m: string) => void;
}) {
  const { t } = useI18n();
  const [list, setList] = useState<Angle[]>([]);
  const [render, setRender] = useState<AngleRender>({ status: "none", progress: 0, error: "", warning: "" });
  const sig = saved.map((a) => `${a.slug}:${a.created}:${a.color}`).join("|");
  useEffect(() => {
    let alive = true;
    api.listAngles(job.id, true).then((l) => alive && setList(l)).catch(() => {});
    api.allAngles(job.id).then((r) => alive && setRender(r.render)).catch(() => {});
    return () => { alive = false; };
  }, [job.id, sig]);
  async function start() {
    try { setRender(await api.renderAngle(job.id, ALL_ANGLES)); } catch (e) { onError((e as Error).message); }
  }
  const lines = list.filter((a) => a.series).map((a) => ({ key: a.slug, name: a.name, color: a.color, series: a.series! }));
  return (
    <section className="card angles-result angles-all">
      <h3 className="row"><Layers size={18} /> {t("ang.allTitle")}</h3>
      <p className="muted small">{t("ang.allHint")}</p>
      {lines.length >= 2 ? (
        <AngleChart lines={lines} fps={list[0]?.fps ?? job.result!.fps} frame={frame} onSeek={onSeek} />
      ) : <div className="angles-loading short"><Loader2 className="spin" size={20} /></div>}
      <div className="row ang-actions">
        <a className="button" href={api.angleDownloadUrl(job.id, ALL_ANGLES, "csv")}><Download size={16} /> {t("ang.allCsv")}</a>
        <RenderButton job={job} slug={ALL_ANGLES} state={render} onState={setRender} onStart={start}
          labels={{ make: t("ang.allVideoMake"), download: t("ang.allVideoDownload") }} />
      </div>
    </section>
  );
}

function Stat({ label, value, sub, onClick }: { label: string; value: string; sub?: string; onClick?: () => void }) {
  return (
    <button type="button" className="stat" onClick={onClick} disabled={!onClick}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </button>
  );
}

/** Quadro do vídeo processado + marcadores detectados (para clicar) + ângulo desenhado. */
function AngleCanvas({ det, video, frame, kind, mode, points, angle, color, picking, onPick }: {
  det: Detections; video: HTMLVideoElement | null; frame: number; kind: AngleKind; mode: AngleMode;
  points: (AnglePoint | undefined)[]; angle: Angle | null; color: string; picking: number | null;
  onPick: (x: number, y: number, tol: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cw = Math.min(1600, det.width), ch = Math.round((cw * det.height) / det.width);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  const paint = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const s = c.width / det.width;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, c.width, c.height);
    if (video && video.readyState >= 2) ctx.drawImage(video, 0, 0, c.width, c.height);
    const f = Math.min(det.frames - 1, Math.max(0, video && video.readyState >= 2
      ? Math.floor(video.currentTime * (det.fps || 30) + 1e-3) : frameRef.current));
    const lw = Math.max(2, c.width / 500);
    // marcadores detectados neste quadro (alvos para o clique)
    if (picking !== null || !angle) {
      ctx.lineWidth = lw;
      for (const frames of Object.values(det.areas)) {
        for (const [x, y] of frames[f] ?? []) {
          ctx.beginPath();
          ctx.arc(x * s, y * s, Math.max(7, c.width / 90), 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255,255,255,.9)";
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    // pontos: com resultado, as posições seguidas no quadro; sem resultado, os cliques
    const k0 = angle?.kind ?? kind;
    const roles = KINDS[k0].roles;
    const P = roles.map((_, k): [number, number] | null => {
      const tr = angle?.tracks?.[k];
      if (tr) return tr[f] ? [tr[f]![0] * s, tr[f]![1] * s] : null;
      const p = points[k];
      return p ? [p.x * s, p.y * s] : null;
    });
    const col = angle?.color ?? color;
    const seg = (a: [number, number] | null, b: [number, number] | null) => {
      if (!a || !b) return;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    };
    ctx.strokeStyle = col;
    ctx.lineWidth = lw * 1.6;
    let anchor: [number, number] | null = null;
    if (k0 === "three") { seg(P[1], P[0]); seg(P[1], P[2]); anchor = P[1]; }
    else if (k0 === "lines") {
      seg(P[0], P[1]); seg(P[2], P[3]);
      const ok = P.filter((q): q is [number, number] => !!q);
      if (ok.length === 4) anchor = [ok.reduce((a, q) => a + q[0], 0) / 4, ok.reduce((a, q) => a + q[1], 0) / 4];
    } else {
      seg(P[0], P[1]);
      if (P[0]) {  // referência tracejada a partir de A
        const m = angle?.mode ?? mode;
        const len = P[1] ? Math.max(30, Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1])) : 60;
        ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = lw;
        seg(P[0], m === "vertical" ? [P[0][0], P[0][1] - len] : [P[0][0] + len, P[0][1]]);
        ctx.restore();
      }
      anchor = P[0];
    }
    P.forEach((q, k) => {
      if (!q) return;
      const r = Math.max(9, c.width / 70);
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fill();
      ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = `bold ${Math.round(r * 1.1)}px system-ui`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(roles[k].badge, q[0], q[1] + 1);
    });
    const a = angle?.series?.[f];
    if (a !== undefined && a !== null && anchor) {
      const fs = Math.max(14, c.width / 40);
      const text = `${a.toFixed(1)}°`;
      ctx.font = `bold ${fs}px system-ui`;
      const tw = ctx.measureText(text).width;
      const x = Math.min(c.width - tw - 12, anchor[0] + fs * 0.8), y = Math.max(fs + 8, anchor[1] - fs * 0.8);
      ctx.fillStyle = "rgba(0,0,0,.72)";
      ctx.fillRect(x - 8, y - fs, tw + 16, fs * 1.35);
      ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(text, x, y);
    }
  }, [det, video, points, angle, color, picking, kind, mode]);

  useEffect(paint, [paint, frame]);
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
    const ev = ["seeked", "loadeddata", "pause"];
    ev.forEach((e) => video.addEventListener(e, paint));
    return () => {
      stop = true;
      if (rvfc) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
      ev.forEach((e) => video.removeEventListener(e, paint));
    };
  }, [video, paint]);

  function down(e: React.MouseEvent) {
    if (picking === null || e.button !== 0) return;
    const r = canvas.current!.getBoundingClientRect();
    const k = det.width / r.width;  // px do vídeo por px da tela (já com o zoom)
    onPick((e.clientX - r.left) * k, (e.clientY - r.top) * k, 22 * k);
  }

  return <canvas ref={canvas} width={cw} height={ch} className={`frame ${picking !== null ? "picking" : ""}`} onMouseDown={down} />;
}
