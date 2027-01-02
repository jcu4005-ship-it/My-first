import type { Metadata } from "next";
import Link from "next/link";
import { Rating } from "@/components/media/rating";
import { BadgeCheck, Star } from "lucide-react";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { StickyBar } from "@/components/layout/sticky-bar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getCurrentMember } from "@/lib/auth/session";
import { Go } from "@/components/ui/go";
import { formatMonthDay, formatPrice } from "@/lib/format";
import { basePriceLabel, hallLine, isHall } from "@/lib/products/hall-quote";
import { getPublicOpenDays, getPublicProduct, getPublicProvider, getPublicReviews, isFavorite } from "@/lib/products/public-queries";
import { answerDeadlineOn, testPaymentsEnabled } from "@/lib/products/reservations";
import { getPublicTeam } from "@/lib/products/teams";
import { groupByMonth, kstToday } from "@/lib/products/schedule";
import { readTrip, withTrip } from "@/lib/trip";
import { publicImageUrl } from "@/lib/storage/images";

import { Blue } from "@/components/layout/blue";
import { Cover } from "@/components/media/cover";
import { Photo } from "@/components/media/photo";
import { DetailTop } from "@/components/products/detail-top";
import { ViewBeacon } from "@/components/products/view-beacon";
import { HeartButton } from "@/components/products/heart-button";
import { VenueCheck } from "@/components/layout/venue-check";
import { HallQuote, HallQuoteProvider, HallTotal } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import { Career, Gallery, Includes, Options, Styles, Voice, Works } from "@/components/products/detail-sections";
import { kindOf, wordsOf, type ServiceKind } from "@/config/service-kind";
import { HALL, needsVenueCheck } from "@/config/wedding";
import { LoginToReserve, ReservationForm } from "./reservation-form";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) return { title: "상품을 찾을 수 없습니다", robots: { index: false } };
  return { title: p.title, description: p.summary, robots: { index: false } };
}

