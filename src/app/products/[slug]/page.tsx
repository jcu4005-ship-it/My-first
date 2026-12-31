import type { Metadata } from "next";
import Link from "next/link";
import { Rating } from "@/components/media/rating";
import { BadgeCheck, Check, Star } from "lucide-react";
import { notFound } from "next/navigation";

import { PhotoStrip } from "@/components/media/detail-hero";
import { StickyBar } from "@/components/layout/sticky-bar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getCurrentMember } from "@/lib/auth/session";
import { Go } from "@/components/ui/go";
import { formatPrice } from "@/lib/format";
import { basePriceLabel, hallLine, isHall } from "@/lib/products/hall-quote";
import { getPublicOpenDays, getPublicProduct, getPublicReviews, isFavorite } from "@/lib/products/public-queries";
import { testPaymentsEnabled } from "@/lib/products/reservations";
import { getPublicTeam } from "@/lib/products/teams";
import { groupByMonth } from "@/lib/products/schedule";
import { publicImageUrl } from "@/lib/storage/images";

import { Blue } from "@/components/layout/blue";
import { Cover } from "@/components/media/cover";
import { DetailTop } from "@/components/products/detail-top";
import { HeartButton } from "@/components/products/heart-button";
import { VenueCheck } from "@/components/layout/venue-check";
import { HallQuote, HallQuoteProvider, HallTotal } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import { needsVenueCheck } from "@/config/wedding";
import { LoginToReserve, ReservationForm } from "./reservation-form";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) return { title: "상품을 찾을 수 없어요", robots: { index: false } };
  return { title: p.title, description: p.summary, robots: { index: false } };
}

