"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, House, SlidersHorizontal, UserRound, UsersRound } from "lucide-react";

import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "홈", icon: House, match: (p: string) => p === "/" },
  { href: "/providers", label: "메이트", icon: UsersRound, match: (p: string) => p.startsWith("/products") || p.startsWith("/providers") },
  { href: "/plan", label: "예산 구성", icon: SlidersHorizontal, match: (p: string) => p.startsWith("/plan") || p.startsWith("/me/plans") },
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
                  "flex h-[66px] flex-col items-center justify-center gap-1 border-t-[3px] text-[12px] tracking-[-0.02em] whitespace-nowrap text-[#161514] active:bg-[#e6e2da]",
                  active ? "m-strong border-[#161514]" : "border-transparent",
                )}
              >
                <Icon aria-hidden className="size-[22px]" strokeWidth={active ? 2 : 1.5} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