export default async function ProductDetailPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) notFound();
  const [openDays, member, reviews, team, payNow, mate, deadline] = await Promise.all([getPublicOpenDays(slug), getCurrentMember(), getPublicReviews(slug), getPublicTeam(slug), testPaymentsEnabled(), getPublicProvider(p.provider.slug), answerDeadlineOn()]);
  const saved = member && member.status === "active" ? await isFavorite(slug) : false;
  const venueCheck = needsVenueCheck(p.event_type_slug, [p.category_slug, ...p.services.map((s) => s.slug)]);
  const photos = p.photos.map((f) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt }));

  const hall = isHall(p);
  const kind = kindOf(hall ? HALL : p.category_slug), words = wordsOf(hall ? HALL : p.category_slug);
  const own = new Set(p.photos.map((f) => f.path));
  const works = (mate?.photos ?? []).filter((f) => !own.has(f.path)); // 같은 사진을 두 번 보여 주지 않는다
  const trip = readTrip(await searchParams, kstToday());
  const dayOk = trip.day !== undefined && openDays.includes(trip.day);
  const here = withTrip(`/products/${slug}`, trip);
  const shots = photos.filter((f) => f.url).length;
  const event = p.event_type_slug ?? p.events[0]?.slug ?? "wedding";
  const parts = {
    photos: <Gallery testId="product-photos" title={words.work} photos={photos.slice(1).map((f, i) => ({ url: f.url, alt: f.alt || `${p.title} 사진 ${i + 2}` }))} />,
    works: <Gallery testId="product-mate-works" title={`${p.provider.name}의 다른 작업`} note="메이트가 올린 실제 작업 사진입니다." photos={works.slice(0, 6).map((f, i) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt || `${p.provider.name} 작업 사진 ${i + 1}` }))} more={works.length > 6 ? { href: `/providers/${p.provider.slug}#portfolio`, text: `작업 사진 ${works.length}장 모두 보기` } : undefined} />,
    links: <Works title={words.video} links={mate?.portfolio ?? []} play={kind === "voice" || p.category_slug === "videographer"} />,
    voice: <Voice name={p.provider.name} headline={p.provider.headline} styleLabel={words.style} styles={mate?.style_tags ?? []} />,
    styles: (mate?.style_tags.length ?? 0) > 0 && <Styles label={words.style} styles={mate!.style_tags} />,
    career: <Career title={words.career} text={mate?.career ?? ""} />,
    includes: <Includes title={words.includes} items={p.inclusions} kind={kind} />,
    options: <Options options={p.options} />,
    about: (
      <section className="detail-sec">
        <h2>상품 소개</h2>
        {hall && <p className="mt-3 font-semibold! break-keep">{p.summary}</p>}
        <p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{p.description}</p>
      </section>
    ),
    hall: hall && <><HallQuote /><HallTerms terms={p.hall_terms ?? []} mealType={p.hall_info?.meal_type} event={p.event_type_slug ?? undefined} /></>,
  };
  // 직군마다 고르는 근거가 다르다: 장소는 공간과 총액, 작가는 결과물, 사회자와 축가는 사람과 영상, 음식은 차림표가 먼저
  const ORDER: Record<ServiceKind, (keyof typeof parts)[]> = {
    space: ["photos", "hall", "includes", "options", "about", "works", "links", "career"],
    look: ["styles", "photos", "works", "links", "includes", "options", "about", "career"],
    voice: ["voice", "links", "career", "includes", "options", "photos", "works", "about"],
    table: ["includes", "photos", "works", "options", "about", "links", "career"],
    goods: ["includes", "options", "photos", "about", "works", "links", "career"],
  };

  const active = member?.status === "active";
  const priceLabel = basePriceLabel(hall, p.price_type);
  const price = p.starting_price != null ? formatPrice(p.starting_price) : "상담 후 결정";
  const verified = <span className="mt-0.5 flex items-center gap-1 text-[14px] text-muted-foreground" data-testid="product-verified"><BadgeCheck aria-hidden className="size-[18px] fill-[#2f6fd0] text-white" />사업자 확인 완료</span>;
  const heart = <HeartButton key={saved ? "1" : "0"} product={slug} name={p.title} saved={saved} loginHref={active ? undefined : `/login?next=${encodeURIComponent(here)}`} plain={!photos[0]?.url} className={photos[0]?.url ? "absolute top-2 right-2" : ""} testId="favorite-button" />;

  const mosaic = photos.filter((f) => f.url).length >= 3; // PC에서는 세 장을 한 면으로 펼친다
  const list = `/providers?event=${event}&category=${p.category_slug}`;
  const top = <DetailTop src={photos[0]?.url} alt={photos[0]?.alt || `${p.title} 사진 1`} title={p.title} back={withTrip(list, trip)} heart={heart} />;

  return (
    <Blue className="cust detail">
      <HallQuoteProvider info={hall ? p.hall_info : null}>
      <SiteHeader tabBar={false} pcOnly />
      <ViewBeacon key={slug} slug={slug} />
      <main className="flex-1" data-testid="product-detail">
        {mosaic && (
          <div className="mx-auto w-full max-w-6xl px-5 lg:px-6 lg:pt-6">
            <div className="mosaic">
              {top}
              {photos.slice(1, 3).map((f, i) => <a key={i} href={f.url!} target="_blank" rel="noopener" className="relative hidden overflow-hidden bg-muted lg:block"><Photo src={f.url} alt={f.alt || `${p.title} 사진 ${i + 2}`} sizes="400px" fallback={null} /></a>)}
            </div>
          </div>
        )}
        <div className={`${mosaic ? "mosaic-on " : ""}mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-5 pb-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14 lg:px-6 lg:pt-8`}>
          <div className="min-w-0">
            {!mosaic && top}
            {!photos[0]?.url && <div className="relative -mx-5 h-[200px] overflow-hidden lg:mx-0"><Cover alt="" service={p.category_slug} /></div>}
            <h1 className="mt-5 leading-[1.55]! break-keep" data-testid="product-title">{p.title}</h1>
            {hall ? hallLine(p.hall_info) && <p className="text-muted-foreground break-keep" data-testid="hall-line">{hallLine(p.hall_info)}</p> : (
              <>
                <p className="leading-[1.55] break-keep text-muted-foreground">{p.summary}</p>
                <p className="mt-2 text-[20px] font-semibold! tabular-nums lg:hidden">{p.starting_price != null ? `${price}부터` : price}</p>
              </>
            )}
            {reviews && reviews.product.count > 0 && <p className="mt-4 flex items-center gap-1.5"><Star aria-hidden className="size-[18px] fill-[#f0a92e] text-[#f0a92e]" />{reviews.product.avg} <span className="text-muted-foreground">(후기 {reviews.product.count}개)</span></p>}
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5" data-testid="product-provider">
              <p className="min-w-0"><span className="font-semibold!" data-testid="product-provider-name">{p.provider.name}</span>{verified}</p>
              <Link href={withTrip(`/providers/${p.provider.slug}`, trip)} className="btn shrink-0 px-3!" data-testid="provider-profile-link">메이트 소개 보기</Link>
            </div>
            {shots < 3 && <p className="mt-5 border-t border-border pt-5 text-[16px] leading-[1.6] break-keep text-muted-foreground" data-testid="photo-few">{shots === 0 ? "아직 올라온 상품 사진이 없습니다." : `올라온 상품 사진은 ${shots}장입니다.`}{works.length > 0 ? " 메이트의 다른 작업 사진을 함께 봐 주세요." : " 더 보고 싶은 모습은 예약을 신청할 때 적어 주세요."}</p>}
            <div data-kind={kind} data-testid="product-story">{ORDER[kind].map((k) => <Fragment key={k}>{parts[k]}</Fragment>)}</div>
            <dl className="detail-sec grid grid-cols-[5.5rem_1fr] gap-y-2">
              <dt className="text-muted-foreground">직군</dt><dd className="font-medium!">{p.services.map((s) => s.name).join(", ") || p.category_name}{p.price_type === "consult" ? ", 유료 상담" : ""}</dd>
              {p.events.length > 0 && <><dt className="text-muted-foreground">행사</dt><dd className="font-medium!">{p.events.map((x) => x.name).join(", ")}</dd></>}
              {p.service_duration && <><dt className="text-muted-foreground">진행 시간</dt><dd className="font-medium!">{p.service_duration}</dd></>}
              {p.regions.length > 0 && <><dt className="text-muted-foreground">활동 지역</dt><dd className="font-medium!">{p.regions.join(", ")}</dd></>}
            </dl>

            {team.length > 0 && (
              <section className="detail-sec" data-testid="product-team">
                <h2>함께하는 메이트</h2>
                <p className="mt-1 text-sm text-muted-foreground">{p.provider.name} 님이 대표로 예약과 일정을 맡습니다.</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {team.map((t) => (
                    <li key={t.slug} className="border-t border-border"><Link href={`/providers/${t.slug}`} className="row py-2"><span className="min-w-0"><span className="text-[18px] font-semibold!">{t.name}</span><span className="ml-2 text-sm text-muted-foreground">{t.category_name}</span>{(t.role_note || t.headline) && <span className="mt-0.5 block text-sm text-muted-foreground">{t.role_note || t.headline}</span>}</span><Go /></Link></li>
                  ))}
                </ul>
              </section>
            )}

            <section className="detail-sec" data-testid="product-reviews">
              <h2>후기{reviews && reviews.product.count > 0 ? ` ${reviews.product.count}개 · 평균 ${reviews.product.avg}점` : ""}</h2>
              {!reviews || reviews.items.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">아직 후기가 없습니다. 행사가 끝난 뒤 예약한 고객만 후기를 남길 수 있습니다.</p>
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

            <section className="detail-sec" id="cancellation" data-testid="product-cancellation">
              <h2>취소·변경 정책</h2>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{p.cancellation_policy}</p>
              <p className="mt-2 text-xs text-muted-foreground">메이트가 직접 적은 안내입니다.</p>
            </section>

            <section className="detail-sec" data-testid="product-provider-card" aria-label="메이트">
              <Link href={`/providers/${p.provider.slug}`} className="row border-y border-border py-4">
                <span className="min-w-0">
                  <span className="block text-[18px] font-semibold!">{p.provider.name}</span>
                  {p.provider.headline && <span className="mt-1 block text-sm text-muted-foreground">{p.provider.headline}</span>}
                  {reviews && (reviews.provider.completed > 0 || reviews.provider.review_count > 0) && (
                    <span className="mt-1.5 block text-sm" data-testid="provider-trust">
                      진행한 예약 {reviews.provider.completed}건{reviews.provider.avg != null ? ` · 후기 평균 ${reviews.provider.avg}점 (${reviews.provider.review_count}개)` : ""}
                    </span>
                  )}
                </span>
                <Go />
              </Link>
              <p className="mt-3 text-xs text-muted-foreground">운영팀이 사업자등록 정보를 확인한 메이트입니다.</p>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="예약">
            <div className="flex flex-col gap-5">
              {hall && <div className="hidden border-t border-border pt-5 lg:block"><HallTotal /></div>}
              <section className="border-t border-border pt-5" data-testid="product-price">
                <p className="text-sm text-muted-foreground">{hall && p.price_type !== "consult" ? "예약할 때 결제하는 계약금" : priceLabel}</p>
                <p className="mt-0.5 text-[20px] font-semibold! tabular-nums">{price}</p>
                {hall && p.price_type !== "consult" && <p className="mt-1 text-sm break-keep text-muted-foreground" data-testid="hall-deposit-note">예상 총액은 안내용이며 지금 결제하는 금액이 아닙니다. {payNow ? "예약할 때는 계약금과 고른 옵션 금액만 결제합니다." : "지금은 결제 없이 예약을 신청합니다."}</p>}
                {p.service_duration && <p className="mt-1 text-sm">진행 시간 {p.service_duration}</p>}
                {p.price_note && <p className="mt-2 text-sm">{p.price_note}</p>}
                {!hall && p.price_type !== "consult" && p.starting_price != null && <p className="mt-2 text-sm break-keep text-muted-foreground" data-testid="price-note">메이트가 등록한 가격입니다. 옵션을 고르면 더해집니다. 금액이 달라지면 내가 동의한 뒤에만 확정됩니다.</p>}
                {p.price_type === "consult" && <p className="mt-2 text-sm text-muted-foreground">행사 내용을 상담하는 상품입니다. 행사 진행 비용은 포함되지 않습니다.</p>}
              </section>

              <Link href={withTrip(`/plan?${new URLSearchParams([["event", event], ["add", p.category_slug], ["pin", slug]])}`, trip)} className="row border-t border-border py-4" data-testid="product-to-plan">
                <span><span className="block text-[18px] font-semibold!">내 행사 구성에 넣기</span><span className="block text-[16px] break-keep text-muted-foreground">이 상품을 정해 두고 나머지 직군을 예산에 맞춥니다</span></span><Go />
              </Link>

              <Link href={`/me/inquiries/new?product=${slug}`} className="row border-t border-border py-4" data-testid="product-ask">
                <span><span className="block text-[18px] font-semibold!">메이트에게 물어보기</span><span className="block text-[16px] break-keep text-muted-foreground">예약하기 전에 궁금한 점을 질문합니다</span></span><Go />
              </Link>

              <section id="reservation" className="scroll-mt-20 border-t border-border pt-5" data-testid="product-open-days">
                      <h2>예약 가능한 날짜</h2>
                {trip.day && openDays.length > 0 && (dayOk
                  ? <p className="mt-2 text-[16px] font-semibold!" data-testid="trip-day" data-open="true">고른 날짜 {formatMonthDay(trip.day)}에 예약을 신청할 수 있습니다.</p>
                  : <div data-testid="trip-day" data-open="false"><p className="mt-2 text-[16px] leading-[1.6] break-keep">고른 날짜 <strong>{formatMonthDay(trip.day)}</strong>에는 예약을 받지 않습니다. 아래에서 다른 날짜를 골라 주세요.</p><Link href={withTrip(list, trip)} className="btn mt-3 w-full">그 날짜에 되는 {p.category_name} 보기</Link></div>)}
                {openDays.length === 0 ? (
                  <div data-testid="no-open-days">
                    <p className="mt-3 text-[16px] leading-[1.6] break-keep">지금은 예약을 받는 날짜가 없어 신청할 수 없습니다. 하트로 저장해 두고 나중에 다시 확인해 주세요.</p>
                    <Link href={withTrip(list, trip)} className="btn mt-4 w-full">다른 {p.category_name} 보기</Link>
                  </div>
                ) : member && member.status === "active" ? (
                  <ReservationForm key={trip.day ?? ""} slug={slug} picked={dayOk ? trip.day : undefined} days={openDays} basePrice={p.starting_price ?? 0} priceName={hall ? priceLabel : undefined} payNow={payNow} deadline={deadline} hall={hall} region={trip.region} venueCheck={venueCheck} options={p.options.map((o) => ({ name: o.name, extra_price: o.extra_price }))} />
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
                          <LoginToReserve next={here} />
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
        {openDays.length === 0 ? <Link href={withTrip(list, trip)} className="btn w-[calc(50%-4px)] flex-none">다른 메이트 보기</Link> : <a href="#reservation" className="btn btn-1 w-[calc(50%-4px)] flex-none">{dayOk ? `${Number(trip.day!.slice(5, 7))}월 ${Number(trip.day!.slice(8))}일 예약하기` : "날짜 선택하기"}</a>}
      </StickyBar>
      <SiteFooter />
      <div aria-hidden className="h-20 lg:hidden" />
      </HallQuoteProvider>
    </Blue>
  );
}
