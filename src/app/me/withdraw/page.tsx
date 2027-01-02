import type { Metadata } from "next";

import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireMember } from "@/lib/auth/guards";

import { WithdrawForm } from "./withdraw-form";

export const metadata: Metadata = { title: "회원 탈퇴" };
export const instant = false;

export default async function WithdrawPage() {
  await requireMember("/me/withdraw");
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-16">
        <AppBar back="/me" title="회원 탈퇴" />
        <section className="pane mt-2 p-5 flex flex-col gap-3 text-sm leading-relaxed">
          <p className="font-semibold">탈퇴하면 이렇게 처리됩니다</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>이메일·연락처·출생연도·소개 등 개인정보를 삭제하고, 닉네임은 &lsquo;탈퇴회원&rsquo;으로 바뀝니다.</li>
            <li>행사 상품 예약은 대기 중인 요청과 앞으로 있을 확정 예약이 모두 취소되고, 상대방(메이트 또는 고객)에게 알림이 갑니다. 메이트라면 내 상품이 모두 보관 처리됩니다.</li>
            <li>로그인할 수 없게 되며, 같은 이메일로 다시 가입할 수 있습니다.</li>
            <li>거래·예약 기록과 약관 동의 이력은 관련 법령에 따른 보관을 위해 개인을 알 수 없는 형태로 남습니다. 보관 기간은 출시 전 확정됩니다.</li>
          </ul>
        </section>
        <div className="mt-6">
          <WithdrawForm />
        </div>
      </main>
    </>
  );
}
