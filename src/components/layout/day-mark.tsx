import { formatDate } from "@/lib/format";

/** 날짜를 가장 크게: 일(숫자) 아래에 월·요일. 화면 낭독기에는 온전한 날짜로 읽힌다 */
export function DayMark({ day }: { day: string }) {
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${day}T00:00:00Z`).getUTCDay()];
  return (
    <span className="block w-[68px] shrink-0 rounded-xl bg-[#ecd3c9] py-3 text-center text-[#1c1512]">
      <span className="sr-only">행사일 {formatDate(day)}</span>
      <span aria-hidden className="block en text-[36px] leading-none! font-semibold tracking-[-0.035em] tabular-nums">{Number(day.slice(8, 10))}</span>
      <span aria-hidden className="mt-1 block text-[12px] font-medium">{Number(day.slice(5, 7))}월 ({wd})</span>
    </span>
  );
}
