/** 가용일 달력 계산 (서버·화면 공용, 한국 날짜 기준). 날짜는 항상 "YYYY-MM-DD" 글자로 다룬다 */

export const DAY_STATE_LABEL = { open: "열림", closed: "닫힘" } as const;
export const MAX_DAYS_PER_CHANGE = 62; // DB 함수의 한 번에 바꿀 수 있는 최대 날짜 수와 같다
/** 하루 예약 가능 수의 최댓값 (DB 제한과 같음) */
export const MAX_DAILY_CAPACITY = 50;
export const HORIZON_DAYS = 365; // 오늘부터 1년 (DB 함수와 같다)

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 실제로 있는 날짜인가 (2026-02-30 같은 값은 거부) */
export function isValidIsoDay(s: string): boolean {
  const m = ISO_DAY.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** 지금 한국 날짜 */
export function kstToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(now);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** ?month= 값을 "이번 달 ~ 12개월 뒤" 안으로 맞춘다 */
export function clampMonth(input: string | undefined, today: string): string {
  const first = today.slice(0, 7);
  const last = addMonths(first, 12);
  if (!input || !/^\d{4}-\d{2}$/.test(input)) return first;
  if (!isValidIsoDay(`${input}-01`)) return first;
  return input < first ? first : input > last ? last : input;
}

/** 달력 칸: 주 단위(일~토), 달에 속하지 않는 칸은 null */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= length; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** 폼에서 온 날짜 글자들을 걸러 낸다: 형식·실제 날짜·오늘~1년 범위·중복 제거 */
export function pickValidDays(raw: string[], today: string): string[] {
  const last = addDays(today, HORIZON_DAYS);
  return [...new Set(raw.filter((d) => isValidIsoDay(d) && d >= today && d <= last))].sort();
}

/** 열린 날짜를 달별로 묶는다 (고객 상세 표시용) */
export function groupByMonth(days: string[]): { month: string; days: string[] }[] {
  const out: { month: string; days: string[] }[] = [];
  for (const d of days) {
    const month = d.slice(0, 7);
    const last = out[out.length - 1];
    if (last && last.month === month) last.days.push(d);
    else out.push({ month, days: [d] });
  }
  return out;
}
