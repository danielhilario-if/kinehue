import { ChevronDown, Crosshair, WandSparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import type { Area } from "../types";
import { useI18n } from "../i18n";

interface Props {
  videoId: string;
  frame: number;
  area: Area;
  names: string[];
  onChange: (a: Area) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  /** Calibração: clique no marcador (picking), andamento e resultado */
  calib: CalibState;
  onCalibrate: () => void;
}

export type CalibState =
  | { kind: "idle" }
  | { kind: "picking" }
  | { kind: "running" }
  | { kind: "done"; one: number; frames: number; none: number; multi: number }
  | { kind: "error"; msg: string };

const SWATCHES = ["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#ff00ff", "#ff8c00", "#ffffff", "#000000"];

function Slider({ label, value, max, min = 0, onChange }: {
  label: string; value: number; max: number; min?: number; onChange: (v: number) => void;
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <input type="number" min={min} max={max} value={value}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
    </label>
  );
}

/** Barra com o gradiente de matiz do OpenCV (0-180) e a faixa escolhida. */
function HueBar({ hMin, hMax }: { hMin: number; hMax: number }) {
  const stops = Array.from({ length: 13 }, (_, i) => `hsl(${i * 30} 100% 50%) ${(i / 12) * 100}%`).join(",");
  const left = (hMin / 180) * 100, right = (hMax / 180) * 100;
  const sel = hMin <= hMax
    ? [{ l: left, w: right - left }]
    : [{ l: left, w: 100 - left }, { l: 0, w: right }];
  return (
    <div className="huebar" style={{ background: `linear-gradient(90deg, ${stops})` }}>
      {sel.map((s, i) => <div key={i} className="huesel" style={{ left: `${s.l}%`, width: `${s.w}%` }} />)}
    </div>
  );
}

/** Grupo recolhível com seta no fim do título; lembra se estava aberto. */
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const key = `kinehue:section:${id}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== "0");
  const toggle = () => { localStorage.setItem(key, open ? "0" : "1"); setOpen(!open); };
  return (
    <section className={`fold ${open ? "open" : ""}`}>
      <button type="button" className="fold-head" onClick={toggle} aria-expanded={open}>
        <span>{title}</span>
        <ChevronDown size={18} className="fold-chev" aria-hidden />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </section>
  );
}

export default function AreaPanel({ videoId, frame, area, names, onChange, onDelete, onDuplicate, calib, onCalibrate }: Props) {
  const [preview, setPreview] = useState<{ count: number; image: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState(area.name);
  const { t } = useI18n();
  useEffect(() => setName(area.name), [area.name]);

  // Prévia com atraso curto para não disparar a cada pixel do controle
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      api.preview(videoId, frame, area)
        .then((p) => alive && setPreview(p))
        .catch(() => alive && setPreview(null))
        .finally(() => alive && setLoading(false));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [videoId, frame, area]);

  const set = <K extends keyof Area>(k: K, v: Area[K]) => onChange({ ...area, [k]: v });
  const nameTaken = name !== area.name && names.includes(name);

  return (
    <div className="panel">
      <div className="panel-head">
        <input
          className={`name ${nameTaken ? "invalid" : ""}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => (name.trim() && !nameTaken ? set("name", name.trim()) : setName(area.name))}
          title={nameTaken ? t("area.nameTaken") : t("area.nameTitle")}
        />
        <button className="ghost" onClick={onDuplicate} title={t("area.duplicateTitle")}>{t("area.duplicate")}</button>
        <button className="ghost danger" onClick={onDelete}>{t("area.delete")}</button>
      </div>

      <div className="preview">
        {preview ? <img src={preview.image} alt={t("area.preview")} /> : <div className="ph">{t("area.preview")}</div>}
        <div className={`count ${preview && preview.count > 0 ? "ok" : "warn"}`}>
          {loading ? "…" : preview ? t("area.markers", { n: preview.count }) : "—"}
        </div>
        <div className="legend"><span>{t("area.result")}</span><span>{t("area.mask")}</span></div>
      </div>

      <Section id="hsv" title={t("area.hsvTitle")}>
      <div className="calib">
        <button className={calib.kind === "picking" ? "primary" : ""} onClick={onCalibrate} disabled={calib.kind === "running"}
          title={t("calib.title")}>
          {calib.kind === "picking" ? <Crosshair size={16} /> : <WandSparkles size={16} />}
          {calib.kind === "picking" ? t("calib.picking") : calib.kind === "running" ? t("calib.running") : t("calib.button")}
        </button>
        {calib.kind === "done" && (
          <p className={`calib-msg ${calib.one / calib.frames >= 0.9 ? "ok" : "warn"}`}>
            {t("calib.result", { pct: Math.round((100 * calib.one) / calib.frames), n: calib.frames })}
            {calib.multi > 0 && " " + t("calib.multi", { n: calib.multi })}
            {calib.none > 0 && " " + t("calib.none", { n: calib.none })}
          </p>
        )}
        {calib.kind === "error" && <p className="calib-msg warn">{calib.msg}</p>}
      </div>
      <HueBar hMin={area.h_min} hMax={area.h_max} />
      <Slider label={t("area.hMin")} value={area.h_min} max={180} onChange={(v) => set("h_min", v)} />
      <Slider label={t("area.hMax")} value={area.h_max} max={180} onChange={(v) => set("h_max", v)} />
      <Slider label={t("area.sMin")} value={area.s_min} max={255} onChange={(v) => set("s_min", v)} />
      <Slider label={t("area.sMax")} value={area.s_max} max={255} onChange={(v) => set("s_max", v)} />
      <Slider label={t("area.vMin")} value={area.v_min} max={255} onChange={(v) => set("v_min", v)} />
      <Slider label={t("area.vMax")} value={area.v_max} max={255} onChange={(v) => set("v_max", v)} />
      <p className="hint">{t("area.wrapHint")}</p>
      <Slider label={t("area.minArea")} value={area.min_area} max={500} onChange={(v) => set("min_area", v)} />
      <label className="check" title={t("area.singleTitle")}>
        <input type="checkbox" checked={!!area.single} onChange={(e) => set("single", e.target.checked)} /> {t("area.single")}
      </label>
      </Section>

      <Section id="out" title={t("area.outTitle")}>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button key={c} className={`sw ${area.color.toLowerCase() === c ? "on" : ""}`}
            style={{ background: c }} onClick={() => set("color", c)} title={c} />
        ))}
        <input type="color" value={area.color} onChange={(e) => set("color", e.target.value)} title={t("area.otherColor")} />
      </div>
      <Slider label={t("area.radius")} value={area.radius} min={1} max={120} onChange={(v) => set("radius", v)} />
      <div className="row">
        <label><input type="radio" checked={area.style === "fill"} onChange={() => set("style", "fill")} /> {t("area.fill")}</label>
        <label><input type="radio" checked={area.style === "ring"} onChange={() => set("style", "ring")} /> {t("area.ring")}</label>
      </div>
      {area.style === "ring" && (
        <Slider label={t("area.thickness")} value={area.thickness} min={1} max={30} onChange={(v) => set("thickness", v)} />
      )}
      </Section>
      <p className="hint">{t("area.roi", { x: area.roi[0], y: area.roi[1], w: area.roi[2], h: area.roi[3] })}</p>
    </div>
  );
}
