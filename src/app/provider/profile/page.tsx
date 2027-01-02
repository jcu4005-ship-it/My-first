import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ActionForm } from "@/components/forms/action-form";
import { MatePage } from "@/components/mate/mate-page";
import { MoreMenu } from "@/components/mate/more-menu";
import { Cover } from "@/components/media/cover";
import { Photo } from "@/components/media/photo";
import { WorkVideo } from "@/components/media/work-video";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { groupCategories, nameOf } from "@/lib/categories/tree";
import { formatDateTime } from "@/lib/format";
import { getMyBookingCapacity } from "@/lib/products/queries";
import { getProductThumbs, getPublicProvider } from "@/lib/products/public-queries";
import { VERIFICATION_LABEL, getMyBusinessStatus, getMyProviderProfile, listMyPortfolio } from "@/lib/providers/queries";
import { publicImageUrl, workFile, workPhotoPath } from "@/lib/storage/images";

import { CapacityForm } from "../capacity-form";
import { EventTypesForm } from "../event-types-form";
import { deleteWorkAction } from "./actions";
import { MateProfileForm, WorkLinkForm } from "./profile-form";
import { WorkPhotoUpload } from "./work-photos";

export const metadata: Metadata = { title: "내 소개" };
export const instant = false;

const MAX_WORKS = 40; // DB 함수의 제한과 같다
const SHOWN = 9; // 편집 전 화면에 보여 줄 작업 사진 수

