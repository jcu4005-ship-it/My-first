import Link from "next/link";

import { addMonths } from "@/lib/products/schedule";

/** 달 이동: "‹ 1월" · 2027년 2월 · "3월 ›" (이번 달부터 1년 뒤까지) */
export function MonthNav({ month, today }: { month: string; today: string }) {
  const now = today.slice(0, 7), prev = addMonths(month, -1), next = addMonths(month, 1);
  const [year, m] = month.split("-").map(Number);
  const name = (x: string) => `${Number(x.slice(5))}월`;
  return (
    <nav className="grid grid-cols-[1fr_auto_1fr] items-center" aria-label="달 이동">
      {month > now ? <Link href={`?month=${prev}`} aria-label={`이전 달, ${name(prev)}`} className="btn justify-self-start">‹ {name(prev)}</Link> : <span />}
      <h2 className="m-h2" data-testid="schedule-month">{year}년 {m}월</h2>
      {month < addMonths(now, 12) ? <Link href={`?month=${next}`} aria-label={`다음 달, ${name(next)}`} className="btn justify-self-end">{name(next)} ›</Link> : <span />}
    </nav>
  );
}
