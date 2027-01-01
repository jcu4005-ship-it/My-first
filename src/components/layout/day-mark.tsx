import { formatDate } from "@/lib/format";

/** 날짜를 가장 크게: 일(숫자) 아래에 월·요일. 화면 낭독기에는 온전한 날짜로 읽힌다 */
export function DayMark({ day }: { day: string }) {
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${day}T00:00:00Z`).getUTCDay()];
  return (
    <span className="block w-[64px] shrink-0 overflow-hidden rounded-2xl bg-white text-center text-foreground shadow-[0_0_0_1px_var(--rule)]!">
      <span className="sr-only">행사일 {formatDate(day)}</span>
      <span aria-hidden className="block bg-[var(--brand)] py-0.5 text-[14px] font-semibold text-white">{Number(day.slice(5, 7))}월</span>
      <span aria-hidden className="block pt-1.5 text-[26px] leading-none! font-semibold tabular-nums">{Number(day.slice(8, 10))}</span>
      <span aria-hidden className="block pt-0.5 pb-1.5 text-[14px] text-muted-foreground">{wd}요일</span>
    </span>
  );
}
