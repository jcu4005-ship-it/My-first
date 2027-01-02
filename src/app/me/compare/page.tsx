import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Star } from "lucide-react";

import { AppBar } from "@/components/layout/app-bar";
import { Cover } from "@/components/media/cover";
import { SiteHeader } from "@/components/site-header";
import { kindOf, wordsOf } from "@/config/service-kind";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { formatMonthDay, formatPrice } from "@/lib/format";
import { hallInfoRows } from "@/lib/products/hall-info";
import { isHall, listQuote } from "@/lib/products/hall-quote";
import { getMyFavorites, getPublicOpenDays, getPublicProduct, getPublicReviews, type PublicProductDetail } from "@/lib/products/public-queries";
import { addDays, isValidIsoDay, kstToday } from "@/lib/products/schedule";
import { publicImageUrl } from "@/lib/storage/images";

export const metadata: Metadata = { title: "나란히 비교하기" };
export const instant = false;

const MAX = 6;

/** 저장한 같은 직군의 상품을 나란히 놓는다. 메이트가 적지 않은 값은 지어내지 않고 "적지 않음"으로 둔다 */
export default async function ComparePage({ searchParams }: PageProps<"/me/compare">) {
  const sp = await searchParams;
  const service = typeof sp.service === "string" && /^[a-z_]{1,40}$/.test(sp.service) ? sp.service : "";
  await requireActiveMember(`/me/compare?service=${service}`);
  const today = kstToday();
  const day = typeof sp.day === "string" && isValidIsoDay(sp.day) && sp.day >= today && sp.day <= addDays(today, 365) ? sp.day : undefined;
  const [favorites, tree] = await Promise.all([getMyFavorites(), getCategoryTree()]);
  const found = (await Promise.all(favorites.map((f) => getPublicProduct(f.slug)))).filter((p): p is PublicProductDetail => p !== null && p.category_slug === service).slice(0, MAX);
  if (found.length < 2) redirect("/me/favorites");
  const rows = await Promise.all(found.map(async (p) => {
    const [reviews, days] = await Promise.all([getPublicReviews(p.slug), day ? getPublicOpenDays(p.slug) : null]);
    return { p, reviews, open: days && days.includes(day!) };
  }));
  const words = wordsOf(service), none = <span className="text-muted-foreground">적지 않음</span>;
  const list = (xs: string[]) => (xs.length > 0 ? <ul className="flex flex-col gap-1">{xs.map((x, i) => <li key={i}>{x}</li>)}</ul> : none);
  const lines: [string, (r: (typeof rows)[number]) => React.ReactNode][] = [
    ...(day ? [[formatMonthDay(day), (r) => (r.open ? <b className="text-[#1e5a40]">예약 가능</b> : <span className="text-destructive">예약 불가</span>)] as (typeof lines)[number]] : []),
    [kindOf(service) === "space" ? "계약금" : "시작 가격", ({ p }) => <b className="text-[18px] tabular-nums">{p.starting_price == null ? "상담 후 결정" : formatPrice(p.starting_price)}</b>],
    ...(rows.some((r) => isHall(r.p)) ? [["예상 총액", ({ p }) => <b>{listQuote(p.hall_info).text}</b>] as (typeof lines)[number], ...["위치", "수용 인원", "식대", "대관료", "예식 간격"].map((label) => [label, ({ p }) => { const x = hallInfoRows(p.hall_info).find((h) => h.label === label); return x?.known ? x.text : none; }] as (typeof lines)[number])] : []),
    ["후기", ({ reviews }) => (reviews && reviews.product.count > 0 ? <span className="flex items-center gap-1"><Star aria-hidden className="size-4 fill-[#f0a92e] text-[#f0a92e]" />{reviews.product.avg} ({reviews.product.count}개)</span> : <span className="text-muted-foreground">아직 없음</span>)],
    ["진행한 예약", ({ reviews }) => `${reviews?.provider.completed ?? 0}건`],
    ["진행 시간", ({ p }) => p.service_duration || none],
    ["활동 지역", ({ p }) => (p.regions.length > 0 ? p.regions.join(", ") : none)],
    [words.includes, ({ p }) => list(p.inclusions)],
    ["옵션", ({ p }) => list(p.options.map((o) => `${o.name}${o.extra_price > 0 ? ` +${formatPrice(o.extra_price)}` : ""}`))],
    ["취소·변경 정책", ({ p }) => <span className="whitespace-pre-line">{p.cancellation_policy || none}</span>],
  ];
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-16" data-testid="compare-page">
        <AppBar back="/me/favorites" title={`${nameOf(tree.services, service)} 비교`} />
        <form action="/me/compare" method="get" className="flex items-end gap-2 pb-5 sm:max-w-md">
          <input type="hidden" name="service" value={service} />
          <label className="min-w-0 flex-1 text-[14px]">행사 날짜에 예약할 수 있는지도 보기<input type="date" name="day" min={today} max={addDays(today, 365)} defaultValue={day ?? ""} required className="mt-1 w-full" /></label>
          <button type="submit" className="btn min-h-[52px]!">확인하기</button>
        </form>
        <div className="-mx-5 overflow-x-auto px-5" tabIndex={0} role="region" aria-label="비교표, 옆으로 밀어서 봅니다">
          <table className="compare" data-n={rows.length}>
            <thead>
              <tr>{rows.map(({ p }) => (
                <th key={p.slug} scope="col">
                  <Link href={`/products/${p.slug}`} className="card block" data-testid="compare-item">
                    <span className="relative block aspect-[4/5] overflow-hidden rounded-[20px] bg-muted"><Cover src={publicImageUrl("product-photos", p.photos[0]?.path)} alt="" service={service} sizes="(min-width: 1024px) 320px, 50vw" /></span>
                    <span className="mt-3 block text-[18px] leading-[1.4] font-semibold! break-keep">{p.title}</span>
                    <span className="block text-[16px] font-normal text-muted-foreground">{p.provider.name}</span>
                  </Link>
                </th>
              ))}</tr>
            </thead>
            {lines.map(([label, cell]) => (
              <tbody key={label}>
                <tr><th scope="rowgroup" colSpan={rows.length}><span>{label}</span></th></tr>
                <tr>{rows.map((r) => <td key={r.p.slug}>{cell(r)}</td>)}</tr>
              </tbody>
            ))}
            <tbody><tr>{rows.map(({ p }) => <td key={p.slug}><Link href={`/plan?${new URLSearchParams([["event", p.event_type_slug ?? "wedding"], ["add", service], ["pin", p.slug], ...(day ? [["day", day], ["edit", "1"]] : [])])}`} className="btn mt-4 w-full px-2!">구성에 넣기<span className="sr-only"> {p.title}</span></Link></td>)}</tr></tbody>
          </table>
        </div>
      </main>
    </>
  );
}
