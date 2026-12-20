import { api } from "../api";
import { alertDialog, confirmDialog } from "./ConfirmDialog";
import type { VideoInfo } from "../types";
import { useI18n } from "../i18n";

export default function VideosPage({ videos, onOpen, onChanged, onUpload }: {
  videos: VideoInfo[]; onOpen: (v: VideoInfo) => void; onChanged: () => void; onUpload: () => void;
}) {
  const { t } = useI18n();
  async function remove(v: VideoInfo) {
    if (!(await confirmDialog(t("videos.confirmDelete", { name: v.project }),
      { ok: t("videos.delete"), cancel: t("common.cancel") }))) return;
    const r = await api.deleteVideo(v.id);
    if (!r.ok && r.status !== 404) {
      const err = (await r.json().catch(() => ({}))).error ?? r.statusText;
      await alertDialog(t("common.deleteFailed", { error: err }), t("common.ok"));
    }
    onChanged();
  }
  if (videos.length === 0)
    return (
      <div className="page empty-state">
        <p>{t("videos.empty")}</p>
        <button className="primary" onClick={onUpload}>{t("videos.send")}</button>
      </div>
    );
  return (
    <div className="page">
      <div className="grid">
        {videos.map((v) => (
          <div key={v.id} className="card">
            <img src={api.frameUrl(v.id, 0)} alt="" onClick={() => onOpen(v)} />
            <div className="card-body">
              <strong title={v.project}>{v.project}</strong>
              <span className="muted" title={v.name}>{t("videos.file", { name: v.name })}</span>
              <span className="muted">{v.width}×{v.height} · {v.fps.toFixed(2)} fps · {v.duration.toFixed(1)} s</span>
              <div className="row">
                <button className="primary" onClick={() => onOpen(v)}>{t("videos.open")}</button>
                <button className="ghost" onClick={() => remove(v)}>{t("videos.delete")}</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
