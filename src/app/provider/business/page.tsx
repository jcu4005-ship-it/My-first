import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { getMyApplicationBusiness, getMyBusinessStatus, getMyProviderApplication, getMyProviderProfile } from "@/lib/providers/queries";
import { formatDateTime } from "@/lib/format";

import { BusinessChangeForm } from "./change-form";

export const metadata: Metadata = { title: "사업자 정보 변경" };
export const instant = false;

export default async function ProviderBusinessPage() {
  const member = await requireActiveMember("/provider/business");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [current, app] = await Promise.all([getMyBusinessStatus(), getMyProviderApplication(member.id)]);
  const change = app?.kind === "business_change" && ["submitted", "reviewing", "revision_requested"].includes(app.status) ? app : null;
  const draft = change?.status === "revision_requested" ? await getMyApplicationBusiness() : null;
  const defaults: Record<string, string> = draft
    ? {
        businessType: draft.business_type ?? "", businessNumber: draft.business_number ?? "", legalName: draft.legal_name,
        representativeName: draft.representative_name, businessAddress: draft.business_address, businessRegion: draft.business_region ?? "",
        businessItem: draft.business_item, documentPath: "",
      }
    : {};
  const canEdit = profile.status === "approved" && (!change || change.status === "revision_requested");

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-business-page">
        <h1 className="font-display text-3xl font-medium sm:text-4xl">사업자 정보</h1>
        {current ? (
          <section className="mt-8 border p-5" data-testid="provider-business-current">
            <p className="font-semibold">사업자 확인 완료 (운영팀 수동 확인)</p>
            <dl className="mt-3 grid gap-1 text-sm text-muted-foreground">
              <div>유형: {BUSINESS_TYPE_LABEL[current.business_type]}</div>
              <div>상호: {current.legal_name}</div>
              <div>사업자등록번호: {current.masked_number}</div>
              <div>지역: {current.business_region}</div>
              <div>확인일: {formatDateTime(current.verified_at)}</div>
            </dl>
          </section>
        ) : (
          <p className="mt-8 text-sm text-muted-foreground">아직 확인된 사업자 정보가 없어요.</p>
        )}

        {change && (
          <section className="mt-6 border p-5" data-testid="provider-business-change-status" data-status={change.status}>
            {change.status === "revision_requested" ? (
              <p className="bg-notice px-4 py-3 text-sm text-notice-foreground">
                <strong>운영팀 수정 요청:</strong> {change.review_note}
              </p>
            ) : (
              <p className="text-sm">변경 신청을 심사 중이에요. 결과가 나올 때까지 새 판매는 멈춰 있어요. 이미 확정된 예약은 그대로예요.</p>
            )}
          </section>
        )}

        {canEdit ? (
          <div className="mt-8">
            <BusinessChangeForm userId={member.id} defaults={defaults} />
          </div>
        ) : null}
        <Button asChild variant="outline" className="mt-8"><Link href="/provider">전문가 공간으로</Link></Button>
      </main>
      <SiteFooter />
    </>
  );
}
