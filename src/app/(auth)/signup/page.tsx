import type { Metadata } from "next";
import Link from "next/link";

import { getAppSettings } from "@/lib/settings/queries";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "회원가입" };
// 초대제 여부를 매번 DB에서 읽음
export const instant = false;

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const settings = await getAppSettings();
  // 초대 링크(?invite=코드)로 들어오면 코드 칸을 미리 채움 (형식이 맞을 때만)
  const raw = (await searchParams).invite;
  const invite = typeof raw === "string" && /^[A-Za-z0-9-]{1,20}$/.test(raw) ? raw.toUpperCase() : undefined;
  return (
    <section>
      <h1 className="font-display text-3xl font-bold">회원가입</h1>
      {settings.invite_only && (
        <p className="mt-3 inline-flex rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white" data-testid="beta-badge">
          비공개 베타 · 초대받은 분만 가입할 수 있어요
        </p>
      )}
      <p className="mt-2 text-sm text-muted-foreground">
        이미 계정이 있나요?{" "}
        <Link href="/login" className="underline underline-offset-4">
          로그인
        </Link>
      </p>
      <div className="mt-8">
        <SignUpForm inviteOnly={settings.invite_only} initialInviteCode={invite} />
      </div>
    </section>
  );
}
