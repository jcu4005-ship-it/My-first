import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { KakaoButton } from "@/components/auth/kakao-button";
import { NaverButton } from "@/components/auth/naver-button";
import { naverLoginEnabled } from "@/lib/auth/naver";
import { Blue } from "@/components/layout/blue";
import { brand } from "@/config/brand";
import { kakaoLoginEnabled } from "@/lib/auth/social";
import { getCurrentUser } from "@/lib/auth/session";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const APPLY_PATH = "/become-a-host/apply";

export const metadata: Metadata = {
  title: "메이트 지원",
  description: "아직 구체적인 프로그램이 없어도 괜찮습니다. 3분이면 지원할 수 있어요.",
};

export const instant = false;

/** 메이트 지원은 로그인한 회원이 한 곳(/become-a-host/apply)에서 합니다. 이 주소는 안내용 입구예요. */
export default async function CreatorApplyPage() {
  if (await getCurrentUser()) redirect(APPLY_PATH);
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-10 pb-24 sm:px-8 sm:pt-16" data-testid="creator-apply">
        <p className="cap-kr text-[13px] font-semibold text-brand">— 창립 메이트 모집</p>
        <h1 className="font-display mt-3 text-[34px] leading-[1.25] font-light break-keep sm:text-[48px]">당신의 가능성을 발견합니다.</h1>
        <p className="mt-6 leading-relaxed text-muted-foreground">
          {brand.name}는 자신만의 경험과 관점을 가진 사람을 찾습니다.
          <br />
          <br />
          아직 구체적인 프로그램이 없어도 괜찮습니다. 당신이 가진 가능성을 함께 발견해 보세요.
        </p>
        <div className="mt-8" data-testid="mate-benefits">
          <p className="cap-kr text-[12px] font-semibold tracking-wide text-brand">메이트가 되면</p>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="메이트 혜택">
            {["첫 프로그램 무료 운영", "프로필 촬영", "공동 기획", "브랜딩"].map((b) => (
              <li key={b} className="rounded-full border border-primary bg-white px-5 py-2.5 text-[15px] font-semibold tracking-tight text-primary shadow-[0_1px_0_rgba(25,59,99,0.12)]">
                {b}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">지원 비용 없음 · 첫 프로그램은 참가비 없이 운영해요. 지원 뒤 운영팀과 대화를 거쳐 선정해요.</p>
        </div>
        <p className="mt-6 text-sm text-muted-foreground">작성은 3분이면 끝나요.</p>
        <div className="mt-10 flex max-w-sm flex-col gap-3" data-testid="apply-entry">
          {kakaoLoginEnabled() && <KakaoButton next={APPLY_PATH} label="카카오로 시작하고 지원하기" />}
          {naverLoginEnabled() && <NaverButton next={APPLY_PATH} label="네이버로 시작하고 지원하기" />}
          <Link
            href={`/signup?next=${encodeURIComponent(APPLY_PATH)}`}
            className="flex h-12 items-center justify-center bg-primary text-[15px] font-semibold text-primary-foreground"
            data-testid="apply-signup"
          >
            {kakaoLoginEnabled() || naverLoginEnabled() ? "이메일로 가입하고 지원하기" : "회원가입하고 지원하기"}
          </Link>
          <p className="text-sm text-muted-foreground">
            이미 회원이세요?{" "}
            <Link href={`/login?next=${encodeURIComponent(APPLY_PATH)}`} className="underline underline-offset-4" data-testid="apply-login">
              로그인하고 지원하기
            </Link>
          </p>
          <p className="text-xs text-muted-foreground">가입한 모든 분은 먼저 참가자예요. 메이트 지원은 가입한 뒤에 하고, 운영팀이 확인하면 메이트 기능이 열려요.</p>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
