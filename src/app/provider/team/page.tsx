import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getMyTeamInvites } from "@/lib/products/teams";

import { removeTeamMemberAction, respondTeamInviteAction } from "./actions";

export const metadata: Metadata = { title: "팀 상품" };
export const instant = false;

export default async function ProviderTeamPage() {
  await requireActiveMember("/provider/team");
  const items = await getMyTeamInvites();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-team-page">
        <Link href="/provider" className="text-sm text-muted-foreground">← 전문가 홈</Link>
        <h1 className="mt-4 font-display">팀 상품</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">다른 전문가의 상품에 구성원으로 참여해요. 예약과 일정은 상품을 등록한 대표 전문가가 관리해요. 내가 상품을 만들고 초대하려면 내 상품의 관리 화면에서 할 수 있어요.</p>
        {items.length === 0 ? <p className="mt-8 border border-dashed p-8 text-center text-sm text-muted-foreground">받은 초대나 참여 중인 팀 상품이 없어요.</p> : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((t) => (
              <li key={t.id} className="rounded-xl border bg-white p-4" data-testid="team-invite" data-status={t.status}>
                <p className="font-semibold">{t.product_title}</p>
                <p className="mt-1 text-sm text-muted-foreground">대표 전문가 <Link href={`/providers/${t.lead_slug}`} className="underline underline-offset-4">{t.lead_name}</Link>{t.role_note ? ` · 맡는 일: ${t.role_note}` : ""}</p>
                {t.status === "invited" ? (
                  <>
                    <p className="mt-2 text-sm">수락하면 상품에 내 이름과 프로필이 보여요. 팀 안의 금액 배분은 대표 전문가와 직접 정해 주세요.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <ActionForm action={respondTeamInviteAction} hidden={{ id: t.id, accept: "1" }} label="수락" variant="default" testId="team-accept-form" />
                      <ActionForm action={respondTeamInviteAction} hidden={{ id: t.id, accept: "0" }} label="거절" testId="team-decline-form" />
                    </div>
                  </>
                ) : <ActionForm action={removeTeamMemberAction} hidden={{ id: t.id }} label="팀에서 나가기" confirmText="이 팀 상품에서 나갈까요?" testId="team-leave-form" className="mt-3" />}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
