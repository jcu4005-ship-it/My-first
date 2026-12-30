"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, Heart, House, Search, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "홈", icon: House, match: (p: string) => p === "/" },
  { href: "/providers", label: "메이트", icon: Search, match: (p: string) => p.startsWith("/products") || p.startsWith("/providers") },
  { href: "/plan", label: "행사 구성", icon: Sparkles, match: (p: string) => p.startsWith("/plan") || p.startsWith("/me/plans") },
  { href: "/me/favorites", label: "저장", icon: Heart, match: (p: string) => p.startsWith("/me/favorites") },
  // 내 예약·알림·설정은 마이 안에서 (알림 아이콘은 머리글에도 있어요)
  { href: "/me", label: "마이", icon: CircleUserRound, match: (p: string) => p === "/me" || (p.startsWith("/me/") && !p.startsWith("/me/favorites") && !p.startsWith("/me/plans")) || p.startsWith("/chat") || p === "/provider" || p.startsWith("/provider/") },
];

/** 휴대폰 전용 아래 탭 막대. 실제로 있는 화면으로만 연결합니다. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="주요 메뉴 (모바일)"
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-[66px] flex-col items-center justify-center gap-1 text-[12px] tracking-[-0.02em] whitespace-nowrap",
                  active ? "font-semibold text-foreground" : "font-medium text-muted-foreground",
                )}
              >
                <Icon aria-hidden className={cn("size-[22px]", active && href === "/" && "fill-current")} strokeWidth={active ? 2.2 : 1.6} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
