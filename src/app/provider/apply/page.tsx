import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { groupCategories, nameOf, type CategoryNode } from "@/lib/categories/tree";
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

function toDefaults(a: ProviderApplicationRow | null, b: ApplicationBusiness | null): Record<string, string> {
  if (!a) return { events: "wedding" };
  return {
    businessType: b?.business_type ?? "", businessNumber: b?.business_number ?? "", legalName: b?.legal_name ?? "",
    representativeName: b?.representative_name ?? "", businessAddress: b?.business_address ?? "", businessRegion: b?.business_region ?? "",
    businessItem: b?.business_item ?? "", documentPath: b?.document_path ?? "",
    category: a.category_slug ?? "", services: a.service_slugs.filter((s) => s !== a.category_slug).join(","), events: a.event_slugs.join(","), displayName: a.display_name, headline: a.headline, bio: a.bio, career: a.career,
    regions: a.regions.join(", "), styleTags: a.style_tags.join(", "), portfolioUrl: a.portfolio_url ?? "", videoUrl: a.video_url ?? "",
    instagram: a.instagram_handle ?? "", serviceIntro: a.service_intro, consent: a.consented_at ? "on" : "",
  };
}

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
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-apply-page">
        <h1>메이트 입점 지원</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          입점 비용은 없어요. 진행, 촬영, 공연, 스타일링, 공간까지 행사를 만드는 메이트를 모시고 있어요. 운영팀이 사업자등록증과 작품·경력을 확인한 뒤 결과를 알려 드려요.
        </p>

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
                    {app.review_note ? `반려 사유: ${app.review_note}` : "이번 지원은 반려되었어요."} 내용을 보완해 새로 지원할 수 있어요.
                  </p>
                )}
                {(app.status === "submitted" || app.status === "reviewing") && (
                  <p className="mt-4 text-sm text-muted-foreground">심사 중이에요. 결과는 알림과 이 화면에서 확인할 수 있어요.</p>
                )}
              </section>
            )}

            {editable || canReapply ? (
              <ProviderApplicationForm userId={member.id} services={pickable(tree.services)} events={pickable(tree.events)} defaults={canReapply ? { ...toDefaults(app, business), consent: "", documentPath: "" } : toDefaults(app, business)} />
            ) : (
              app && (
                <section className="flex flex-col gap-4 text-sm" data-testid="provider-application-summary">
                  <p className="eyebrow text-muted-foreground">제출한 내용</p>
                  <dl className="flex flex-col">
                    {([
                      ["지원 직군", [app.category_slug, ...app.service_slugs.filter((s) => s !== app.category_slug)].map((s) => nameOf(tree.services, s)).join(", ")],
                      ["활동 행사", app.event_slugs.map((s) => nameOf(tree.events, s)).join(", ")],
                      ["활동 이름", app.display_name],
                      ["한 줄 소개", app.headline],
                      ["자기소개", app.bio],
                      ["경력", app.career],
                      ["제공 서비스", app.service_intro],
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
