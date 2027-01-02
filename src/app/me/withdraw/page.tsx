import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireMember } from "@/lib/auth/guards";
import { formatDate } from "@/lib/format";
import { getProviderReservations, isPriceStep } from "@/lib/products/reservations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { undoWithdrawAction } from "./actions";
import { WithdrawForm } from "./withdraw-form";

export const metadata: Metadata = { title: "회원 탈퇴" };
export const instant = false;

export default async function WithdrawPage() {
  const member = await requireMember("/me/withdraw");
  const supabase = await createSupabaseServerClient();
  const [{ data: seller }, { data }] = await Promise.all([supabase.from("provider_profiles").select("status").eq("user_id", member.id).maybeSingle(), supabase.rpc("my_withdrawal")]);
  const leaving = ((data ?? []) as { requested_at: string; due_at: string; remaining: number }[])[0];
  const left = seller ? (await getProviderReservations()).filter((r) => !r.is_past && (r.status === "accepted" || r.status === "awaiting_payment")) : [];
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-16" data-testid="withdraw-page" data-leaving={leaving ? "1" : undefined}>
        <AppBar back={seller ? "/provider/profile" : "/me"} title="회원 탈퇴" />
        {leaving && (
          <section className="mt-2 rounded-2xl bg-notice p-5 text-[16px] text-notice-foreground" data-testid="withdraw-waiting">
            <h2 className="text-[18px]! font-semibold">{left.length > 0 ? "남은 예약을 정리하면 탈퇴됩니다" : "남은 예약이 없습니다"}</h2>
            <p className="mt-2 break-keep">새 예약은 이미 받지 않고 있고, 남은 예약의 고객에게도 알렸습니다. {left.length > 0 ? <>늦어도 <strong>{formatDate(leaving.due_at)}</strong>에는 탈퇴가 끝나고, 그때까지 남은 예약은 취소되어 고객에게 알림이 갑니다.</> : "아래에서 바로 탈퇴를 마칠 수 있습니다. 그대로 두면 다음 날 새벽에 마칩니다."}</p>
            <ActionForm action={undoWithdrawAction} hidden={{}} label="탈퇴 신청 취소하기" done="탈퇴 신청을 취소했습니다" testId="withdraw-undo-form" className="mt-4" buttonClassName="w-full" />
          </section>
        )}
        {left.length > 0 && (
          <section className="pane mt-3 p-5" data-testid="withdraw-remaining">
            <h2 className="text-[18px]! font-semibold">남은 예약 {left.length}건</h2>
            <p className="mt-1 text-[16px] break-keep text-muted-foreground">진행할 수 있는 예약은 행사를 마치고, 어려운 예약은 고객과 이야기한 뒤 사유를 적고 취소해 주세요.</p>
            <ul className="mt-3">
              {left.map((r) => <li key={r.id}><Link href={`/provider/reservations?tab=confirmed#r-${r.id}`} className="row border-t border-border py-3"><span className="min-w-0 flex-1"><span className="block font-semibold!">{formatDate(r.event_day)}</span><span className="block truncate">{r.customer_nickname}님, {r.product_title}</span></span><span className="shrink-0 text-[14px] text-muted-foreground">{isPriceStep(r) ? "금액 확인 중" : r.status === "accepted" ? "확정" : "결제 대기"}</span><Go /></Link></li>)}
            </ul>
            <Link href="/help/contact" className="btn mt-3 w-full" data-testid="withdraw-help">고객센터에 도움 요청하기</Link>
          </section>
        )}
        {!(leaving && left.length > 0) && (
          <>
            <section className="pane mt-3 p-5 flex flex-col gap-3 text-sm leading-relaxed">
              <p className="font-semibold">탈퇴하면 이렇게 처리됩니다</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {left.length > 0 && <li className="font-semibold text-foreground" data-testid="withdraw-steps">확정된 예약이 남아 있어 바로 탈퇴되지 않습니다. 신청하면 새 예약이 바로 막히고 남은 예약의 고객에게 알림이 갑니다. 14일 안에 남은 예약을 정리하면 탈퇴가 끝납니다.</li>}
                <li>이메일·연락처·출생연도·소개 등 개인정보를 삭제하고, 닉네임은 &lsquo;탈퇴회원&rsquo;으로 바뀝니다.</li>
                <li>내가 고객으로 한 예약은 모두 취소되고 메이트에게 알림이 갑니다.{seller ? " 답을 기다리던 요청은 거절되고 내 상품은 모두 보관 처리됩니다." : ""}</li>
                <li>로그인할 수 없게 되며, 같은 이메일로 다시 가입할 수 있습니다.</li>
                <li>거래·예약 기록과 약관 동의 이력은 관련 법령에 따른 보관을 위해 개인을 알 수 없는 형태로 남습니다. 보관 기간은 출시 전 확정됩니다.</li>
              </ul>
            </section>
            <div className="mt-6">
              <WithdrawForm label={left.length > 0 ? "탈퇴 신청하기" : "회원 탈퇴하기"} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
