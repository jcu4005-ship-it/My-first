import { formatDate } from "@/lib/format";

/** 날짜를 가장 크게: 일(숫자) 아래에 월·요일. 화면 낭독기에는 온전한 날짜로 읽힌다 */
export function DayMark({ day }: { day: string }) {
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${day}T00:00:00Z`).getUTCDay()];
  return (
    <span className="block w-[72px] shrink-0 sm:w-[96px]">
      <span className="sr-only">행사일 {formatDate(day)}</span>
      <span aria-hidden className="block text-[52px] leading-[0.86] font-extrabold tracking-[-0.06em] tabular-nums sm:text-[72px]">{Number(day.slice(8, 10))}</span>
      <span aria-hidden className="mt-2 block text-[14px] font-semibold">{Number(day.slice(5, 7))}월 {wd}요일</span>
    </span>
  );
}
