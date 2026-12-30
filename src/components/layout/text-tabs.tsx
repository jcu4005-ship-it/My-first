import Link from "next/link";

/** 큰 글자 갈래: 알약 단추 대신 글자 크기와 굵기로 지금 위치를 보여 준다 */
export function TextTabs({ label, items, size = "lg", testId }: { label: string; items: { key: string; href: string; name: string; active: boolean; testId?: string }[]; size?: "lg" | "sm"; testId?: string }) {
  return (
    <nav aria-label={label} data-testid={testId} className={`no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 ${size === "lg" ? "gap-x-5" : "gap-x-4"}`}>
      {items.map((i) => (
        <Link key={i.key} href={i.href} data-testid={i.testId} aria-current={i.active ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap tracking-[-0.03em] ${size === "lg" ? "text-[22px] sm:text-[26px]" : "text-[15px]"} ${i.active ? "font-extrabold text-[#1b2636]" : "font-medium text-[#6b7280] hover:text-[#1b2636]"}`}>{i.name}</Link>
      ))}
    </nav>
  );
}
