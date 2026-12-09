import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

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
      <h1 className="font-display text-3xl font-bold">로그인</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        처음이신가요?{" "}
        <Link href="/signup" className="underline underline-offset-4">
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
      <p className="mt-6 text-sm">
        <Link href="/forgot-password" className="text-muted-foreground underline underline-offset-4">
          비밀번호를 잊으셨나요?
        </Link>
      </p>
    </section>
  );
}
