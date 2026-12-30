"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { MateIcon, type MateIconName } from "./icons";

const under = (...roots: string[]) => (p: string) => roots.some((r) => p === r || p.startsWith(`${r}/`));
const TABS: { href: string; label: string; icon: MateIconName; match: (p: string) => boolean }[] = [
  { href: "/provider", label: "홈", icon: "home", match: (p: string) => p === "/provider" },
  { href: "/provider/reservations", label: "예약", icon: "inbox", match: under("/provider/reservations", "/provider/events") },
  { href: "/provider/schedule", label: "일정", icon: "calendar", match: (p: string) => under("/provider/schedule")(p) || /^\/provider\/products\/[^/]+\/schedule$/.test(p) },
  { href: "/provider/products", label: "상품", icon: "tag", match: (p: string) => under("/provider/products", "/provider/team")(p) && !p.endsWith("/schedule") },
  { href: "/provider/profile", label: "내 소개", icon: "user", match: under("/provider/profile", "/provider/business", "/provider/reviews") },
];

/** PC 메이트 센터 메뉴 */
export function MateTopNav() {
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label="메이트 메뉴" className="hidden items-center gap-7 lg:flex">
      {TABS.map((t) => { const on = t.match(pathname); return <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={cn("inline-flex min-h-11 items-center border-b-2 text-[15px]", on ? "w5 border-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{t.label}</Link>; })}
    </nav>
  );
}

/** 휴대폰 메이트 센터 아래 메뉴 */
export function MateTabBar() {
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label="메이트 메뉴 (모바일)" data-tabbar data-testid="mate-tabbar" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, icon, match }) => {
          const on = match(pathname);
          return <li key={href}><Link href={href} aria-current={on ? "page" : undefined} className={cn("flex h-[71px] flex-col items-center pt-3 text-[12px] leading-[18px] tracking-[-0.01em] whitespace-nowrap", on ? "m-strong text-foreground" : "text-[#5a5752]")}><MateIcon name={icon} on={on} /><span className="mt-1">{label}</span></Link></li>;
        })}
      </ul>
    </nav>
  );
}
