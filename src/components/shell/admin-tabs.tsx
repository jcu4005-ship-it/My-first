import Link from "next/link";

/** 관리자 목록의 상태 탭: 지금 보는 것은 굵은 글씨와 밑줄 */
export function AdminTabs({ label, items }: { label: string; items: { href: string; name: string; count?: number; on: boolean }[] }) {
  return (
    <nav className="tabs mb-5" aria-label={label}>
      {items.map((t) => <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined} className="tab">{t.name}{t.count !== undefined && <span className="ml-1.5 tabular-nums">{t.count}</span>}</Link>)}
    </nav>
  );
}
