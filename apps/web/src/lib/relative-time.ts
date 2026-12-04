const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });

/** Há quanto tempo: "agora", "há 5 min", "há 3 h", "há 2 dias" e, depois de uma semana, a data. */
export function relativeTime(iso: string, now: number): string {
  const elapsed = now - Date.parse(iso);
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  if (elapsed < DAY) return `há ${Math.floor(elapsed / HOUR)} h`;
  const days = Math.floor(elapsed / DAY);
  if (days < 7) return days === 1 ? "há 1 dia" : `há ${days} dias`;
  return dateFormat.format(new Date(iso));
}
