import { useEffect, useState } from "react";

/** Rotas por hash (#/upload, #/videos, #/videos/<id>, #/processamentos). */
export function useRoute(): [string[], (path: string) => void] {
  const parse = () => (window.location.hash.replace(/^#\/?/, "") || "upload").split("/").filter(Boolean);
  const [route, setRoute] = useState<string[]>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [route, (path: string) => (window.location.hash = `#/${path}`)];
}
