import type { User } from "../types";

export const initialsOf = (u: Pick<User, "first_name" | "last_name" | "username">) =>
  ((u.first_name?.[0] ?? "") + (u.last_name?.[0] ?? "") || u.username.slice(0, 2)).toUpperCase();

/** Avatar do usuário: foto, símbolo (emoji) ou iniciais sobre a cor escolhida. */
export default function Avatar({ user, size = 28 }: { user: User; size?: number }) {
  const { kind, emoji, color, url } = user.avatar;
  const style = { width: size, height: size, fontSize: kind === "emoji" ? size * 0.55 : size * 0.4, background: color || undefined };
  if (kind === "image" && url) return <img className="avatar" src={url} alt="" style={style} />;
  return <span className="avatar" style={style}>{kind === "emoji" && emoji ? emoji : initialsOf(user)}</span>;
}
