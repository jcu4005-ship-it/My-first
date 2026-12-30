import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { MateHeader } from "@/components/mate/mate-header";
import { MoreMenu } from "@/components/mate/more-menu";
import { Photo } from "@/components/media/photo";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { groupCategories, nameOf } from "@/lib/categories/tree";
import { formatDateTime } from "@/lib/format";
import { getMyBookingCapacity } from "@/lib/products/queries";
import { VERIFICATION_LABEL, getMyBusinessStatus, getMyProviderProfile, listMyPortfolio } from "@/lib/providers/queries";
import { publicImageUrl, workPhotoPath } from "@/lib/storage/images";

import { CapacityForm } from "../capacity-form";
import { EventTypesForm } from "../event-types-form";
import { deleteWorkAction } from "./actions";
import { MateProfileForm, WorkLinkForm } from "./profile-form";
import { WorkPhotoUpload } from "./work-photos";

export const metadata: Metadata = { title: "내 소개" };
export const instant = false;

const MAX_WORKS = 40; // DB 함수의 제한과 같다

/** 내 소개: 고객이 보는 소개와 작업 사진, 예약 수·행사·사업자 확인 */
export default async function MateProfilePage() {
  const member = await requireActiveMember("/provider/profile");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [tree, portfolio, business, mine, capacity] = await Promise.all([getCategoryTree(), listMyPortfolio(member.id), getMyBusinessStatus(), getMyProviderCategories(), getMyBookingCapacity()]);
  const works = portfolio.map((p) => ({ ...p, src: publicImageUrl("product-photos", workPhotoPath(p.url)) }));
  const photos = works.filter((w) => w.src), links = works.filter((w) => !w.src);
  const editable = profile.status === "approved";

  return (
    <>
      <MateHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pt-8 pb-14 sm:px-6 lg:pt-12" data-testid="mate-profile-page">
        <section data-testid="provider-profile-summary">
          <div className="flex items-start justify-between gap-3">
            <h1>{profile.display_name}</h1>
            <MoreMenu items={[{ label: "손님 화면으로 가기", href: "/" }, { label: "행사 참여 요청", href: "/provider/events" }, { label: "팀 상품", href: "/provider/team" }, { label: "받은 후기", href: "/provider/reviews" }, { label: "신고 내역", href: "/me/disputes" }, { label: "운영팀에 문의", href: "/me/support" }, { label: "마이페이지", href: "/me" }]} />
          </div>
          <p className="mt-1 text-[15px] text-muted-foreground">{nameOf(tree.services, profile.category_slug)} · {VERIFICATION_LABEL[profile.verification_level] ?? profile.verification_level}</p>
          {editable && <Link href={`/providers/${profile.slug}`} className="mt-1 inline-flex min-h-11 items-center text-[15px] underline underline-offset-4" data-testid="mate-preview">고객에게 보이는 화면</Link>}
        </section>
        {!editable && <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground">활동이 일시 중지된 동안에는 소개를 고칠 수 없어요.</p>}

        <section id="work" className="mt-10 scroll-mt-20" data-testid="mate-work">
          <h2>작업 사진</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">고객이 메이트를 누르면 가장 먼저 보는 포트폴리오예요. 첫 번째 사진이 가장 위에 나와요.</p>
          {editable && <WorkPhotoUpload userId={member.id} room={MAX_WORKS - portfolio.length} />}
          {photos.length > 0 && (
            <ul className="mt-5 grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-3" data-testid="work-photo-list">
              {photos.map((w, i) => <li key={w.id}><span className="relative block aspect-[4/5] overflow-hidden bg-muted"><Photo src={w.src} alt={`작업 사진 ${i + 1}`} sizes="(min-width: 640px) 220px, 46vw" fallback={null} /></span>{editable && <ActionForm action={deleteWorkAction} hidden={{ id: w.id }} label="지우기" variant="ghost" confirmText="이 사진을 지울까요? 되돌릴 수 없어요." testId="work-delete" />}</li>)}
            </ul>
          )}
          <h2 className="mt-10">작품 링크</h2>
          {links.length > 0 && (
            <ul className="mt-3 border-b" data-testid="provider-portfolio-list">
              {links.map((w) => <li key={w.id} className="flex items-center justify-between gap-4 border-t py-2"><a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 min-w-0 items-center text-[15px] underline underline-offset-4 [overflow-wrap:anywhere]">{w.title || w.url}</a>{editable && <ActionForm action={deleteWorkAction} hidden={{ id: w.id }} label="지우기" variant="ghost" confirmText="이 링크를 지울까요?" className="shrink-0" />}</li>)}
            </ul>
          )}
          {editable && portfolio.length < MAX_WORKS && <WorkLinkForm />}
        </section>

        {editable && (
          <section className="mt-12">
            <h2>소개</h2>
            <MateProfileForm v={{ headline: profile.headline, bio: profile.bio, career: profile.career, regions: profile.regions.join(", "), styleTags: profile.style_tags.join(", "), instagram: profile.instagram_handle ?? "" }} />
          </section>
        )}

        <section id="capacity" className="mt-12 scroll-mt-20" data-testid="provider-capacity">
          <h2>하루 예약 가능 수</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            내 모든 상품과 참여 중인 팀 상품을 합쳐 하루에 확정할 수 있는 예약 수예요. 혼자 활동하면 1건으로 두고, 여러 팀이나 인력을 운영할 때만 늘려 주세요.
          </p>
          {profile.status === "suspended" ? <p className="mt-3 text-sm">하루 {capacity}건</p> : <CapacityForm capacity={capacity} />}
        </section>
        <section className="mt-12" data-testid="provider-categories">
          <h2>내 직군과 활동 행사</h2>
          <p className="mt-2 text-sm">{[profile.category_slug, ...(mine?.services ?? []).filter((s) => s !== profile.category_slug)].map((s) => nameOf(tree.services, s)).join(", ")}</p>
          <p className="mt-1 text-sm text-muted-foreground">직군을 더하거나 빼려면 <Link href="/me/support" className="underline underline-offset-4">1:1 문의</Link>로 알려 주세요. 필요한 서류를 확인한 뒤 바꿔 드려요.</p>
          {profile.status === "approved" && <EventTypesForm groups={groupCategories(tree.events, ["open", "coming_soon"], mine?.events)} selected={mine?.events ?? []} />}
        </section>
        <section className="mt-12" data-testid="provider-business-summary">
          <h2>사업자 확인</h2>
          {business ? (
            <>
              <p className="mt-2 text-sm">사업자 확인 완료 (운영팀 수동 확인) · {formatDateTime(business.verified_at)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {BUSINESS_TYPE_LABEL[business.business_type]} · {business.legal_name} · {business.masked_number}
              </p>
              {business.change_pending ? (
                <p className="mt-3 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-change-pending">
                  사업자 정보 변경을 심사 중이에요. 결과가 나올 때까지 새 판매가 멈춰 있고, 이미 확정된 예약은 그대로예요.
                </p>
              ) : !business.can_sell ? (
                <p className="mt-3 text-sm text-muted-foreground">지금은 판매할 수 없는 상태예요. 운영팀에 문의해 주세요.</p>
              ) : null}
              <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/business">사업자 정보 보기·변경 신청</Link></Button>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">사업자 확인 정보가 없어요. 운영팀에 문의해 주세요.</p>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
