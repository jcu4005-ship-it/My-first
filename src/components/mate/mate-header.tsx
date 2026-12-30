import Link from "next/link";
import { Suspense } from "react";

import { LogoInline } from "@/components/brand/logo";
import { ComingSoonHeader } from "@/components/coming-soon/parts";
import { displayName } from "@/config/brand";
import { getCurrentMember } from "@/lib/auth/session";
import { isComingSoon } from "@/lib/site-mode";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { BellIcon } from "./icons";
import { MateTabBar, MateTopNav } from "./mate-nav";

async function Bell() {
  const member = await getCurrentMember().catch(() => null);
  if (!member) return null;
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", member.id).is("read_at", null);
  return <Link href="/me/notifications" aria-label={`알림 ${count ?? 0}개`} className="-mr-[11px] -mt-0.5 flex size-11 items-center justify-center" data-testid="nav-notifications"><BellIcon dot={!!count} /></Link>;
}

/** 메이트 센터 머리글: 로고와 알림. 손님 화면으로 가는 메뉴는 내 소개의 더보기에 있다 */
export function MateHeader() {
  if (isComingSoon()) return <ComingSoonHeader />;
  return (
    <>
      <header className="sticky top-0 z-30 bg-background" data-testid="mate-header">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 whitespace-nowrap">
          <div className="flex items-center gap-10">
            <Link href="/provider" className="flex min-h-11 items-center" aria-label={`${displayName()} 메이트 센터 홈`}><LogoInline /></Link>
            <MateTopNav />
          </div>
          <Suspense fallback={<span className="size-11" />}><Bell /></Suspense>
        </div>
      </header>
      <MateTabBar />
    </>
  );
}
