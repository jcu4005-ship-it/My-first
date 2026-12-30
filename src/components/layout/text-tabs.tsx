import Link from "next/link";

/** 글자 갈래: 고른 것에만 밑줄 (시안의 소개·포트폴리오 탭) */
export function TextTabs({ label, items, size = "lg", testId }: { label: string; items: { key: string; href: string; name: string; active: boolean; testId?: string }[]; size?: "lg" | "sm"; testId?: string }) {
  return (
    <nav aria-label={label} data-testid={testId} className={`no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 ${size === "lg" ? "gap-x-5" : "gap-x-4"}`}>
      {items.map((i) => (
        <Link key={i.key} href={i.href} data-testid={i.testId} aria-current={i.active ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 ${size === "lg" ? "text-[16px]" : "text-[14.5px]"} ${i.active ? "border-foreground font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground"}`}>{i.name}</Link>
      ))}
    </nav>
  );
}
