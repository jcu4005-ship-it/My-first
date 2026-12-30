import Link from "next/link";
import { Suspense } from "react";

import { LogoInline } from "@/components/brand/logo";
import { ComingSoonHeader } from "@/components/coming-soon/parts";
import { UnreadBadge } from "@/components/site-header";
import { displayName } from "@/config/brand";
import { getCurrentMember } from "@/lib/auth/session";
import { isComingSoon } from "@/lib/site-mode";

import { MateTabBar, MateTopNav } from "./mate-nav";

async function Bell() {
  const member = await getCurrentMember().catch(() => null);
  return member && <UnreadBadge userId={member.id} />;
}

/** 메이트 센터 머리글: 손님 메뉴 대신 메이트가 매일 쓰는 다섯 메뉴 */
export function MateHeader() {
  if (isComingSoon()) return <ComingSoonHeader />;
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-background" data-testid="mate-header">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 whitespace-nowrap sm:px-6">
          <div className="flex items-center gap-8">
            <Link href="/provider" className="flex min-h-11 items-center gap-3" aria-label={`${displayName()} 메이트 센터 홈`}><LogoInline /><span className="border-l border-border pl-3 text-[13px] text-muted-foreground">메이트</span></Link>
            <MateTopNav />
          </div>
          <div className="flex items-center gap-1">
            <Suspense fallback={<span className="size-11" />}><Bell /></Suspense>
            <Link href="/" className="inline-flex min-h-11 items-center px-2 text-[14px] text-muted-foreground hover:text-foreground" data-testid="mate-to-customer">손님 화면</Link>
          </div>
        </div>
      </header>
      <MateTabBar />
    </>
  );
}
