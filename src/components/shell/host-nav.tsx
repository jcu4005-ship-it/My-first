"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, LayoutDashboard, Star, UserRound, Wallet } from "lucide-react";

import { cn } from "@/lib/utils";

type Item = { href: string; label: string; match: (p: string) => boolean };

const eq = (href: string) => (p: string) => p === href;
const under = (href: string) => (p: string) => p === href || p.startsWith(`${href}/`);

/** 메이트 업무 메뉴 (PC 머리글) */
const ITEMS: Item[] = [
  { href: "/host", label: "대시보드", match: (p) => p === "/host" || (p.startsWith("/host/meetups") && !p.startsWith("/host/meetups/new")) },
  { href: "/host/meetups/new", label: "새 프로그램", match: eq("/host/meetups/new") },
  { href: "/host/contents", label: "콘텐츠", match: under("/host/contents") },
  { href: "/host/reviews", label: "받은 후기", match: under("/host/reviews") },
  { href: "/host/settlements", label: "정산", match: under("/host/settlements") },
  { href: "/host/profile", label: "프로필", match: under("/host/profile") },
];

export function HostNav() {
  const pathname = usePathname() ?? "/host";
  return (
    <nav aria-label="메이트 메뉴" className="hidden items-center gap-6 md:flex" data-testid="host-nav">
      {ITEMS.map((i) => {
        const active = i.match(pathname);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "text-[13.5px] font-medium tracking-[0.02em] transition-colors hover:text-foreground",
              active ? "font-bold text-foreground underline decoration-brand decoration-2 underline-offset-[10px]" : "text-foreground/70",
            )}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

const TABS = [
  { href: "/host", label: "대시보드", icon: LayoutDashboard, match: ITEMS[0].match },
  { href: "/host/meetups/new", label: "새 프로그램", icon: CalendarPlus, match: ITEMS[1].match },
  { href: "/host/reviews", label: "후기", icon: Star, match: ITEMS[3].match },
  { href: "/host/settlements", label: "정산", icon: Wallet, match: ITEMS[4].match },
  { href: "/host/profile", label: "프로필", icon: UserRound, match: (p: string) => ITEMS[5].match(p) || ITEMS[2].match(p) },
];

/** 휴대폰 전용 메이트 하단 탭 (참가자 탭과 다른 메뉴) */
export function HostTabBar() {
  const pathname = usePathname() ?? "/host";
  return (
    <nav
      aria-label="메이트 메뉴 (모바일)"
      data-tabbar
      data-testid="host-tabbar"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium", active ? "font-bold text-foreground" : "text-muted-foreground")}
              >
                <Icon aria-hidden className="size-5" strokeWidth={active ? 2 : 1.6} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
