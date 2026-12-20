import { alertDialog, confirmDialog } from "./ConfirmDialog";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "../api";
import { useI18n, type T, type TKey } from "../i18n";
import type { Area, Job } from "../types";
import { ViewResultButton } from "./ResultViewer";

interface Props {
  /** Lista controlada. Sem ela, o painel busca e atualiza sozinho. */
  jobs?: Job[];
  onChanged?: () => void;
  videoId?: string;
  onLoadParams?: (areas: Area[]) => void;
  onOpenVideo?: (videoId: string) => void;
}

export const statusLabel = (t: T, s: Job["status"]) => t(`jobs.${s}` as TKey);
export const isActive = (j: Job) => j.status === "queued" || j.status === "running";

/** Lista de processamentos com atualização automática (1 s enquanto houver algum ativo). */
export function useJobs(videoId?: string) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const js = await api.listJobs(videoId);
        if (!alive) return;
        setJobs(js);
        timer = setTimeout(load, js.some(isActive) ? 1000 : 5000);
      } catch {
        timer = setTimeout(load, 5000);
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [videoId, tick]);
  return { jobs, refresh };
}

type SavePicker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) =>
  Promise<{ name: string; createWritable: () => Promise<WritableStream> }>;

/** Salva o vídeo processado com o nome que o usuário escolher.
 * Chrome/Edge: janela "Salvar como" do sistema (escolhe pasta e nome).
 * Safari/Firefox: janela do app com o nome do arquivo; o arquivo vai para Downloads. */
