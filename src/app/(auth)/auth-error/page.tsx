import type { Metadata } from "next";
import Link from "next/link";

import { ResendMail } from "../resend-mail";

export const metadata: Metadata = { title: "인증 링크 오류" };

export const instant = false;

export default async function AuthErrorPage({ searchParams }: PageProps<"/auth-error">) {
  const { type } = await searchParams; // 메일 링크에서 온 경우에만 들어 있다 (카카오 로그인 오류에는 없음)
  return (
    <section>
      <h1 className="text-3xl font-bold">링크를 확인할 수 없습니다</h1>
      <p className="mt-4 leading-relaxed text-muted-foreground">
        링크가 만료되었거나 이미 사용되었을 수 있습니다. 다시 요청해 주세요.
      </p>
      {(type === "signup" || type === "recovery") && <ResendMail type={type} />}
      <div className="mt-8 flex gap-4 text-[16px]">
        <Link href="/login" className="ulink">로그인</Link>
        <Link href="/forgot-password" className="ulink">비밀번호 재설정</Link>
      </div>
    </section>
  );
}
