import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { PhotoTop } from "@/components/layout/photo-top";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { groupCategories, nameOf, type CategoryNode } from "@/lib/categories/tree";
import { formatPrice } from "@/lib/format";
import {
  PROVIDER_STATUS_LABEL,
  getMyApplicationBusiness,
  getMyProviderApplication,
  getMyProviderProfile,
  type ApplicationBusiness,
  type ProviderApplicationRow,
} from "@/lib/providers/queries";

import { ProviderApplicationForm } from "./application-form";

export const metadata: Metadata = { title: "메이트 입점 지원" };
export const instant = false;

const toDefaults = (a: ProviderApplicationRow | null, b: ApplicationBusiness | null): Record<string, string> => a ? {
  category: a.category_slug ?? "", displayName: a.display_name, bio: a.bio, regions: a.regions.join(", "), works: a.work_urls.join(","),
  productTitle: a.product_title, productPrice: a.product_price === null ? "" : String(a.product_price), productPolicy: a.product_policy,
  businessNumber: b?.business_number ?? "", legalName: b?.legal_name ?? "", representativeName: b?.representative_name ?? "", businessAddress: b?.business_address ?? "", documentPath: b?.document_path ?? "", consent: a.consented_at ? "on" : "",
} : {};

export default async function ProviderApplyPage() {
  const member = await requireActiveMember("/provider/apply");
  const profile = await getMyProviderProfile(member.id);
  if (profile?.status === "approved") redirect("/provider");
  const [app, tree, business] = await Promise.all([getMyProviderApplication(member.id), getCategoryTree(), getMyApplicationBusiness()]);
  const pickable = (nodes: CategoryNode[]) => groupCategories(nodes, ["open", "coming_soon"]);
  const editable = !app || app.status === "draft" || app.status === "revision_requested";
  const canReapply = app?.status === "rejected";

  return (
    <>
      <PhotoTop photo="florals" at="78% 60%" title="메이트 입점 지원" sub="입점 비용은 없습니다. 사업자등록증과 작업 사진만 준비해 주세요." />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pt-7 pb-10 sm:px-8" data-testid="provider-apply-page">

        {profile?.status === "suspended" ? (
          <p className="mt-8 bg-notice px-4 py-3 text-sm text-notice-foreground">이용이 제한된 메이트 계정입니다. 운영팀에 문의해 주세요.</p>
        ) : (
          <div className="mt-8 flex flex-col gap-8">
            {app && (
              <section className="border-t border-border pt-5" data-testid="provider-application-status" data-status={app.status}>
                <div className="flex items-center justify-between">
                  <p className="eyebrow text-muted-foreground">내 지원 상태</p>
                  <span className="text-sm font-semibold">{PROVIDER_STATUS_LABEL[app.status]}</span>
                </div>
                {app.status === "revision_requested" && app.review_note && (
                  <p className="mt-4 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-revision-note">
                    <strong>운영팀 수정 요청:</strong> {app.review_note}
                  </p>
                )}
                {app.status === "rejected" && (
                  <p className="mt-4 text-sm text-muted-foreground">
                    {app.review_note ? `반려 사유: ${app.review_note}` : "이번 지원은 반려되었습니다."} 내용을 보완해 새로 지원할 수 있습니다.
                  </p>
                )}
                {(app.status === "submitted" || app.status === "reviewing") && (
                  <p className="mt-4 text-sm text-muted-foreground">심사 중입니다. 심사가 끝나면 바로 알림으로 알려 드리고, 이 화면에도 결과가 나옵니다.</p>
                )}
              </section>
            )}

            {editable || canReapply ? (
              <ProviderApplicationForm userId={member.id} services={pickable(tree.services)} defaults={canReapply ? { ...toDefaults(app, business), consent: "", documentPath: "" } : toDefaults(app, business)} />
            ) : (
              app && (
                <section className="flex flex-col gap-4 text-sm" data-testid="provider-application-summary">
                  <p className="eyebrow text-muted-foreground">제출한 내용</p>
                  <dl className="flex flex-col">
                    {([
                      ["하는 일", [app.category_slug, ...app.service_slugs.filter((s) => s !== app.category_slug)].map((s) => nameOf(tree.services, s)).join(", ")],
                      ["활동 이름", app.display_name],
                      ["활동 지역", app.regions.join(", ")],
                      ["소개", app.bio],
                      ["작업 사진·영상", app.work_urls.length > 0 ? `${app.work_urls.length}개` : ""],
                      ["첫 상품", app.product_title && app.product_price !== null ? `${app.product_title}, ${formatPrice(app.product_price)}부터` : ""],
                      ["사업자 확인", business ? "제출 완료 (운영팀 확인 대기)" : ""],
                    ] as const).filter(([, val]) => val).map(([k, val]) => (
                      <div key={k} className="border-b py-3">
                        <dt className="text-xs text-muted-foreground">{k}</dt>
                        <dd className="mt-1 whitespace-pre-line">{val}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button asChild variant="outline" className="self-start"><Link href="/me">마이페이지로 가기</Link></Button>
                </section>
              )
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
