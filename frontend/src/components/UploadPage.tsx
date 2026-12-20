import { useRef, useState } from "react";
import { api } from "../api";
import type { VideoInfo } from "../types";
import { useI18n } from "../i18n";

export default function UploadPage({ onUploaded, onError }: {
  onUploaded: (v: VideoInfo) => void; onError: (msg: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [project, setProject] = useState("");
  const { t } = useI18n();

  async function upload(file: File) {
    setFileName(file.name);
    setProgress(0);
    try {
      onUploaded(await api.uploadVideo(file, project.trim(), setProgress));
      setProject("");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="page">
      <label className="project-field">
        <span>{t("upload.project")}</span>
        <input value={project} maxLength={200} placeholder={t("upload.projectPlaceholder")} disabled={progress !== null}
          onChange={(e) => setProject(e.target.value)} autoFocus />
        <span className="hint">{t("upload.projectHint")}</span>
      </label>
      <div
        className={`dropzone ${dragging ? "over" : ""} ${progress !== null ? "busy" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f && progress === null) upload(f);
        }}
        onClick={() => progress === null && input.current?.click()}
      >
        <div className="drop-icon">⇪</div>
        {progress === null ? (
          <>
            <strong>{t("upload.drop")}</strong>
            <span className="muted">{t("upload.formats")}</span>
          </>
        ) : (
          <>
            <strong>{t("upload.sending", { name: fileName, pct: Math.round(progress * 100) })}</strong>
            <div className="bar"><div style={{ width: `${progress * 100}%` }} /></div>
            {progress >= 1 && <span className="muted">{t("upload.reading")}</span>}
          </>
        )}
        <input ref={input} type="file" accept=".mp4,.mov,.m4v,.avi,.mkv,video/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
      </div>
      <div className="steps">
        <div><b>1</b> {t("upload.step1")}</div>
        <div><b>2</b> {t("upload.step2")}</div>
        <div><b>3</b> {t("upload.step3")}</div>
      </div>
    </div>
  );
}
