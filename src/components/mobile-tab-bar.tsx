"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "홈", match: (p: string) => p === "/" },
  { href: "/providers", label: "전문가", match: (p: string) => p.startsWith("/products") || p.startsWith("/providers") },
  { href: "/plan", label: "행사 구성", match: (p: string) => p.startsWith("/plan") || p.startsWith("/me/plans") },
  { href: "/me/favorites", label: "저장", match: (p: string) => p.startsWith("/me/favorites") },
  // 내 예약·알림·설정은 마이 안에서 (알림 아이콘은 머리글에도 있어요)
  { href: "/me", label: "마이", match: (p: string) => p === "/me" || (p.startsWith("/me/") && !p.startsWith("/me/favorites") && !p.startsWith("/me/plans")) || p.startsWith("/chat") || p === "/provider" || p.startsWith("/provider/") },
];

/** 휴대폰 전용 아래 탭 막대. 아이콘 없이 글자와 윗선으로 지금 위치를 보여 준다. 실제로 있는 화면으로만 연결합니다. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="주요 메뉴 (모바일)"
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-30 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ href, label, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 items-center justify-center border-t-[3px] text-[15px] tracking-[-0.03em] whitespace-nowrap",
                  active ? "border-[#1b2636] font-extrabold text-foreground" : "border-transparent font-medium text-muted-foreground",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
