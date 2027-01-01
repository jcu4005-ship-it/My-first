import { Search } from "lucide-react";

/** 관리자 목록 검색. 지금 보는 상태 탭은 그대로 둔다 */
export function AdminSearch({ action, q, label, placeholder, keep }: { action: string; q: string; label: string; placeholder: string; keep?: Record<string, string | undefined> }) {
  return (
    <form action={action} method="get" role="search" className="mb-4 flex max-w-xl gap-2" data-testid="admin-search">
      {Object.entries(keep ?? {}).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <input type="text" name="q" defaultValue={q} maxLength={60} placeholder={placeholder} aria-label={label} className="min-w-0 flex-1" />
      <button type="submit" className="btn shrink-0"><Search aria-hidden className="size-4" />검색</button>
    </form>
  );
}

/** 띄어 쓴 낱말이 모두 들어 있는 줄만 남긴다 */
export const hit = (q: string, ...fields: (string | null | undefined)[]) => { const text = fields.filter(Boolean).join(" ").toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => text.includes(w)); };
export const readQ = (q: unknown) => (typeof q === "string" ? q.trim().slice(0, 60) : "");
