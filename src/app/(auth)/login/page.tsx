import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Bell, CircleHelp, Store } from "lucide-react";

import { KakaoButton } from "@/components/auth/kakao-button";
import { NaverButton } from "@/components/auth/naver-button";
import { naverLoginEnabled } from "@/lib/auth/naver";
import { kakaoLoginEnabled } from "@/lib/auth/social";
import { safeNextPath } from "@/lib/safe-redirect";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next, "");
  return (
    <section>
      <h1 className="text-3xl font-bold">로그인</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        처음이신가요?{" "}
        <Link href="/signup" className="ulink ml-1">
          회원가입
        </Link>
      </p>
      {(kakaoLoginEnabled() || naverLoginEnabled()) && (
        <div className="mt-8 flex flex-col gap-2">
          {kakaoLoginEnabled() && <KakaoButton next={next} />}
          {naverLoginEnabled() && <NaverButton next={next} />}
          <p className="mt-4 text-center text-xs text-muted-foreground">또는 이메일로 로그인</p>
        </div>
      )}
      <div className="mt-8">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
      <p className="mt-4 text-[15px]">
        <Link href="/forgot-password" className="ulink">
          비밀번호를 잊으셨나요?
        </Link>
      </p>
      <nav aria-label="로그인 없이 보기" className="icon-menu mt-6" data-testid="guest-menu">
        {([["/me/notifications", Bell, "알림 보기", "butter", "로그인 필요"], ["/join", Store, "메이트 입점 안내", "sage"], ["/help", CircleHelp, "고객센터", "sky"]] as const).map(([href, Icon, label, hue, sub]) => (
          <Link key={href} href={href} data-hue={hue}><span aria-hidden className="bub"><Icon className="size-7" strokeWidth={1.6} /></span>{label}{sub && <span className="text-[14px] font-normal">{sub}</span>}</Link>
        ))}
      </nav>
    </section>
  );
}
