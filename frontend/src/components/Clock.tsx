import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

/** Relógio do rodapé da sidebar: hora e, numa linha, dia da semana e data no idioma escolhido. */
export default function Clock({ compact }: { compact: boolean }) {
  const { locale } = useI18n();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const time = now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", ...(compact ? {} : { second: "2-digit" }) });
  const full = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const line = full.charAt(0).toUpperCase() + full.slice(1);
  return (
    <div className="clock" title={line}>
      <div className="clock-time">{time}</div>
      {!compact && <div className="clock-date">{line}</div>}
    </div>
  );
}
