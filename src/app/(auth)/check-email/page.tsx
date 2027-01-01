import type { Metadata } from "next";
import Link from "next/link";

import { ResendMail } from "../resend-mail";

export const metadata: Metadata = { title: "메일을 확인해 주세요" };

export const instant = false;

export default async function CheckEmailPage({ searchParams }: PageProps<"/check-email">) {
  const { type } = await searchParams;
  return (
    <section data-testid="check-email">
      <h1 className="text-3xl font-bold">메일을 확인해 주세요</h1>
      <p className="mt-4 leading-relaxed text-muted-foreground">
        입력하신 주소로 안내 메일을 보냈습니다. 메일의 링크를 눌러 다음 단계를 진행해 주세요.
        메일이 보이지 않으면 스팸함을 확인해 주세요.
      </p>
      <ResendMail type={type === "recovery" ? "recovery" : "signup"} />
      <p className="mt-8 text-[16px]">
        <Link href="/login" className="ulink">
          로그인하러 가기
        </Link>
      </p>
    </section>
  );
}
