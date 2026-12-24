import type { Metadata } from "next";
import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "공간",
  description: "프로그램이 열리는 공간. 사용 허가가 확인된 공간만 소개합니다.",
};

/*
 * 공간 (준비 중). 제휴·사용 허가가 확정되지 않은 공간은 실제 제휴 공간처럼 보이지 않는다.
 * 공간이 확인되면 이 화면에 소개(위치·사진·수용 인원·가능한 프로그램)를 추가한다.
 */
export default function SpacesPage() {
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-10 pb-20 sm:px-8 sm:pt-16" data-testid="spaces-page">
        <h1 className="font-display text-[32px] leading-[1.35] font-light break-keep text-brand sm:text-[44px]">프로그램이 열리는 공간</h1>
        <p className="mt-5 text-[16px] leading-relaxed break-keep text-muted-foreground">
          프로그램이 열리는 공간을 소개하는 곳이에요. 사용 허가가 확인된 공간만 이곳에 올려요.
        </p>
        <div className="mt-8 border border-dashed border-border px-5 py-8 text-[15px] leading-relaxed break-keep text-muted-foreground" data-testid="spaces-empty">
          지금은 공간을 준비하고 있어요. 소개할 공간이 확인되면 위치, 사진, 수용 인원, 열 수 있는 프로그램과 함께 알려 드려요.
        </div>
        <section className="mt-10" aria-labelledby="space-partner-title">
          <h2 id="space-partner-title" className="font-display text-[22px] leading-[1.4] text-brand">공간을 가지고 계신가요?</h2>
          <p className="mt-2.5 text-[15px] leading-relaxed break-keep text-muted-foreground">
            카페, 바, 공방, 스튜디오처럼 프로그램을 열 수 있는 공간이라면 먼저 이야기를 나눠 보세요. 문의는 로그인 후 1:1 문의로 받아요.
          </p>
          <Link
            href="/help/contact?subject=%5B%EA%B3%B5%EA%B0%84%20%EC%A0%9C%ED%9C%B4%5D%20"
            className="mt-5 flex h-13 items-center justify-center bg-brand text-[16px] font-bold text-white hover:bg-brand/90 sm:max-w-xs"
            data-testid="space-partner-link"
          >
            공간 파트너 문의하기
          </Link>
        </section>
        <p className="mt-10 text-[14px] text-muted-foreground">
          <Link href="/meetups" className="flex min-h-11 w-fit items-center underline underline-offset-4">열려 있는 프로그램 보기</Link>
        </p>
      </main>
      <SiteFooter />
    </Blue>
  );
}