export function SaveVideoButton({ job }: { job: Job }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`${job.output_name}.mp4`);
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

  async function saveWithPicker() {
    let handle;
    try {
      handle = await picker!({ suggestedName: `${job.output_name}.mp4`, types: [{ description: "MP4", accept: { "video/mp4": [".mp4"] } }] });
    } catch {
      return; // usuário cancelou
    }
    setMsg(null);
    setPct(0);
    try {
      const r = await fetch(api.downloadUrl(job.id, "video"));
      if (!r.ok || !r.body) throw new Error(`${r.status}`);
      const total = Number(r.headers.get("Content-Length")) || 0;
      let done = 0;
      const counter = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, ctl) {
          done += chunk.byteLength;
          if (total) setPct(Math.round((done / total) * 100));
          ctl.enqueue(chunk);
        },
      });
      await r.body.pipeThrough(counter).pipeTo(await handle.createWritable());
      setMsg(t("jobs.saved", { name: handle.name }));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setPct(null);
    }
  }

  function saveWithLink() {
    const clean = name.trim().replace(/\.mp4$/i, "") || job.output_name;
    const a = document.createElement("a");
    a.href = api.downloadUrl(job.id, "video", clean);
    a.download = `${clean}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setOpen(false);
    setMsg(t("jobs.saved", { name: `${clean}.mp4` }));
  }

  return (
    <>
      <button className="primary download" disabled={pct !== null}
        onClick={() => (picker ? saveWithPicker() : (setName(`${job.output_name}.mp4`), setOpen(true)))}>
        <span aria-hidden>💾</span> {pct !== null ? t("jobs.saving", { pct }) : t("jobs.saveVideo")}
      </button>
      {msg && <span className="muted">{msg}</span>}
      {open && (
        <div className="modal-back" onClick={() => setOpen(false)}>
          <form className="save-dialog" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); saveWithLink(); }}>
            <header className="modal-head">
              <span className="modal-kicker">{t("jobs.saveTitle")}</span>
              <span className="spacer" />
              <button type="button" className="icon ghost" onClick={() => setOpen(false)} aria-label={t("help.close")}>✕</button>
            </header>
            <div className="save-body">
              <p className="muted">{t("jobs.saveHelp")}</p>
              <label>{t("jobs.fileName")}
                <input value={name} autoFocus onChange={(e) => setName(e.target.value)}
                  onFocus={(e) => e.target.setSelectionRange(0, e.target.value.replace(/\.mp4$/i, "").length)} />
              </label>
            </div>
            <footer className="modal-foot">
              <button type="button" className="ghost" onClick={() => setOpen(false)}>{t("jobs.cancelSave")}</button>
              <button className="primary">💾 {t("jobs.save")}</button>
            </footer>
          </form>
        </div>
      )}
    </>
  );
}

/** Salvar o vídeo processado + arquivos auxiliares. */
export function FileButtons({ job }: { job: Job }) {
  const { t } = useI18n();
  return (
    <>
      <SaveVideoButton job={job} />
      <a className="button" href={api.downloadUrl(job.id, "csv")} download>{t("jobs.csv")}</a>
      <a className="button" href={api.downloadUrl(job.id, "params")} download>{t("jobs.params")}</a>
    </>
  );
}

/** Barra de ações de um processamento concluído: ver o resultado, salvar os arquivos e (opcional) mais botões. */
export function DownloadButtons({ job, children }: { job: Job; children?: ReactNode }) {
  return (
    <div className="row downloads">
      <ViewResultButton job={job} actions={<span className="row"><FileButtons job={job} /></span>} />
      <FileButtons job={job} />
      {children}
    </div>
  );
}

export async function deleteJob(t: T, j: Job): Promise<boolean> {
  const msg = isActive(j)
    ? t("jobs.confirmCancel", { name: j.output_name })
    : t("jobs.confirmDelete", { name: j.output_name });
  const label = isActive(j) ? t("jobs.cancel") : t("common.delete");
  if (!(await confirmDialog(msg, { ok: label, cancel: t("common.cancel") }))) return false;
  const r = await api.deleteJob(j.id);
  if (!r.ok && r.status !== 404) {
    const err = (await r.json().catch(() => ({}))).error ?? r.statusText;
    await alertDialog(t("common.deleteFailed", { error: err }), t("common.ok"));
    return false;
  }
  return true;
}

export default function JobsPanel(props: Props) {
  const own = useJobs(props.videoId);
  const { t, locale } = useI18n();
  const jobs = props.jobs ?? own.jobs;
  const changed = () => (props.onChanged ? props.onChanged() : own.refresh());

  if (jobs.length === 0) return <p className="muted">{t("jobs.empty")}</p>;
  return (
    <div className="jobs">
      {jobs.map((j) => (
        <div key={j.id} className={`job ${j.status}`}>
          <div className="row between">
            <span><span className={`status ${j.status}`}>{statusLabel(t, j.status)}</span> <strong>{j.output_name}.mp4</strong></span>
            <span className="row">
              <span className="muted">{new Date(j.created_at).toLocaleString(locale)}</span>
              <button className="ghost danger small" onClick={async () => (await deleteJob(t, j)) && changed()}>
                {isActive(j) ? t("jobs.cancel") : t("jobs.delete")}
              </button>
            </span>
          </div>
          {!props.videoId && (
            <div className="muted">
              {t("jobs.source")}{" "}
              {props.onOpenVideo
                ? <button className="link" onClick={() => props.onOpenVideo!(j.video)}>{j.video_name}</button>
                : j.video_name}
            </div>
          )}
          {isActive(j) && (
            <div className="row">
              <div className="bar"><div style={{ width: `${j.progress * 100}%` }} /></div>
              <span>{Math.round(j.progress * 100)}%</span>
            </div>
          )}
          {j.status === "done" && j.result && (
            <>
              <table>
                <thead><tr><th>{t("jobs.area")}</th><th>{t("jobs.framesWith")}</th></tr></thead>
                <tbody>
                  {Object.entries(j.result.detected).map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td>{v}/{j.result!.frames} ({(j.result!.detection_rate[k] * 100).toFixed(1)}%)</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <DownloadButtons job={j} />
            </>
          )}
          {j.status === "failed" && <pre className="err">{j.error.split("\n")[0]}</pre>}
          {props.onLoadParams && (
            <button className="link" onClick={() => props.onLoadParams!(j.params.areas)}>
              {t("jobs.useAreas", { n: j.params.areas.length })}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
