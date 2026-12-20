import type { Area, Job, User, VideoInfo } from "./types";

export type AnglePoint =
  | { kind: "marker"; area: string; x: number; y: number; frame: number }
  | { kind: "fixed"; x: number; y: number };

export interface AngleSummary {
  valid: number; frames: number; coverage: number;
  min?: number; max?: number; range?: number; mean?: number; sd?: number;
  min_frame?: number; max_frame?: number; min_time?: number; max_time?: number;
}

export interface AngleRender { status: "none" | "running" | "done" | "failed"; progress: number; error: string; warning: string }

export type AngleKind = "three" | "lines" | "segment";
export type AngleMode = "internal" | "deviation" | "signed" | "horizontal" | "vertical";

export interface Angle {
  slug: string; name: string; kind: AngleKind; mode: AngleMode; invert: boolean; color: string;
  points: AnglePoint[]; summary: AngleSummary; created: number; fps: number; render: AngleRender;
  series?: (number | null)[];
  tracks?: ([number, number] | null)[][];
}

export const ALL_ANGLES = "_todos";

export interface Detections {
  frames: number; fps: number; width: number; height: number; times: number[];
  areas: Record<string, [number, number][][]>;
}

export interface Example {
  id: string; project: string; credit: string; license: string; license_url: string; source_url: string;
  areas: Area[]; thumb: string; file: string; start_frame: number;
}

/** Token CSRF do Django (cookie csrftoken), exigido em POST/DELETE com login por sessão. */
export function csrfToken(): string {
  const m = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      const body = await r.json();
      if (body?.error) msg = body.error;
    } catch {
      /* resposta sem JSON */
    }
    throw new Error(msg);
  }
  return r.json() as Promise<T>;
}

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
    body: JSON.stringify(body),
  });

export interface Me {
  authenticated: boolean;
  user?: User;
  has_users?: boolean;
  smtp?: boolean;
}