export default async function ProductDetailPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) notFound();
  const [openDays, member, reviews, team, payNow] = await Promise.all([getPublicOpenDays(slug), getCurrentMember(), getPublicReviews(slug), getPublicTeam(slug), testPaymentsEnabled()]);
  const saved = member && member.status === "active" ? await isFavorite(slug) : false;
  const venueCheck = needsVenueCheck(p.event_type_slug, [p.category_slug, ...p.services.map((s) => s.slug)]);
  const photos = p.photos.map((f) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt }));

  const active = member?.status === "active";
  const hall = isHall(p);
  const priceLabel = basePriceLabel(hall, p.price_type);
  const price = p.starting_price != null ? formatPrice(p.starting_price) : "상담 후 결정";
  const verified = <span className="mt-0.5 flex items-center gap-1 text-[14px] text-muted-foreground" data-testid="product-verified"><BadgeCheck aria-hidden className="size-[18px] fill-[#2f6fd0] text-white" />사업자 확인 완료</span>;
  const heart = <HeartButton key={saved ? "1" : "0"} product={slug} name={p.title} saved={saved} loginHref={active ? undefined : `/login?next=${encodeURIComponent(`/products/${slug}`)}`} plain={!photos[0]?.url} className={photos[0]?.url ? "absolute top-2 right-2" : ""} testId="favorite-button" />;

  return (
    <Blue className="cust detail">
      <HallQuoteProvider info={hall ? p.hall_info : null}>
      <SiteHeader tabBar={false} pcOnly />
      <main className="flex-1" data-testid="product-detail">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-5 pb-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14 lg:px-6 lg:pt-8">
          <div className="min-w-0">
            <DetailTop src={photos[0]?.url} alt={photos[0]?.alt || `${p.title} 사진 1`} title={p.title} back={`/providers?event=${p.event_type_slug ?? "wedding"}&category=${p.category_slug}`} heart={heart} />
            {!photos[0]?.url && <div className="relative -mx-5 h-[200px] overflow-hidden lg:mx-0"><Cover alt="" service={p.category_slug} /></div>}
            <h1 className="mt-5 leading-[1.55]! break-keep" data-testid="product-title">{p.title}</h1>
            {hall ? (
              <>
                {hallLine(p.hall_info) && <p className="text-muted-foreground break-keep" data-testid="hall-line">{hallLine(p.hall_info)}</p>}
                <HallQuote />
                <HallTerms terms={p.hall_terms ?? []} mealType={p.hall_info?.meal_type} event={p.event_type_slug ?? undefined} />
              </>
            ) : (
              <>
                <p className="leading-[1.55] break-keep text-muted-foreground">{p.summary}</p>
                <p className="mt-2 text-[20px] font-semibold! tabular-nums lg:hidden">{p.starting_price != null ? `${price}부터` : price}</p>
              </>
            )}
            {reviews && reviews.product.count > 0 && <p className="mt-4 flex items-center gap-1.5"><Star aria-hidden className="size-[18px] fill-[#f0a92e] text-[#f0a92e]" />{reviews.product.avg} <span className="text-muted-foreground">(후기 {reviews.product.count}개)</span></p>}
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5" data-testid="product-provider">
              <p className="min-w-0"><span className="font-semibold!" data-testid="product-provider-name">{p.provider.name}</span>{verified}</p>
              <Link href={`/providers/${p.provider.slug}`} className="btn shrink-0 px-3!" data-testid="provider-profile-link">메이트 소개 보기</Link>
            </div>
            {photos.length > 1 && <PhotoStrip testId="product-photos" className="-mx-5 mt-5 px-5 lg:mx-0 lg:px-0" photos={photos.slice(1).map((f, i) => ({ url: f.url, alt: f.alt || `${p.title} 사진 ${i + 2}` }))} />}
            <dl className="mt-5 grid grid-cols-[5.5rem_1fr] gap-y-2 border-y border-border py-5">
              <dt className="text-muted-foreground">직군</dt><dd className="font-medium!">{p.services.map((s) => s.name).join(", ") || p.category_name}{p.price_type === "consult" ? ", 유료 상담" : ""}</dd>
              {p.events.length > 0 && <><dt className="text-muted-foreground">행사</dt><dd className="font-medium!">{p.events.map((x) => x.name).join(", ")}</dd></>}
              {p.service_duration && <><dt className="text-muted-foreground">진행 시간</dt><dd className="font-medium!">{p.service_duration}</dd></>}
              {p.regions.length > 0 && <><dt className="text-muted-foreground">활동 지역</dt><dd className="font-medium!">{p.regions.join(", ")}</dd></>}
            </dl>

            {team.length > 0 && (
              <section className="mt-8" data-testid="product-team">
                <h2>함께하는 메이트</h2>
                <p className="mt-1 text-sm text-muted-foreground">{p.provider.name} 님이 대표로 예약과 일정을 맡아요.</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {team.map((t) => (
                    <li key={t.slug} className="border-t border-border"><Link href={`/providers/${t.slug}`} className="row py-2"><span className="min-w-0"><span className="text-[17px] font-semibold!">{t.name}</span><span className="ml-2 text-sm text-muted-foreground">{t.category_name}</span>{(t.role_note || t.headline) && <span className="mt-0.5 block text-sm text-muted-foreground">{t.role_note || t.headline}</span>}</span><Go /></Link></li>
                  ))}
                </ul>
              </section>
            )}

            {p.options.length > 0 && (
              <section className="mt-8" data-testid="product-options">
                <h2>옵션</h2>
                <ul className="mt-3 flex flex-col gap-3">
                  {p.options.map((o, i) => (
                    <li key={i} className="flex items-start justify-between gap-4 text-[16px]">
                      <span><span className="font-semibold!">{o.name}</span>{o.description && <span className="mt-0.5 block text-muted-foreground">{o.description}</span>}</span>
                      <span className="shrink-0">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {p.inclusions.length > 0 && (
              <section className="mt-8" data-testid="product-inclusions">
                <h2>포함 내용</h2>
                <ul className="mt-3 flex flex-col gap-1.5 text-[16px]">{p.inclusions.map((x, i) => <li key={i} className="flex items-start gap-2"><Check aria-hidden className="mt-1 size-4 shrink-0" />{x}</li>)}</ul>
              </section>
            )}

            <section className="mt-8">
              <h2>상품 소개</h2>
              {hall && <p className="mt-3 font-semibold! break-keep">{p.summary}</p>}
              <p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{p.description}</p>
            </section>

            <section className="mt-8" data-testid="product-reviews">
              <h2>후기{reviews && reviews.product.count > 0 ? ` ${reviews.product.count}개 · 평균 ${reviews.product.avg}점` : ""}</h2>
              {!reviews || reviews.items.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">아직 후기가 없어요. 행사가 끝난 뒤 예약한 고객만 후기를 남길 수 있어요.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {reviews.items.map((r, i) => (
                    <li key={i} className="border-t border-border pt-5 text-sm" data-testid="product-review">
                      <p className="font-semibold!"><Rating value={r.rating} /><span className="ml-2 font-normal text-muted-foreground">{r.author}</span></p>
                      <p className="mt-2 whitespace-pre-line leading-relaxed">{r.body}</p>
                      {r.reply && <p className="mt-3 border-l-2 pl-3 text-muted-foreground" data-testid="product-review-reply">메이트 답글: {r.reply}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-8" id="cancellation" data-testid="product-cancellation">
              <h2>취소·변경 정책</h2>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{p.cancellation_policy}</p>
              <p className="mt-2 text-xs text-muted-foreground">메이트가 직접 적은 안내예요.</p>
            </section>

            <section className="mt-8" data-testid="product-provider-card" aria-label="메이트">
              <Link href={`/providers/${p.provider.slug}`} className="row border-y border-border py-4">
                <span className="min-w-0">
                  <span className="block text-[17px] font-semibold!">{p.provider.name}</span>
                  {p.provider.headline && <span className="mt-1 block text-sm text-muted-foreground">{p.provider.headline}</span>}
                  {reviews && (reviews.provider.completed > 0 || reviews.provider.review_count > 0) && (
                    <span className="mt-1.5 block text-sm" data-testid="provider-trust">
                      진행한 예약 {reviews.provider.completed}건{reviews.provider.avg != null ? ` · 후기 평균 ${reviews.provider.avg}점 (${reviews.provider.review_count}개)` : ""}
                    </span>
                  )}
                </span>
                <Go />
              </Link>
              <p className="mt-3 text-xs text-muted-foreground">운영팀이 사업자등록 정보를 확인한 메이트예요.</p>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="예약">
            <div className="flex flex-col gap-5">
              {hall && <div className="hidden border-t border-border pt-5 lg:block"><HallTotal /></div>}
              <section className="border-t border-border pt-5" data-testid="product-price">
                <p className="text-sm text-muted-foreground">{hall && p.price_type !== "consult" ? "예약할 때 결제하는 계약금" : priceLabel}</p>
                <p className="mt-0.5 text-[22px] font-semibold! tabular-nums">{price}</p>
                {hall && p.price_type !== "consult" && <p className="mt-1 text-sm break-keep text-muted-foreground" data-testid="hall-deposit-note">예상 총액은 안내용이며 지금 결제하는 금액이 아닙니다. {payNow ? "예약할 때는 계약금과 고른 옵션 금액만 결제합니다." : "지금은 결제 없이 예약을 신청합니다."}</p>}
                {p.service_duration && <p className="mt-1 text-sm">진행 시간 {p.service_duration}</p>}
                {p.price_note && <p className="mt-2 text-sm">{p.price_note}</p>}
                {p.price_type === "consult" && <p className="mt-2 text-sm text-muted-foreground">행사 내용을 상담하는 상품이에요. 행사 진행 비용은 포함되지 않아요.</p>}
              </section>

              <section id="reservation" className="scroll-mt-20 border-t border-border pt-5" data-testid="product-open-days">
                      <h2>예약 가능한 날짜</h2>
                {openDays.length === 0 ? (
                        <p className="mt-3 text-sm text-muted-foreground">아직 메이트가 정한 날짜가 없어요. 날짜는 상담으로 맞춰요.</p>
                ) : member && member.status === "active" ? (
                  <ReservationForm slug={slug} days={openDays} basePrice={p.starting_price ?? 0} priceName={hall ? priceLabel : undefined} payNow={payNow} venueCheck={venueCheck} options={p.options.map((o) => ({ name: o.name, extra_price: o.extra_price }))} />
                ) : (
                        <>
                          <div className="mt-3 flex flex-col gap-3 text-sm">
                      {groupByMonth(openDays).map((g) => (
                              <div key={g.month}>
                                <p className="font-semibold!">{Number(g.month.slice(0, 4))}년 {Number(g.month.slice(5))}월</p>
                                <p className="mt-1 leading-relaxed text-muted-foreground">{g.days.map((d) => `${Number(d.slice(8))}일`).join(" · ")}</p>
                              </div>
                      ))}
                          </div>
                          {venueCheck && <div className="mt-5"><VenueCheck /></div>}
                          <LoginToReserve next={`/products/${slug}`} />
                        </>
                )}
                    </section>
            </div>
          </aside>
        </div>
      </main>
      {/* 휴대폰: 가격과 예약 요청 버튼을 화면 아래에 고정 */}
      <StickyBar target="reservation" testId="product-sticky-cta">
        {hall ? <HallTotal /> : (
          <p className="min-w-0 flex-1">
            <span className="block text-[14px] leading-[1.55] text-muted-foreground">{priceLabel}</span>
            <span className="block truncate text-[20px] leading-[1.55] font-semibold! tabular-nums">{price}</span>
          </p>
        )}
        <a href="#reservation" className="btn btn-1 w-[calc(50%-4px)] flex-none">날짜 선택하기</a>
      </StickyBar>
      <SiteFooter />
      <div aria-hidden className="h-20 lg:hidden" />
      </HallQuoteProvider>
    </Blue>
  );
}
