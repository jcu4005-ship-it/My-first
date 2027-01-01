import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { MatePage } from "@/components/mate/mate-page";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { requireActiveMember } from "@/lib/auth/guards";
import { getMyTeamInvites } from "@/lib/products/teams";

import { removeTeamMemberAction, respondTeamInviteAction } from "./actions";

export const metadata: Metadata = { title: "팀 상품" };
export const instant = false;

export default async function ProviderTeamPage() {
  await requireActiveMember("/provider/team");
  const items = await getMyTeamInvites();
  const first = items.find((t) => t.status === "invited")?.id;
  return (
    <MatePage testId="provider-team-page" className="px-5 pt-[11px]">
        <h1>팀 상품</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">다른 메이트의 상품에 함께 참여합니다. 예약과 일정은 대표 메이트가 관리합니다.</p>
        {items.length === 0 ? <div className="mt-5"><EmptyPhoto photo="banquet" at="50% 48%" title="받은 초대가 없습니다" /></div> : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((t) => (
              <li key={t.id} className="border-t border-border pt-6 pb-4" data-testid="team-invite" data-status={t.status}>
                <h2>{t.product_title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">대표 메이트 {t.lead_name}{t.role_note ? ` · 맡는 일: ${t.role_note}` : ""}</p>
                <Link href={`/providers/${t.lead_slug}`} className="btn m-btn mt-3">대표 메이트 소개 보기</Link>
                {t.status === "invited" ? (
                  <>
                    <p className="mt-2 text-sm">수락하면 상품에 내 이름과 프로필이 보입니다. 팀 안의 금액 배분은 대표 메이트와 직접 정해 주세요.</p>
                    <div className="mt-4 flex items-start gap-2">
                      <ActionForm action={respondTeamInviteAction} hidden={{ id: t.id, accept: "1" }} label="수락하기" variant={t.id === first ? "default" : "outline"} testId="team-accept-form" className="flex-1 basis-0" />
                      <ActionForm action={respondTeamInviteAction} hidden={{ id: t.id, accept: "0" }} label="거절하기" variant="danger" testId="team-decline-form" className="flex-1 basis-0" />
                    </div>
                  </>
                ) : <ActionForm action={removeTeamMemberAction} hidden={{ id: t.id }} label="팀에서 나가기" variant="danger" confirmText="이 팀 상품에서 나갈까요?" testId="team-leave-form" className="mt-3" />}
              </li>
            ))}
          </ul>
        )}
    </MatePage>
  );
}
