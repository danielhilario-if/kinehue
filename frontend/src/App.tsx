import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { applyTheme, loadTheme, type Theme } from "./theme";
import { useRoute } from "./router";
import { useI18n } from "./i18n";
import type { User, VideoInfo } from "./types";
import AuthPage from "./components/AuthPage";
import Editor from "./components/Editor";
import Header from "./components/Header";
import AboutPage from "./components/AboutPage";
import HelpPage from "./components/HelpPage";
import JobsPanel from "./components/JobsPanel";
import AnglesPage from "./components/AnglesPage";
import ExamplesPage from "./components/ExamplesPage";
import ProfilePage from "./components/ProfilePage";
import ProjectTitle from "./components/ProjectTitle";
import ResetPage from "./components/ResetPage";
import Sidebar, { PAGE_ICONS } from "./components/Sidebar";
import UploadPage from "./components/UploadPage";
import VideosPage from "./components/VideosPage";

export default function App() {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [auth, setAuth] = useState<{ user: User | null; hasUsers: boolean } | null>(null);
  const [videos, setVideos] = useState<VideoInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(0);
  const [route, navigate] = useRoute();
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("kinehue:sidebar") === "collapsed");
  const [notice, setNotice] = useState<string | undefined>();
  const toggleSidebar = () =>
    setCollapsed((c) => {
      localStorage.setItem("kinehue:sidebar", c ? "open" : "collapsed");
      return !c;
    });

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    api.me()
      .then((m) => setAuth({ user: m.user ?? null, hasUsers: m.has_users ?? true }))
      .catch(() => setAuth({ user: null, hasUsers: true }));
  }, []);

  const refresh = useCallback(() => {
    api.listVideos().then(setVideos).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (auth?.user) refresh();
  }, [auth?.user, refresh]);
  // Contador de processamentos ativos na sidebar
  useEffect(() => {
    if (!auth?.user) return;
    const tick = () =>
      api.listJobs().then((js) => setRunning(js.filter((j) => j.status === "queued" || j.status === "running").length))
        .catch(() => undefined);
    tick();
    const t = setInterval(tick, 4000);
    return () => clearInterval(t);
  }, [auth?.user]);

  const [section, id, extra] = route;
  if (!auth) return <div className="loading">{t("app.loading")}</div>;
  // Link de "Esqueci minha senha": vale com ou sem login
  if (section === "reset" && id && extra)
    return <ResetPage uid={id} token={extra} onDone={async (msg) => {
      setNotice(msg || undefined);
      if (auth.user) { await api.logout(); setAuth({ user: null, hasUsers: true }); }
      navigate("upload");
    }} />;
  if (!auth.user)
    return <AuthPage key={notice} hasUsers={auth.hasUsers} notice={notice}
      onLogged={(user) => { setNotice(undefined); setAuth({ user, hasUsers: true }); }} />;

  const video = section === "videos" && id ? videos.find((v) => v.id === id) : undefined;
  // Título grande + uma linha de explicação no topo de cada página; no editor o header mostra o projeto.
  const headings: Record<string, [string, string]> = {
    upload: [t("nav.upload"), t("page.upload")], videos: [t("nav.videos"), t("page.videos")],
    processamentos: [t("nav.jobs"), t("page.jobs")], ajuda: [t("nav.help"), t("page.help")],
    exemplos: [t("nav.examples"), t("page.examples")], angulos: [t("nav.angles"), t("page.angles")],
    sobre: [t("nav.about"), t("page.about")], perfil: [t("nav.profile"), t("page.profile")],
  };
  const heading = section === "videos" && id ? undefined : headings[section];
  const HeadIcon = PAGE_ICONS[section];
  const title = video
    ? <ProjectTitle video={video} onRenamed={(v) => setVideos((vs) => vs.map((x) => (x.id === v.id ? v : x)))} />
    : null;

  async function logout() {
    await api.logout();
    setVideos([]);
    setAuth({ user: null, hasUsers: true });
    navigate("upload");
  }

  return (
    <div className={`shell ${collapsed ? "collapsed" : ""}`}>
      <Sidebar active={section} onNavigate={navigate} running={running} collapsed={collapsed} />
      <div className="main">
        <Header title={title} theme={theme} onTheme={setTheme} user={auth.user} onLogout={logout}
          onNavigate={navigate} collapsed={collapsed} onToggleSidebar={toggleSidebar} />
        {error && (
          <div className="alert" onClick={() => setError(null)}>
            {error} <small>{t("app.closeHint")}</small>
          </div>
        )}
        <div className="content">
          {heading && (
            <div className="page-head">
              <h1>{HeadIcon && <span className="page-icon"><HeadIcon size={24} strokeWidth={1.9} aria-hidden /></span>}{heading[0]}</h1>
              <p>{heading[1]}</p>
            </div>
          )}
          {section === "upload" && (
            <UploadPage onError={setError} onUploaded={(v) => { refresh(); setVideos((vs) => [v, ...vs]); navigate(`videos/${v.id}`); }} />
          )}
          {section === "videos" && !id && (
            <VideosPage videos={videos} onOpen={(v) => navigate(`videos/${v.id}`)} onChanged={refresh}
              onUpload={() => navigate("upload")} />
          )}
          {section === "videos" && id && (video
            ? <Editor key={video.id} video={video} onError={setError} onOpenJobs={() => navigate("processamentos")} />
            : <div className="page muted">{t("videos.loading")}</div>)}
          {section === "processamentos" && (
            <div className="page">
              <JobsPanel onOpenVideo={(vid) => navigate(`videos/${vid}`)} />
            </div>
          )}
          {section === "angulos" && (
            <AnglesPage jobId={id} onError={setError} onPickJob={(j) => navigate(`angulos/${j}`)} />
          )}
          {section === "ajuda" && <HelpPage />}
          {section === "exemplos" && (
            <ExamplesPage onError={setError}
              onOpened={(v) => { setVideos((vs) => [v, ...vs]); navigate(`videos/${v.id}`); }} />
          )}
          {section === "sobre" && <AboutPage />}
          {section === "perfil" && <ProfilePage user={auth.user} onUser={(user) => setAuth({ user, hasUsers: true })} />}
        </div>
      </div>
    </div>
  );
}
