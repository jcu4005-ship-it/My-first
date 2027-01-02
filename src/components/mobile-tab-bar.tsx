"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { tripHref, useSavedTrip } from "@/lib/trip-memory";
import { cn } from "@/lib/utils";

/** 아이콘 선은 기준 견본(docs/design/home) 그대로 */
const ICON = {
  home: <path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6" />,
  mate: <><circle cx="9" cy="8" r="4" /><path d="M2 21c0-5 3-7 7-7s7 2 7 7M16 4a4 4 0 010 8M18 14c3 1 4 3 4 7" /></>,
  plan: <path d="M4 7h16M4 12h16M4 17h16M9 5v4M15 10v4M8 15v4" />,
  saved: <path d="M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z" />,
  me: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 4-7 8-7s8 2 8 7" /></>,
};
const TABS = [
  { href: "/", label: "홈", icon: ICON.home, match: (p: string) => p === "/" || p.startsWith("/events/") },
  { href: "/providers", label: "메이트", icon: ICON.mate, match: (p: string) => p.startsWith("/products") || p.startsWith("/providers") },
  { href: "/plan", label: "예산 구성", icon: ICON.plan, match: (p: string) => p.startsWith("/plan") || p.startsWith("/me/plans") },
  { href: "/me/favorites", label: "저장", icon: ICON.saved, match: (p: string) => p.startsWith("/me/favorites") || p.startsWith("/me/compare") },
  // 내 예약·알림·설정은 마이 안에서 (알림 아이콘은 머리글에도 있습니다)
  { href: "/me", label: "마이", icon: ICON.me, match: (p: string) => p === "/me" || (p.startsWith("/me/") && !p.startsWith("/me/favorites") && !p.startsWith("/me/compare") && !p.startsWith("/me/plans")) || p.startsWith("/help") || p.startsWith("/chat") || p === "/provider" || p.startsWith("/provider/") },
];

/** 휴대폰 전용 아래 탭 막대. 실제로 있는 화면으로만 연결합니다. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/", trip = useSavedTrip();
  return (
    <nav
      aria-label="주요 메뉴 (모바일)"
      data-tabbar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#ece2df] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid grid-cols-5">
        {TABS.map(({ href, label, icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href === "/providers" || href === "/plan" ? tripHref(href, trip) : href} // 고른 날짜와 지역을 들고 간다 (L1)
                aria-current={active ? "page" : undefined}
                className={cn("flex h-[71px] flex-col items-center justify-center gap-[3px] text-[13px] leading-[1.55] tracking-[-0.03em] whitespace-nowrap active:bg-[#f6e6ea]", active ? "m-strong text-[var(--brand)]!" : "text-[#5a5752]")}
              >
                <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={active ? 2.1 : 1.6} strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
