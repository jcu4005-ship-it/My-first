import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { KakaoButton } from "@/components/auth/kakao-button";
import { NaverButton } from "@/components/auth/naver-button";
import { Go } from "@/components/ui/go";
import { naverLoginEnabled } from "@/lib/auth/naver";
import { kakaoLoginEnabled } from "@/lib/auth/social";
import { safeNextPath } from "@/lib/safe-redirect";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };
export const instant = false;

/** 어디에서 왔는지에 따라 한 줄 안내. 정해 둔 주소와만 견주고, 받은 주소는 화면에 적지 않는다 (I3) */
const WHY: [RegExp, string][] = [
  [/^\/me\/(favorites|compare)(\?|$)/, "로그인하면 마음에 든 메이트를 모아 볼 수 있습니다."],
  [/^\/me\/plans(\/|\?|$)|^\/plan(\?|$)/, "로그인하면 행사 구성을 저장할 수 있습니다."],
  [/^\/me(\/reservations)?(\/|\?|$)/, "로그인하면 내 예약을 볼 수 있습니다."],
  [/^\/products\//, "로그인하면 날짜를 골라 예약을 요청할 수 있습니다."],
  [/^\/provider\/apply(\/|\?|$)/, "로그인하면 입점 신청을 이어서 할 수 있습니다."],
  [/^\/provider(\/|\?|$)/, "로그인하면 메이트 센터를 쓸 수 있습니다."],
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next, "");
  const why = WHY.find(([path]) => path.test(next))?.[1];
  return (
    <section>
      <h1 className="text-3xl font-bold">로그인</h1>
      {why && <p className="mt-2 text-[18px] break-keep" data-testid="login-why">{why}</p>}
      <p className="mt-2 text-[16px] text-muted-foreground">
        처음이신가요?{" "}
        <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="ulink ml-1">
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
      <p className="mt-4 text-[16px]">
        <Link href="/forgot-password" className="ulink">
          비밀번호를 잊으셨나요?
        </Link>
      </p>
      <nav aria-label="로그인 없이 보기" className="mt-8 border-t border-foreground" data-testid="guest-menu">
        {([["/join", "메이트 입점 안내"], ["/help", "고객센터"]] as const).map(([href, label]) => <Link key={href} href={href} className="row border-b border-border">{label}<Go /></Link>)}
      </nav>
    </section>
  );
}
