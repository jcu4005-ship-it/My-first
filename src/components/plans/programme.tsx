import { cn } from "@/lib/utils";

/**
 * 식순지: 이 서비스가 하나의 행사를 보여 주는 방식 (D-071).
 * 날짜와 장소가 머리에, 직군이 한 줄씩, 맨 아래에 합계가 놓인다. 상자 모양은 이 종이 한 장에만 쓴다.
 */
export function Programme({ day, place, title, titleId, children, className, ...data }: { day: string; place: string; title: React.ReactNode; titleId?: string; children: React.ReactNode; className?: string; [k: `data-${string}`]: string | undefined }) {
  const d = new Date(`${day}T00:00:00Z`);
  const wd = "일월화수목금토"[d.getUTCDay()];
  return (
    <section className={cn("programme", className)} {...data}>
      <header className="programme-head">
        <p className="programme-day"><span>{d.getUTCFullYear()}년</span><strong>{d.getUTCMonth() + 1}월 {d.getUTCDate()}일</strong><span>{wd}요일</span></p>
        <p className="text-[16px]">{place}</p>
        <h2 className="mt-4" data-testid={titleId}>{title}</h2>
      </header>
      {children}
    </section>
  );
}

/** 예산에서 직군마다 차지하는 만큼. 각 칸의 금액과 비율은 아래 줄에 글자로도 있어 화면 읽기에는 숨긴다 */
export function BudgetBar({ parts, budget }: { parts: { key: string; price: number }[]; budget: number | null }) {
  const total = parts.reduce((n, p) => n + p.price, 0);
  const full = Math.max(total, budget ?? 0);
  if (full === 0) return null;
  return (
    <div aria-hidden className="budget-bar" data-over={budget !== null && total > budget ? "true" : undefined}>
      {parts.map((p) => <span key={p.key} style={{ width: `${(p.price / full) * 100}%` }} />)}
      {budget !== null && total > budget && <i style={{ left: `${(budget / full) * 100}%` }} />}
    </div>
  );
}

export const share = (price: number, total: number) => (total > 0 ? `${Math.round((price / total) * 100)}%` : "");
