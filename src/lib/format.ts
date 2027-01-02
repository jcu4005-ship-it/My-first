const TZ = "Asia/Seoul";

export function formatPrice(won: number): string {
  return won === 0 ? "무료" : `${won.toLocaleString("ko-KR")}원`;
}

/** 목록과 카드의 금액: 만원으로 나누어떨어지면 만원 단위, 아니면 원 단위. 상세, 예약, 결제는 formatPrice 를 쓴다 */
export const formatShort = (won: number): string => (won > 0 && won % 10_000 === 0 ? `${(won / 10_000).toLocaleString("ko-KR")}만원` : formatPrice(won));

/** 11월 8일 (토) */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, month: "long", day: "numeric", weekday: "short" }).format(
    new Date(iso),
  );
}

/** 오후 2:00 */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** 11.8 (토) 오후 2:00 */
export function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  const md = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, month: "numeric", day: "numeric" })
    .formatToParts(d)
    .filter((p) => p.type === "month" || p.type === "day")
    .map((p) => p.value)
    .join(".");
  const wd = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, weekday: "short" }).format(d);
  return `${md} (${wd}) ${formatTime(iso)}`;
}

export function durationLabel(startIso: string, endIso: string): string {
  const minutes = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}시간` : "", m ? `${m}분` : ""].filter(Boolean).join(" ");
}

/** 아직 시작하지 않은 일정인지 (요청 시점 기준) */
export function isFuture(iso: string): boolean {
  return new Date(iso).getTime() > Date.now();
}

/** 지금부터 그 시각까지 남은 초 (지났으면 0) — 서버가 첫 화면의 카운트다운 값을 정할 때 */
export function secondsUntil(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000));
}

/** 2026. 11. 9. */
export function formatYmd(iso: string): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" }).format(new Date(iso));
}

/** 2026. 11. 9. 오후 2:05 (한국 시간 고정 — 서버가 UTC여도 같은 값. 관리자 화면 등 서버에서 그리는 시각 표시용) */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** 1월 4일 오전 11시, 1월 4일 오전 11시 20분. 초는 버려서 실제 기한보다 늦게 보이지 않는다 */
export function formatDue(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.month}월 ${p.day}일 ${p.dayPeriod} ${p.hour}시${Number(p.minute) ? ` ${Number(p.minute)}분` : ""}`;
}

/** "13:30" → 오후 1:30 */
export const formatClock = (hhmm: string): string => formatTime(`2027-01-01T${hhmm}:00+09:00`);

/** 초대장 날짜 조각: { md: "11.15", day: "15", wd: "일", wdEn: "SUN", time: "19:30" } */
export function ticketDate(iso: string) {
  const d = new Date(iso);
  const parts = (opts: Intl.DateTimeFormatOptions, locale = "ko-KR") =>
    Object.fromEntries(new Intl.DateTimeFormat(locale, { timeZone: TZ, ...opts }).formatToParts(d).map((p) => [p.type, p.value]));
  const md = parts({ month: "numeric", day: "numeric" });
  const hm = parts({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return {
    md: `${md.month}.${md.day}`,
    day: md.day,
    wd: new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, weekday: "short" }).format(d),
    wdEn: new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(d).toUpperCase(),
    time: `${hm.hour}:${hm.minute}`,
  };
}

/** "2027-05-22" → "5월 22일 토요일" */
export function formatMonthDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${m}월 ${d}일 ${"일월화수목금토"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}요일`;
}