const send = (method: "PATCH" | "DELETE", url: string, body?: unknown) =>
  fetch(url, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export type ProfilePatch = Partial<{
  first_name: string; middle_name: string; last_name: string; email: string; institution: string;
  avatar_kind: User["avatar"]["kind"]; avatar_emoji: string; avatar_color: string;
}>;

export const api = {
  me: () => fetch("/api/auth/me/").then((r) => json<Me>(r)),
  login: (username: string, password: string) => post("/api/auth/login/", { username, password }).then((r) => json<Me>(r)),
  register: (d: { username: string; password: string; first_name: string; last_name: string; email: string }) =>
    post("/api/auth/register/", d).then((r) => json<Me>(r)),
  logout: () => post("/api/auth/logout/", {}),
  updateProfile: (d: ProfilePatch) => send("PATCH", "/api/auth/profile/", d).then((r) => json<{ user: User }>(r)),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return fetch("/api/auth/avatar/", { method: "POST", headers: { "X-CSRFToken": csrfToken() }, body: form })
      .then((r) => json<{ user: User }>(r));
  },
  deleteAvatar: () => send("DELETE", "/api/auth/avatar/").then((r) => json<{ user: User }>(r)),
  changePassword: (current: string, password: string) =>
    post("/api/auth/password/", { current, password }).then((r) => json<{ ok: boolean }>(r)),
  requestReset: (identifier: string) =>
    post("/api/auth/password-reset/", { identifier }).then((r) => json<{ ok: boolean; smtp: boolean }>(r)),
  confirmReset: (uid: string, token: string, password: string) =>
    post("/api/auth/password-reset/confirm/", { uid, token, password }).then((r) => json<{ ok: boolean }>(r)),
  listVideos: () => fetch("/api/videos/").then((r) => json<VideoInfo[]>(r)),
  deleteVideo: (id: string) =>
    fetch(`/api/videos/${id}/`, { method: "DELETE", headers: { "X-CSRFToken": csrfToken() } }),
  frameUrl: (id: string, index: number) => `/api/videos/${id}/frames/${index}.jpg`,
  videoFileUrl: (id: string) => `/api/videos/${id}/file/`,
  playbackUrl: (id: string) => `/api/videos/${id}/playback.mp4`,
  preview: (id: string, frame: number, area: Area, maxWidth = 900) =>
    post(`/api/videos/${id}/preview/`, { frame, area, max_width: maxWidth }).then((r) =>
      json<{ count: number; image: string }>(r),
    ),
  calibrate: (id: string, frame: number, area: Area, point: [number, number]) =>
    post(`/api/videos/${id}/calibrate/`, { frame, area, point }).then((r) =>
      json<{ area: Area; frames: number; exact_one: number; none: number; multi: number; seed_hsv: number[] }>(r),
    ),
  listJobs: (videoId?: string) =>
    fetch(videoId ? `/api/jobs/?video=${videoId}` : "/api/jobs/").then((r) => json<Job[]>(r)),
  getJob: (id: string) => fetch(`/api/jobs/${id}/`).then((r) => json<Job>(r)),
  createJob: (video: string, areas: Area[], outputName: string) =>
    post("/api/jobs/", { video, areas, output_name: outputName }).then((r) => json<Job>(r)),
  cancelJob: (id: string) => post(`/api/jobs/${id}/cancel/`, {}),
  deleteJob: (id: string) =>
    fetch(`/api/jobs/${id}/`, { method: "DELETE", headers: { "X-CSRFToken": csrfToken() } }),
  examples: () => fetch("/api/examples/", { credentials: "same-origin" }).then((r) => json<Example[]>(r)),
  openExample: (id: string, project: string) =>
    post(`/api/examples/${id}/open/`, { project }).then((r) => json<{ video: VideoInfo; areas: Area[] }>(r)),
  detections: (job: string) => fetch(`/api/jobs/${job}/detections/`).then((r) => json<Detections>(r)),
  listAngles: (job: string, series = false) =>
    fetch(`/api/jobs/${job}/angles/${series ? "?series=1" : ""}`).then((r) => json<Angle[]>(r)),
  /** "Todos juntos": estado do vídeo com todos os ângulos (CSV e vídeo usam o slug ALL_ANGLES). */
  allAngles: (job: string) => fetch(`/api/jobs/${job}/angles/_todos/`).then((r) => json<{ count: number; render: AngleRender }>(r)),
  getAngle: (job: string, slug: string) => fetch(`/api/jobs/${job}/angles/${slug}/`).then((r) => json<Angle>(r)),
  saveAngle: (job: string, body: { name: string; kind: AngleKind; mode: AngleMode; invert: boolean; color: string; points: AnglePoint[] }) =>
    post(`/api/jobs/${job}/angles/`, body).then((r) => json<Angle>(r)),
  deleteAngle: (job: string, slug: string) => send("DELETE", `/api/jobs/${job}/angles/${slug}/`),
  renderAngle: (job: string, slug: string) =>
    post(`/api/jobs/${job}/angles/${slug}/render/`, {}).then((r) => json<AngleRender>(r)),
  angleDownloadUrl: (job: string, slug: string, kind: "csv" | "video") => `/api/jobs/${job}/angles/${slug}/download/${kind}/`,
  playUrl: (id: string, light = false) => `/api/jobs/${id}/play/${light ? "?light=1" : ""}`,
  downloadUrl: (id: string, kind: "video" | "csv" | "params", name?: string) =>
    `/api/jobs/${id}/download/${kind}/${name ? `?name=${encodeURIComponent(name)}` : ""}`,

  /** Upload com progresso (vídeos 4K têm centenas de MB). */
  renameProject: (id: string, project: string) =>
    send("PATCH", `/api/videos/${id}/`, { project }).then((r) => json<VideoInfo>(r)),

  uploadVideo(file: File, project: string, onProgress: (p: number) => void): Promise<VideoInfo> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("project", project);
      form.append("file", file);
      xhr.open("POST", "/api/videos/");
      xhr.setRequestHeader("X-CSRFToken", csrfToken());
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let body: { error?: string } & Partial<VideoInfo> = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* sem JSON */
        }
        if (xhr.status === 201) resolve(body as VideoInfo);
        else reject(new Error(body.error ?? `Erro ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("Falha de rede no envio."));
      xhr.send(form);
    });
  },
};
