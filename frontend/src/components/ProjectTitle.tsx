import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { VideoInfo } from "../types";

/** "Projeto: <nome>" no header; clique para renomear (Enter salva, Esc cancela). */
export default function ProjectTitle({ video, onRenamed }: { video: VideoInfo; onRenamed: (v: VideoInfo) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(video.project);
  useEffect(() => setValue(video.project), [video.project]);

  async function save() {
    setEditing(false);
    const name = value.trim();
    if (!name || name === video.project) return setValue(video.project);
    try {
      onRenamed(await api.renameProject(video.id, name));
    } catch {
      setValue(video.project);
    }
  }

  return (
    <h1 className="project-title">
      <span className="project-label">{t("header.project")}:</span>
      {editing ? (
        <input value={value} autoFocus maxLength={200} onChange={(e) => setValue(e.target.value)} onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") { setValue(video.project); setEditing(false); }
          }} />
      ) : (
        <button className="project-name" title={t("header.rename")} onClick={() => setEditing(true)}>
          {video.project} <span className="pencil" aria-hidden>✎</span>
        </button>
      )}
    </h1>
  );
}
