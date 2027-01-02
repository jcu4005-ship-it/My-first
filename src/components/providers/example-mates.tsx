import Image from "next/image";
import Link from "next/link";

import { Cover } from "@/components/media/cover";
import { HallQuote, HallQuoteProvider } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import { listShape } from "@/components/providers/mate-card";
import { Sheet } from "@/components/ui/sheet";
import { EXAMPLE_MATES, EXAMPLE_MIX, type ExampleMate } from "@/config/example-mates";
import { mood } from "@/config/mood";
import { kindOf } from "@/config/service-kind";
import { formatPrice, formatShort } from "@/lib/format";
import { hallLine, listQuote } from "@/lib/products/hall-quote";

const Tag = () => <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-0.5 text-[14px] font-semibold! text-[#241a20]">예시</span>;

function Card({ m, name, service, guests, first, shape }: { m: ExampleMate; name: string; service: string; guests?: number; first: boolean; shape: string }) {
  const photo = m.photo && <Image src={mood(m.photo[0])} alt="" fill priority={first} sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" style={{ objectPosition: m.photo[1] }} />;
  return (
    <Sheet label={name} title={name} testId="example-mate" triggerClass="card" trigger={
      <>
        <span className="mate-photo-box">{photo || <Cover alt="" service={service} />}{shape !== "lines" && <Tag />}</span>
        <span className="mate-text">
          {shape === "lines" && <span className="mate-line">{m.intro}</span>}
          <span className="mate-name">{name}</span>
          <span className="mate-sub">{m.hall ? hallLine(m.hall.info, false) : `${m.place}, ${m.title}`}</span>
          <span className="mate-price">{m.hall ? listQuote(m.hall.info, guests).text : `${formatShort(m.price)}부터`}<span className="ml-1.5 text-[14px] font-normal text-muted-foreground">예시 가격</span></span>
        </span>
      </>
    }>
      <div className="relative h-[240px] overflow-hidden bg-muted">{photo || <Cover alt="" service={service} />}<Tag /></div>
      <p className="mt-4 text-[16px] leading-[1.6] font-semibold! break-keep" data-testid="example-note">예시 화면입니다. 실제 메이트가 아니어서 예약할 수 없습니다.</p>
      <p className="mt-4 text-[20px] font-semibold!">{m.title}</p>
      <p className="text-[16px] text-muted-foreground">{m.hall ? hallLine(m.hall.info) : m.place}</p>
      <p className="mt-3 text-[16px] leading-[1.6] break-keep">{m.intro}</p>
      {m.hall
        ? <HallQuoteProvider info={m.hall.info}><HallQuote total /><HallTerms terms={m.hall.terms} mealType={m.hall.info.meal_type} /></HallQuoteProvider>
        : <p className="mt-4 flex justify-between gap-4 border-y border-border py-3.5 text-[16px]"><span className="text-muted-foreground">예시 가격</span><span className="font-semibold!">{formatPrice(m.price)}부터</span></p>}
      <h3 className="mt-6 text-[18px]! font-semibold!">포함 내용</h3>
      <ul className="mt-1 text-[16px]">{m.includes.map((x) => <li key={x} className="border-b border-border py-3">{x}</li>)}</ul>
      {m.options && <><h3 className="mt-6 text-[18px]! font-semibold!">옵션</h3><ul className="mt-1 text-[16px]">{m.options.map(([x, p]) => <li key={x} className="flex justify-between gap-4 border-b border-border py-3"><span>{x}</span><span className="text-muted-foreground">+{formatPrice(p)}</span></li>)}</ul></>}
      <Link href="/join" className="btn mt-6 w-full">메이트 입점 안내 보기</Link>
    </Sheet>
  );
}

/** 고른 지역과 가격에 맞는 예시인지. 온라인과 전국 배송은 어느 지역에나 맞는다 */
const fits = (m: ExampleMate, guests?: number, region?: string, min?: number, max?: number) => {
  const price = m.hall ? listQuote(m.hall.info, guests).total ?? m.price : m.price;
  return (!region || m.place.includes(region) || /^(전국|온라인)/.test(m.place)) && (min === undefined || price >= min) && (max === undefined || price <= max);
};

/** 메이트가 아직 없는 직군에 예시를 보여 준다. 고른 지역과 가격에 맞는 예시가 없으면 없다고 알린다 (I1) */
export function ExampleMates({ category, names, guests, region, min, max, clearRegion, clearPrice }: { category?: string; names: Map<string, string>; guests?: number; region?: string; /** 원 */ min?: number; max?: number; /** 지역 조건만 지운 주소 */ clearRegion: string; clearPrice: string }) {
  const all = category
    ? (EXAMPLE_MATES[category] ?? []).map((m, i) => ({ key: `${category}${i}`, service: category, m, name: `예시 ${names.get(category) ?? "메이트"} ${"AB"[i]}` }))
    : EXAMPLE_MIX.filter((s) => names.has(s)).map((s) => ({ key: s, service: s, m: EXAMPLE_MATES[s][0], name: `예시 ${names.get(s)}` }));
  if (all.length === 0) return null;
  const rows = all.filter((r) => fits(r.m, guests, region, min, max));
  if (rows.length === 0) {
    const byRegion = region && !all.some((r) => fits(r.m, guests, region));
    return (
      <div className="border-y border-border py-8" data-testid="example-none">
        <p className="text-[20px] font-semibold! break-keep">{byRegion ? `${region}에는 아직 메이트가 없습니다` : "이 가격에는 아직 메이트가 없습니다"}</p>
        <Link href={byRegion ? clearRegion : clearPrice} className="btn mt-4">{byRegion ? "전국에서 보기" : "가격 조건 지우기"}</Link>
      </div>
    );
  }
  const shape = listShape(category ? kindOf(category) : null);
  return (
    <section data-testid="example-mates" aria-label="예시 메이트">
      <p className="mb-5 border-l-[3px] border-[var(--brand)] pl-3 text-[16px] leading-[1.6] break-keep"><b>모두 예시입니다.</b> 실제 메이트가 아닙니다.</p>
      <ul className={`mates mates-${shape}`}>{rows.map((r, i) => <li key={r.key} className="relative" data-bare={r.m.photo ? undefined : true}><Card m={r.m} name={r.name} service={r.service} shape={shape} guests={guests} first={i === 0} /></li>)}</ul>
    </section>
  );
}
