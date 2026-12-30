import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { Suspense } from "react";

import { displayName } from "@/config/brand";
import { LogoInline, LogoSymbol } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ComingSoonHeader } from "@/components/coming-soon/parts";
import { getCurrentMember } from "@/lib/auth/session";
import { isComingSoon } from "@/lib/site-mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { MobileTabBar } from "./mobile-tab-bar";

const iconButton =
  "relative inline-flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-linen";

async function AccountNav() {
  const member = await getCurrentMember().catch(() => null);
  if (!member) {
    return (
      <nav className="flex items-center gap-2 text-sm" aria-label="계정">
        <Link href="/login" className="inline-flex min-h-11 items-center px-2 font-semibold text-foreground hover:text-forest">
          로그인
        </Link>
        <Link href="/provider/apply" className="inline-flex min-h-11 items-center px-2 font-semibold sm:hidden" data-testid="header-mate-apply">메이트 입점</Link>
        <Button asChild size="sm" className="hidden sm:inline-flex">
          <Link href="/signup">가입하기</Link>
        </Button>
      </nav>
    );
  }
  const link = "hidden px-2 py-2 text-muted-foreground hover:text-foreground md:inline";
  return (
    <nav className="flex items-center gap-1 text-sm whitespace-nowrap" data-testid="account-nav" aria-label="계정">
      {member.roles.includes("admin") && (
        <Link href="/admin" className={link} data-testid="nav-admin">
          관리자 화면
        </Link>
      )}
      <Link href="/provider" className={link} data-testid="nav-provider">
        메이트 공간
      </Link>
      <Link href="/me/reservations" className={link}>
        내 예약
      </Link>
      <UnreadBadge userId={member.id} />
      <Link href="/me" className="hidden max-w-28 truncate px-2 py-2 font-medium md:inline" data-testid="nav-nickname">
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
        <span className="absolute top-1 right-1 min-w-4 bg-foreground px-1 text-center text-[11px] leading-4 text-background" data-testid="unread-count">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

const NAV: NavItem[] = [
  { href: "/providers", label: "메이트 찾기" },
  { href: "/plan", label: "예산으로 구성" },
  { href: "/products", label: "행사 상품" },
  { href: "/help", label: "고객센터" },
  { href: "/provider/apply", label: "메이트 입점", highlight: true },
];

type NavItem = { href: string; label: string; highlight?: boolean };

function MainNavLinks({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="주요 메뉴" className="hidden items-center gap-5 lg:flex xl:gap-7">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={
            n.highlight
              ? "text-[15px] font-semibold text-foreground hover:underline hover:underline-offset-[6px]"
              : "text-[15px] font-medium text-foreground hover:underline hover:decoration-2 hover:underline-offset-[6px]"
          }
        >
          {n.label}
        </Link>
      ))}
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
 * overlay: 큰 사진 위에 투명하게 얹는다. "light" 는 밝은 사진 위라 글자를 어둡게 둔다. 부모가 relative 여야 한다.
 */
export function SiteHeader({ tabBar = true, masthead = false, overlay = false }: { tabBar?: boolean; masthead?: boolean; overlay?: boolean | "light" }) {
  if (isComingSoon()) return <ComingSoonHeader />; // 임시 공개 모드: 열려 있지 않은 화면으로 가는 메뉴·로그인 없이
  return (
    <>
      <header data-overlay={overlay === true || undefined} className={overlay ? "absolute inset-x-0 top-0 z-30" : "sticky top-0 z-30 bg-background"}>
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-6 whitespace-nowrap">
            <Link href="/" className="flex min-h-11 items-center text-foreground" aria-label={`${displayName()} 홈`} data-testid="site-logo">
              {/* 메인은 아래에 큰 제호가 있으므로 심볼만 */}
              {masthead ? <LogoSymbol className="w-6" /> : <LogoInline />}
            </Link>
            <Suspense fallback={<MainNavLinks items={NAV} />}>
              <MainNav />
            </Suspense>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/products" className={iconButton + " hidden min-[360px]:inline-flex"} aria-label="상품 검색"><Search aria-hidden className="size-5" strokeWidth={1.7} /></Link>
            <Suspense fallback={<div className="h-10 w-10" />}>
              <AccountNav />
            </Suspense>
          </div>
        </div>
      </header>
      {tabBar && <MobileTabBar />}
    </>
  );
}
