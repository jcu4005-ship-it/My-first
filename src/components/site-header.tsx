import Link from "next/link";
import { Mail } from "lucide-react";
import { Suspense } from "react";

import { displayName } from "@/config/brand";
import { LogoInline, LogoSymbol } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ComingSoonHeader } from "@/components/coming-soon/parts";
import { getCurrentMember } from "@/lib/auth/session";
import { isComingSoon } from "@/lib/site-mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { MobileTabBar } from "./mobile-tab-bar";
import { SavesSync } from "./saved";

const iconButton =
  "relative inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-linen";

async function AccountNav() {
  const member = await getCurrentMember().catch(() => null);
  if (!member) {
    return (
      <nav className="flex items-center gap-2 text-sm" aria-label="계정">
        <Link href="/login" className="px-2 py-2 font-semibold text-foreground hover:text-forest">
          로그인
        </Link>
        <Button asChild size="sm" variant="secondary" className="sm:hidden" data-testid="header-mate-apply">
          <Link href="/apply">메이트 지원</Link>
        </Button>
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
      {member.roles.includes("host") && (
        <Link href="/host" className={link} data-testid="nav-host">
          메이트 공간
        </Link>
      )}
      <Link href="/me/bookings" className={link}>
        내 자리
      </Link>
      <UnreadBadge userId={member.id} />
      <SavesSync />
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
      <Mail aria-hidden strokeWidth={1.6} />
      {!!count && (
        <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-clay px-1 text-center text-[10px] leading-4 text-white" data-testid="unread-count">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

const NAV: NavItem[] = [
  { href: "/meetups", label: "둘러보기" },
  { href: "/drops", label: "열리는 원" },
  { href: "/hosts", label: "메이트" },
  { href: "/journal", label: "저널" },
  { href: "/become-a-host", label: "메이트 혜택" },
  { href: "/apply", label: "메이트 지원하기", highlight: true },
];

type NavItem = { href: string; label: string; highlight?: boolean };

function MainNavLinks({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="주요 메뉴" className="hidden items-center gap-7 md:flex">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={
            n.highlight
              ? "rounded-full bg-primary px-4 py-1.5 text-[13.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              : "text-[13.5px] font-medium tracking-[0.02em] text-foreground/75 transition-colors hover:text-foreground"
          }
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

/** 이미 메이트이거나 관리자인 사람에게는 "메이트 혜택·지원하기" 안내를 보여 주지 않습니다(그 사람의 공간은 계정 메뉴에 있어요). */
async function MainNav() {
  const member = await getCurrentMember().catch(() => null);
  const isCreator = Boolean(member && (member.roles.includes("host") || member.roles.includes("admin")));
  return <MainNavLinks items={isCreator ? NAV.filter((n) => n.href !== "/become-a-host" && n.href !== "/apply") : NAV} />;
}

/**
 * 사이트 머리글: 이름 + 큰 메뉴 4개(PC) + 검색·알림 아이콘.
 * 휴대폰에서는 위쪽 메뉴 대신 아래 탭 막대(홈·탐색·메이트·예약·마이)를 씁니다.
 * tabBar=false: 아래쪽에 자체 고정 버튼이 있는 화면(프로그램 상세)에서 탭 막대를 숨김.
 */
export function SiteHeader({ tabBar = true, masthead = false }: { tabBar?: boolean; masthead?: boolean }) {
  if (isComingSoon()) return <ComingSoonHeader />; // 임시 공개 모드: 열려 있지 않은 화면으로 가는 메뉴·로그인 없이
  return (
    <>
      <header className={`sticky top-0 z-30 bg-background/92 backdrop-blur ${masthead ? "" : "border-b border-border/70"}`}>
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-10 whitespace-nowrap">
            <Link href="/" className="flex items-center text-brand" aria-label={`${displayName()} 홈`} data-testid="site-logo">
              {/* 메인은 아래에 큰 제호가 있으므로 심볼만 */}
              {masthead ? <LogoSymbol className="w-6" /> : <LogoInline />}
            </Link>
            <Suspense fallback={<MainNavLinks items={NAV} />}>
              <MainNav />
            </Suspense>
          </div>
          <div className="flex items-center gap-2">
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
