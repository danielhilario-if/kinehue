import { ChevronsLeft, ChevronsRight, Pause, Play, StepBack, StepForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { VideoInfo } from "../types";

export const RATES = [0.5, 1, 1.25, 1.5, 2];

export interface Player {
  el: HTMLVideoElement | null;
  ready: boolean;
  preparing: boolean;
  failed: boolean;
  playing: boolean;
  rate: number;
  live: boolean;
  toggle: () => void;
  step: (frames: number) => void;
  seek: (frame: number) => void;
  setRate: (r: number) => void;
  setLive: (v: boolean) => void;
}

const LIVE_KEY = "kinehue:liveDetect";

/** Reprodução do vídeo no editor.
 *  Toca o original; se o navegador não conseguir (ex.: HEVC no Firefox), usa uma cópia leve H.264
 *  gerada pelo servidor na primeira vez. onTick recebe o quadro atual durante a reprodução;
 *  onSettle, o quadro em que o vídeo parou (para atualizar a prévia da área). */
export interface PlayerOptions {
  /** Endereço do vídeo (padrão: o original) e da cópia leve usada se o navegador não tocar o primeiro. */
  src?: string;
  fallbackSrc?: string;
  /** Atalhos de teclado ativos (desligue quando outra janela de player estiver aberta). */
  keys?: boolean;
  /** Player de uma janela por cima da página: só ele responde ao teclado enquanto ela estiver aberta. */
  modal?: boolean;
}

export function usePlayer(video: VideoInfo, onTick: (f: number) => void, onSettle: (f: number) => void,
  opts: PlayerOptions = {}): Player {
  const src = opts.src ?? api.videoFileUrl(video.id);
  const fallbackSrc = opts.fallbackSrc ?? api.playbackUrl(video.id);
  const keys = opts.keys ?? true;
  const modal = opts.modal ?? false;
  const [el, setEl] = useState<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);
  const [live, setLiveState] = useState(() => localStorage.getItem(LIVE_KEY) !== "0");
  const cur = useRef(0);
  const last = video.frame_count - 1;
  const fps = video.fps || 30;
  const cb = useRef({ onTick, onSettle });
  cb.current = { onTick, onSettle };

  useEffect(() => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    // fora da tela, mas no documento (alguns navegadores só decodificam vídeos renderizados)
    v.style.cssText = "position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
    let usedFallback = false;
    const fallback = () => {
      if (usedFallback) { setFailed(true); setPreparing(false); return; }
      usedFallback = true;
      setReady(false);
      setPreparing(true);
      v.src = fallbackSrc;
    };
    const onLoaded = () => {
      if (!v.videoWidth) return fallback(); // só áudio: o navegador não decodifica este vídeo
      setReady(true);
      setPreparing(false);
    };
    v.addEventListener("loadeddata", onLoaded);
    v.addEventListener("error", fallback);
    v.addEventListener("play", () => setPlaying(true));
    v.addEventListener("pause", () => { setPlaying(false); cb.current.onSettle(cur.current); });
    v.addEventListener("ended", () => setPlaying(false));
    v.src = src;
    document.body.appendChild(v);
    setEl(v);
    return () => {
      v.pause();
      v.removeAttribute("src");
      v.load();
      v.remove();
    };
  }, [src, fallbackSrc]);

  // Quadro atual durante a reprodução
  useEffect(() => {
    if (!el || !playing) return;
    let stop = false, handle = 0, lastSent = 0;
    const rvfc = "requestVideoFrameCallback" in el;
    const loop = (_now?: number, meta?: VideoFrameCallbackMetadata) => {
      if (stop) return;
      const t = meta?.mediaTime ?? el.currentTime;
      cur.current = Math.min(last, Math.max(0, Math.floor(t * fps + 1e-3)));
      const now = performance.now();
      if (now - lastSent > 80) { lastSent = now; cb.current.onTick(cur.current); }
      handle = rvfc ? el.requestVideoFrameCallback(loop) : requestAnimationFrame(() => loop());
    };
    handle = rvfc ? el.requestVideoFrameCallback(loop) : requestAnimationFrame(() => loop());
    return () => {
      stop = true;
      if (rvfc) el.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
    };
  }, [el, playing, fps, last]);

  const seek = useCallback((f: number) => {
    f = Math.min(last, Math.max(0, Math.round(f)));
    cur.current = f;
    if (el && ready) el.currentTime = (f + 0.5) / fps; // meio do quadro: evita cair no anterior
  }, [el, ready, fps, last]);

  const step = useCallback((frames: number) => {
    if (el && !el.paused) el.pause();
    const f = Math.min(last, Math.max(0, cur.current + frames));
    seek(f);
    cb.current.onSettle(f);
  }, [el, seek, last]);

  const toggle = useCallback(() => {
    if (!el || !ready) return;
    if (el.paused) {
      if (cur.current >= last) seek(0);
      el.playbackRate = rate;
      void el.play();
    } else el.pause();
  }, [el, ready, rate, seek, last]);

  const setRate = (r: number) => {
    setRateState(r);
    if (el) el.playbackRate = r;
  };
  const setLive = (v: boolean) => {
    localStorage.setItem(LIVE_KEY, v ? "1" : "0");
    setLiveState(v);
  };

  // Atalhos: espaço = tocar/pausar, ←/→ = 1 quadro, Shift + ←/→ = 1 segundo
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement;
      const typing = tg.isContentEditable || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" ||
        (tg.tagName === "INPUT" && !["range", "checkbox", "radio", "button", "color"].includes((tg as HTMLInputElement).type));
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!modal && document.body.dataset.viewer) return; // há uma janela de vídeo aberta por cima
      if (e.code === "Space") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const n = e.shiftKey ? Math.max(1, Math.round(fps)) : 1;
        step(e.key === "ArrowRight" ? n : -n);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, step, fps, keys, modal]);

  return { el, ready, preparing, failed, playing, rate, live, toggle, step, seek, setRate, setLive };
}

