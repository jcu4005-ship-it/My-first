import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { Suspense } from "react";

import { displayName } from "@/config/brand";
import { LogoInline, LogoSymbol } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ComingSoonHeader } from "@/components/coming-soon/parts";
import { getCurrentMember } from "@/lib/auth/session";
import { TripLink } from "@/components/layout/trip-memory";
import { cn } from "@/lib/utils";
import { isComingSoon } from "@/lib/site-mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { MobileTabBar } from "./mobile-tab-bar";

const iconButton =
  "relative inline-flex size-11 items-center justify-center text-foreground active:bg-[#f6e6ea]/40";

async function AccountNav() {
  const member = await getCurrentMember().catch(() => null);
  if (!member) {
    return (
      <nav className="flex items-center gap-1.5 text-[15px]" aria-label="계정">
        <Link href="/login" className="ulink px-1.5">
          로그인
        </Link>
        <Link href="/join" className="btn px-2! text-[14px]! max-[339px]:hidden! sm:hidden!" data-testid="header-mate-apply">입점 안내 보기</Link>
        <Button asChild variant="outline" className="max-sm:hidden!">
          <Link href="/signup">가입하기</Link>
        </Button>
      </nav>
    );
  }
  const link = "tab hidden! px-2 text-[15px]! md:inline-flex!";
  return (
    <nav className="flex items-center gap-1 text-sm whitespace-nowrap" data-testid="account-nav" aria-label="계정">
      {member.roles.includes("admin") && (
        <Link href="/admin" className={link} data-testid="nav-admin">
          관리자 화면
        </Link>
      )}
      <Link href="/provider" className={link} data-testid="nav-provider">
        메이트 센터
      </Link>
      <Link href="/me/reservations" className={link}>
        내 예약
      </Link>
      <UnreadBadge userId={member.id} />
      <Link href="/me" className={link} data-testid="nav-nickname">
        {member.nickname}
      </Link>
    </nav>
  );
}

async function UnreadBadge({ userId }: { userId: string }) {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  return (
    <Link href="/me/notifications" className={iconButton} aria-label={`알림 ${count ?? 0}개`} data-testid="nav-notifications">
      <Bell aria-hidden className="size-[22px]" strokeWidth={1.7} />
      {!!count && (
        <span className="absolute top-1 right-1 min-w-4 rounded-full bg-[var(--brand)] px-1 text-center text-[11px] leading-4 text-white" data-testid="unread-count">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

const NAV: NavItem[] = [
  { href: "/providers", label: "메이트 찾기" },
  { href: "/plan", label: "예산으로 구성하기" },
  { href: "/help", label: "고객센터" },
  { href: "/join", label: "입점 안내 보기" },
];

type NavItem = { href: string; label: string };

function MainNavLinks({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="주요 메뉴" className="hidden items-center gap-5 lg:flex xl:gap-7">
      {items.map((n) => {
        const A = n.href === "/providers" || n.href === "/plan" ? TripLink : Link;
        return <A key={n.href} href={n.href} className="tab text-[15px]!">{n.label}</A>;
      })}
    </nav>
  );
}

function MainNav() {
  return <MainNavLinks items={NAV} />;
}

/**
 * 사이트 머리글: 이름 + 큰 메뉴 4개(PC) + 검색·알림 아이콘.
 * 휴대폰에서는 위쪽 메뉴 대신 아래 탭 막대(홈·탐색·메이트·예약·마이)를 씁니다.
 * tabBar=false: 아래쪽에 자체 고정 버튼이 있는 화면(프로그램 상세)에서 탭 막대를 숨김.
 * simple(기본): 휴대폰에서 로고와 검색만 둔다 (로그인·알림·입점은 마이에서). pcOnly: 휴대폰에서는 화면이 자기 제목 줄을 쓴다.
 * overlay: 큰 사진 위에 투명하게 얹는다. "light" 는 밝은 사진 위라 글자를 어둡게 둔다. 부모가 relative 여야 한다.
 */
export function SiteHeader({ tabBar = true, masthead = false, overlay = false, simple = true, pcOnly = false, bare = false }: { /** 로고만. 메뉴와 검색이 필요 없는 화면 (관리자 2단계 인증) */ bare?: boolean; tabBar?: boolean; masthead?: boolean; overlay?: boolean | "light"; simple?: boolean; pcOnly?: boolean }) {
  if (isComingSoon()) return <ComingSoonHeader />; // 임시 공개 모드: 열려 있지 않은 화면으로 가는 메뉴·로그인 없이
  return (
    <>
      <header data-overlay={overlay === true || undefined} className={cn(overlay ? "absolute inset-x-0 top-0 z-30" : "sticky top-0 z-30 bg-background", pcOnly && "max-lg:hidden")}>
        <div className={cn("mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3", simple ? "px-5" : "px-4 sm:px-6")}>
          <div className="flex items-center gap-6 whitespace-nowrap">
            <Link href="/" className="flex min-h-11 items-center text-foreground" aria-label={`${displayName()} 홈`} data-testid="site-logo">
              {/* 메인은 아래에 큰 제호가 있으므로 심볼만 */}
              {masthead ? <LogoSymbol className="w-6" /> : <LogoInline />}
            </Link>
            {!bare && <Suspense fallback={<MainNavLinks items={NAV} />}>
              <MainNav />
            </Suspense>}
          </div>
          <div className="flex items-center gap-1">
            {!bare && <TripLink href="/products" className={cn(iconButton, simple ? "max-lg:-mr-2.5" : "hidden min-[360px]:inline-flex")} aria-label="상품 검색">{simple ? <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg> : <Search aria-hidden className="size-5" strokeWidth={1.7} />}</TripLink>}
            <div className={simple ? "max-lg:hidden" : undefined}>
              <Suspense fallback={<div className="h-10 w-10" />}>
                <AccountNav />
              </Suspense>
            </div>
          </div>
        </div>
      </header>
      {tabBar && <MobileTabBar />}
    </>
  );
}