/** 내 소개: 고객에게 보이는 모습을 먼저 보여 주고, 입력칸은 "소개 편집"(?edit=1)에서만 연다 */
export default async function MateProfilePage({ searchParams }: PageProps<"/provider/profile">) {
  const member = await requireActiveMember("/provider/profile");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [tree, portfolio, business, mine, capacity] = await Promise.all([getCategoryTree(), listMyPortfolio(member.id), getMyBusinessStatus(), getMyProviderCategories(), getMyBookingCapacity()]);
  const shown = await getPublicProvider(profile.slug);
  const works = portfolio.map((p) => ({ ...p, file: workFile(p.url), src: publicImageUrl("product-photos", workPhotoPath(p.url)) }));
  const photos = works.filter((w) => w.src), videos = works.filter((w) => w.file?.video), links = works.filter((w) => !w.file);
  const byProduct = photos[0] ? null : (shown && shown.products.length > 0 ? [...(await getProductThumbs(shown.products.map((x) => x.slug))).values()].find((t) => t.src)?.src ?? null : null); // 고객 화면에 대신 보이는 상품 사진 (J15)
  const editable = profile.status === "approved";
  const edit = editable && (await searchParams).edit === "1";

  return (
    <MatePage testId="mate-profile-page" className="px-5 pt-[11px]">
        <section data-testid="provider-profile-summary">
          <div className="flex min-h-9 items-center justify-between gap-3">
            <h1 className="m-h1 break-keep">{edit ? "소개 편집" : profile.display_name}</h1>
            <MoreMenu items={[{ label: "고객 화면으로 가기", href: "/" }, { label: "참여 요청 확인하기", href: "/provider/events" }, { label: "팀 상품", href: "/provider/team" }, { label: "받은 후기", href: "/provider/reviews" }, { label: "신고 내역 보기", href: "/me/disputes" }, { label: "내 문의 내역 보기", href: "/me/support" }, { label: "마이페이지", href: "/me" }]} />
          </div>
          <p className="m-body mt-0.5 text-muted-foreground">{nameOf(tree.services, profile.category_slug)} · {VERIFICATION_LABEL[profile.verification_level] ?? profile.verification_level}</p>
        </section>
        {!editable && <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground">활동이 일시 중지된 동안에는 소개를 고칠 수 없습니다.</p>}

        {edit ? (
          <>
            <section className="m-sec">
              <h2>소개</h2>
              <MateProfileForm v={{ headline: profile.headline, bio: profile.bio, career: profile.career, regions: profile.regions.join(", "), styleTags: profile.style_tags.join(", "), instagram: profile.instagram_handle ?? "" }} />
            </section>
            <section className="m-sec" data-testid="mate-work">
              <h2>작업 사진</h2>
              <p className="m-note mt-1">첫 번째 사진이 대표 사진으로 가장 위에 나옵니다.</p>
              <WorkPhotoUpload userId={member.id} room={MAX_WORKS - portfolio.length} />
              {photos.length > 0 && (
                <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="work-photo-list">
                  {photos.map((w, i) => <li key={w.id}><span className="relative block aspect-[4/5] overflow-hidden rounded-2xl bg-muted"><Photo src={w.src} alt={`작업 사진 ${i + 1}`} sizes="(min-width: 640px) 220px, 46vw" fallback={null} /></span><ActionForm action={deleteWorkAction} hidden={{ id: w.id }} label="사진 지우기" variant="danger" className="mt-2" confirmText="이 사진을 지울까요? 되돌릴 수 없습니다." testId="work-delete" /></li>)}
                </ul>
              )}
              {videos.map((w) => <div key={w.id} className="mt-5"><WorkVideo src={w.file!.src} label="작업 영상" /><ActionForm action={deleteWorkAction} hidden={{ id: w.id }} label="영상 지우기" variant="danger" className="mt-2" confirmText="이 영상을 지울까요? 되돌릴 수 없습니다." /></div>)}
              <h2 className="mt-7">작품 링크</h2>
              {links.length > 0 && (
                <ul className="mt-2 border-b border-border" data-testid="provider-portfolio-list">
                  {links.map((w) => <li key={w.id} className="border-t border-border pb-4"><a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="row [overflow-wrap:anywhere]">{w.title || w.url}<Go /></a><ActionForm action={deleteWorkAction} hidden={{ id: w.id }} label="링크 지우기" variant="danger" confirmText="이 링크를 지울까요?" /></li>)}
                </ul>
              )}
              {portfolio.length < MAX_WORKS && <WorkLinkForm />}
            </section>
            <Link href="/provider/profile" className="btn btn-1 m-btn mt-8" data-testid="mate-edit-done">편집 마치기</Link>
          </>
        ) : (
          <>
            <section className="pane mt-5 overflow-hidden" data-testid="mate-face" aria-label="고객에게 보이는 모습">
              <div className={`relative bg-muted ${photos[0] || byProduct ? "h-[300px]" : "h-[140px]"}`}>
                {photos[0] ? <Cover src={photos[0].src} alt={`${profile.display_name} 대표 사진`} service={profile.category_slug} sizes="(min-width: 640px) 600px, 100vw" /> : byProduct ? <Cover src={byProduct} alt="지금 고객에게 보이는 상품 사진" service={profile.category_slug} sizes="(min-width: 640px) 600px, 100vw" /> : <span className="grid h-full place-items-center px-8 text-center text-[16px] text-muted-foreground">대표 사진이 없습니다.<br />첫 번째 작업 사진이 여기에 나옵니다.</span>}
              </div>
              {byProduct && <p className="px-4 pt-3 text-[16px] break-keep" data-testid="face-by-product">지금은 상품 사진이 보입니다. 작업 사진을 올리면 바뀝니다.</p>}
              <div className="px-4 pt-4 pb-5">
                <p className="text-[20px] leading-[1.5] font-semibold! break-keep">{profile.headline || "한 줄 소개가 없습니다."}</p>
                {profile.bio && <p className="m-body mt-2 line-clamp-3 whitespace-pre-line text-muted-foreground">{profile.bio}</p>}
                <p className="m-note mt-2">{[profile.regions.join(", "), profile.style_tags.join(", ")].filter(Boolean).join(" · ")}</p>
              </div>
            </section>
            {editable && <div className="mt-4 flex gap-2"><Link href="?edit=1" className="btn btn-1 m-btn flex-1 basis-0" data-testid="mate-edit">소개 편집</Link><Link href={`/providers/${profile.slug}`} className="btn m-btn flex-1 basis-0" data-testid="mate-preview">고객 화면으로 보기</Link></div>}
            <section id="work" className="m-sec" data-testid="mate-work">
              <h2>작업 사진 {photos.length > 0 && `${photos.length}장`}</h2>
              {photos.length > 1 && (
                <ul className="mt-3 grid grid-cols-3 gap-1.5" data-testid="work-photo-list">
                  {photos.slice(0, SHOWN).map((w, i) => <li key={w.id} className="relative aspect-square overflow-hidden rounded-xl bg-muted"><Photo src={w.src} alt={`작업 사진 ${i + 1}`} sizes="(min-width: 640px) 200px, 31vw" fallback={null} />{i === SHOWN - 1 && photos.length > SHOWN && <span className="absolute inset-0 grid place-items-center bg-black/50 text-[18px] font-semibold! text-white">+{photos.length - SHOWN + 1}</span>}</li>)}
                </ul>
              )}
              {videos.map((w) => <WorkVideo key={w.id} src={w.file!.src} label="작업 영상" className="mt-3" />)}
              {editable && <WorkPhotoUpload userId={member.id} room={MAX_WORKS - portfolio.length} />}
              {links.length > 0 && <ul className="mt-4 border-b border-border" data-testid="provider-portfolio-list">{links.map((w) => <li key={w.id} className="border-t border-border"><a href={w.url} target="_blank" rel="noopener noreferrer nofollow" className="row [overflow-wrap:anywhere]">{w.title || w.url}<Go /></a></li>)}</ul>}
            </section>

            <section id="capacity" className="m-sec" data-testid="provider-capacity">
              <h2>하루 예약 가능 수</h2>
              <p className="m-note mt-1">
                내 모든 상품과 참여 중인 팀 상품을 합쳐 하루에 확정할 수 있는 예약 수입니다. 혼자 활동하면 1건으로 두고, 여러 팀이나 인력을 운영할 때만 늘려 주세요.
              </p>
              {profile.status === "suspended" ? <p className="mt-3 text-sm">하루 {capacity}건</p> : (
                <details className="mt-3"><summary className="btn m-btn" data-testid="capacity-open">하루 {capacity}건 · 바꾸기</summary><CapacityForm capacity={capacity} /></details>
              )}
            </section>
            <section className="m-sec" data-testid="provider-categories">
              <h2>내 직군과 활동 행사</h2>
              <p className="m-body mt-1">{[profile.category_slug, ...(mine?.services ?? []).filter((s) => s !== profile.category_slug)].map((s) => nameOf(tree.services, s)).join(", ")}</p>
              <p className="mt-1 text-sm text-muted-foreground">직군을 더하거나 빼려면 문의로 알려 주세요. 필요한 서류를 확인한 뒤 바꿔 드립니다.</p>
              <Link href="/help/contact" className="btn m-btn mt-3">1:1 문의하기</Link>
              {editable && <details className="mt-2"><summary className="btn m-btn" data-testid="event-types-open">활동 행사 바꾸기</summary><EventTypesForm groups={groupCategories(tree.events, ["open", "coming_soon"], mine?.events)} selected={mine?.events ?? []} /></details>}
            </section>
            <section className="m-sec" data-testid="provider-business-summary">
              <h2>사업자 확인</h2>
              {business ? (
                <>
                  <p className="m-body mt-1">사업자 확인 완료 (운영팀 수동 확인) · {formatDateTime(business.verified_at)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {BUSINESS_TYPE_LABEL[business.business_type]} · {business.legal_name} · {business.masked_number}
                  </p>
                  {business.change_pending ? (
                    <p className="mt-3 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-change-pending">
                      사업자 정보 변경을 심사 중입니다. 결과가 나올 때까지 새 판매가 멈춰 있고, 이미 확정된 예약은 그대로입니다.
                    </p>
                  ) : !business.can_sell ? (
                    <p className="mt-3 text-sm text-muted-foreground">지금은 판매할 수 없는 상태입니다. 운영팀에 문의해 주세요.</p>
                  ) : null}
                  <Link href="/provider/business" className="row mt-3 border-y border-border">사업자 정보 보기<Go /></Link>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">사업자 확인 정보가 없습니다. 운영팀에 문의해 주세요.</p>
              )}
            </section>
          </>
        )}
    </MatePage>
  );
}
