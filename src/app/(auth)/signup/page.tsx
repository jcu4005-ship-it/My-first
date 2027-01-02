import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, MessagesSquare, SlidersHorizontal } from "lucide-react";

import { KakaoButton } from "@/components/auth/kakao-button";
import { NaverButton } from "@/components/auth/naver-button";
import { naverLoginEnabled } from "@/lib/auth/naver";
import { cleanInvite, kakaoLoginEnabled } from "@/lib/auth/social";
import { safeNextPath } from "@/lib/safe-redirect";
import { getAppSettings } from "@/lib/settings/queries";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "회원가입" };
// 초대제 여부를 매번 DB에서 읽음
export const instant = false;

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const settings = await getAppSettings();
  // 초대 링크(?invite=코드)로 들어오면 코드 칸을 미리 채움 (형식이 맞을 때만)
  const params = await searchParams;
  const invite = cleanInvite(params.invite) || undefined;
  const next = safeNextPath(params.next, "");
  return (
    <section>
      <h1 className="text-3xl font-bold">회원가입</h1>
      {settings.invite_only && (
        <p className="mt-3 inline-flex rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[14px] font-semibold text-[var(--brand-deep)]" data-testid="beta-badge">
          비공개 베타 · 초대받은 분만 가입할 수 있습니다
        </p>
      )}
      <p className="mt-2 text-[16px] text-muted-foreground">
        이미 계정이 있나요?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="ulink ml-1">
          로그인
        </Link>
      </p>
      <ul className="mt-5 grid grid-cols-3 gap-2" aria-label="가입하면 할 수 있는 일">
        {([[CalendarCheck, "날짜 보고 예약\u00a0요청", "rose"], [SlidersHorizontal, "예산 맞춤 구성", "butter"], [MessagesSquare, "메이트와 대화", "sky"]] as const).map(([Icon, text, hue]) => (
          <li key={text} data-hue={hue} className="hue flex flex-col items-center gap-1.5 rounded-2xl px-1.5 py-3.5 text-center text-[14px] leading-[1.35] font-semibold! break-keep"><Icon aria-hidden className="size-7" strokeWidth={1.6} />{text}</li>
        ))}
      </ul>
      {(kakaoLoginEnabled() || naverLoginEnabled()) && (
        <div className="mt-8 flex flex-col gap-2" data-testid="kakao-signup">
          {kakaoLoginEnabled() && <KakaoButton invite={invite} next={next} label="카카오로 3초 만에 시작하기" />}
          {naverLoginEnabled() && <NaverButton invite={invite} next={next} label="네이버로 3초 만에 시작하기" />}
          <p className="mt-1 text-center text-xs text-muted-foreground">가입 뒤 닉네임과 약관 동의를 한 번 확인합니다.</p>
          <p className="mt-4 text-center text-xs text-muted-foreground">또는 이메일로 가입</p>
        </div>
      )}
      <div className="mt-8">
        <SignUpForm inviteOnly={settings.invite_only} initialInviteCode={invite} next={next} />
      </div>
    </section>
  );
}
