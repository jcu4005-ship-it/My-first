"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, House, Plus, Search, UserRound } from "lucide-react";

import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "홈", icon: House, match: (p: string) => p === "/" },
  { href: "/providers", label: "전문가", icon: Search, match: (p: string) => p.startsWith("/products") || p.startsWith("/providers") },
  { href: "/plan", label: "행사 구성", icon: Plus, main: true, match: (p: string) => p.startsWith("/plan") || p.startsWith("/me/plans") },
  { href: "/me/favorites", label: "저장", icon: Heart, match: (p: string) => p.startsWith("/me/favorites") },
  // 내 예약·알림·설정은 마이 안에서 (알림 아이콘은 머리글에도 있어요)
  { href: "/me", label: "마이", icon: UserRound, match: (p: string) => p === "/me" || (p.startsWith("/me/") && !p.startsWith("/me/favorites") && !p.startsWith("/me/plans")) || p.startsWith("/chat") || p === "/provider" || p.startsWith("/provider/") },
];

/** 휴대폰 전용 아래 탭 막대. 실제로 있는 화면으로만 연결합니다. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="주요 메뉴 (모바일)"
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, match, main }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[12.5px] font-medium",
                  active ? "font-bold text-foreground" : "text-muted-foreground",
                )}
              >
                {main ? <span aria-hidden className="-mt-4 flex size-11 items-center justify-center rounded-full bg-[#1b2636] text-white"><Icon className="size-5" strokeWidth={1.8} /></span> : <Icon aria-hidden className="size-5" strokeWidth={active ? 2 : 1.6} fill={active && label !== "전문가" ? "currentColor" : "none"} />}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