export default function PlayerBar({ player, video, frame, onSeek, showLive = true }: {
  player: Player; video: VideoInfo; frame: number; onSeek: (f: number, done: boolean) => void; showLive?: boolean;
}) {
  const { t } = useI18n();
  const sec = Math.max(1, Math.round(video.fps || 30));
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
  };
  const seek = (f: number, done: boolean) => {
    player.seek(f);
    onSeek(f, done);
  };
  return (
    <div className="player">
      <input type="range" className="timeline" min={0} max={Math.max(0, video.frame_count - 1)} value={frame}
        aria-label={t("player.timeline")}
        onChange={(e) => seek(Number(e.target.value), false)}
        onMouseUp={() => onSeek(frame, true)} onTouchEnd={() => onSeek(frame, true)}
        onKeyUp={() => onSeek(frame, true)} />
      <div className="player-row">
        <div className="player-buttons">
          <button className="ghost icon-btn" onClick={() => player.step(-sec)} title={t("player.back1s")}><ChevronsLeft size={18} /></button>
          <button className="ghost icon-btn" onClick={() => player.step(-1)} title={t("player.prevFrame")}><StepBack size={18} /></button>
          <button className="primary icon-btn play" onClick={player.toggle} disabled={!player.ready}
            title={player.playing ? t("player.pause") : t("player.play")}>
            {player.playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button className="ghost icon-btn" onClick={() => player.step(1)} title={t("player.nextFrame")}><StepForward size={18} /></button>
          <button className="ghost icon-btn" onClick={() => player.step(sec)} title={t("player.fwd1s")}><ChevronsRight size={18} /></button>
        </div>
        <span className="player-time">
          {fmt(frame / (video.fps || 1))} / {fmt(video.duration)}
          <span className="muted"> · {t("player.frame", { i: frame, n: video.frame_count - 1 })}</span>
        </span>
        <span className="spacer" />
        {player.preparing && <span className="muted small">{t("player.preparing")}</span>}
        {player.failed && <span className="muted small">{t("player.unavailable")}</span>}
        {showLive && (
          <label className="live-toggle" title={t("player.liveTitle")}>
            <input type="checkbox" checked={player.live} onChange={(e) => player.setLive(e.target.checked)} /> {t("player.live")}
          </label>
        )}
        <div className="seg rates" role="group" aria-label={t("player.speed")}>
          {RATES.map((r) => (
            <button key={r} className={player.rate === r ? "on" : ""} onClick={() => player.setRate(r)}>{r}x</button>
          ))}
        </div>
      </div>
    </div>
  );
}
