import Link from "next/link";
import { Suspense } from "react";

import { LogoInline } from "@/components/brand/logo";
import { SiteHeader } from "@/components/site-header";
import { getCurrentMember } from "@/lib/auth/session";

import { HostNav, HostTabBar } from "./host-nav";

/**
 * 호스트 공간의 틀. 참가자용 화면(둘러보기·내 자리)과 다른 별도의 서비스처럼 보이도록
 * 머리글·메뉴·모바일 하단 탭을 호스트 업무(대시보드·콘텐츠·후기·정산·프로필) 기준으로 따로 구성합니다.
 * 승인된 호스트가 아니면(지원 중인 사람) 참가자용 머리글을 그대로 보여 줍니다.
 */
async function HostChrome() {
  const member = await getCurrentMember().catch(() => null);
  if (!member || member.status !== "active" || !member.roles.includes("host")) return <SiteHeader />;
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-background/92 backdrop-blur" data-testid="host-header">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-4 whitespace-nowrap lg:gap-8">
            <Link href="/host" className="flex items-center gap-3 text-brand" aria-label="호스트 공간 홈">
              <LogoInline />
              <span className="cap rounded-full border border-brand px-2 py-0.5 text-[10.5px] tracking-[0.18em]">HOST</span>
            </Link>
            <HostNav />
          </div>
          <nav aria-label="계정" className="flex items-center gap-3 text-sm whitespace-nowrap">
            {member.roles.includes("admin") && (
              <Link href="/admin" className="hidden text-muted-foreground hover:text-foreground md:inline">
                관리자
              </Link>
            )}
            <Link href="/" className="font-semibold text-foreground hover:text-brand" data-testid="host-to-consumer">
              참가자 화면
            </Link>
          </nav>
        </div>
      </header>
      <HostTabBar />
    </>
  );
}

export function HostShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="h-16 border-b border-border" />}>
        <HostChrome />
      </Suspense>
      {children}
    </>
  );
}
