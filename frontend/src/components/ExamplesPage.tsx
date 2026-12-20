import { Download, ExternalLink, FolderOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Example } from "../api";
import { useI18n, type TKey } from "../i18n";
import { areaFromJson, type VideoInfo } from "../types";

/** Vídeos de exemplo com licença aberta: abrem como projeto, com as áreas já configuradas. */
export default function ExamplesPage({ onOpened, onError }: { onOpened: (v: VideoInfo) => void; onError: (m: string) => void }) {
  const { t } = useI18n();
  const [items, setItems] = useState<Example[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { api.examples().then(setItems).catch((e) => onError((e as Error).message)); }, [onError]);

  async function open(e: Example) {
    setBusy(e.id);
    try {
      const r = await api.openExample(e.id, t(`ex.${e.id}.project` as TKey));
      localStorage.setItem(`kinehue:areas:${r.video.id}`, JSON.stringify(r.areas.map(areaFromJson)));
      if (e.start_frame) localStorage.setItem(`kinehue:start:${r.video.id}`, String(e.start_frame));
      onOpened(r.video);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!items) return <div className="page muted">{t("videos.loading")}</div>;
  return (
    <div className="page">
      <div className="examples">
        {items.map((e) => (
          <article key={e.id} className="example-card">
            <img src={e.thumb} alt="" />
            <div className="example-body">
              <h3>{t(`ex.${e.id}.title` as TKey)}</h3>
              <p className="muted">{t(`ex.${e.id}.desc` as TKey)}</p>
              <p className="example-credit">
                {e.credit}{" "}
                <a href={e.license_url} target="_blank" rel="noreferrer">{e.license}</a>
                {e.source_url && <> · <a href={e.source_url} target="_blank" rel="noreferrer">{t("ex.source")} <ExternalLink size={12} /></a></>}
              </p>
              <div className="row">
                <button className="primary" disabled={busy !== null} onClick={() => void open(e)}>
                  <FolderOpen size={16} /> {busy === e.id ? t("ex.opening") : t("ex.open")}
                </button>
                <a className="button" href={e.file} download><Download size={16} /> {t("ex.download")}</a>
              </div>
            </div>
          </article>
        ))}
      </div>
      <p className="hint">{t("ex.hint")}</p>
    </div>
  );
}
