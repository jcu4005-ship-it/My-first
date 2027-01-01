import Image from "next/image";
import Link from "next/link";

import { Cover } from "@/components/media/cover";
import { HallQuote, HallQuoteProvider } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import { Sheet } from "@/components/ui/sheet";
import { EXAMPLE_MATES, EXAMPLE_MIX, type ExampleMate } from "@/config/example-mates";
import { mood } from "@/config/mood";
import { formatPrice } from "@/lib/format";
import { hallLine, listQuote } from "@/lib/products/hall-quote";
import { cn } from "@/lib/utils";

const Tag = () => <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-0.5 text-[14px] font-semibold! text-[#241a20]">예시</span>;

function Card({ m, name, service, guests, first, grid }: { m: ExampleMate; name: string; service: string; guests?: number; first: boolean; grid: boolean }) {
  const line = m.hall ? hallLine(m.hall.info, false) : `${m.place}, ${m.title}`;
  const photo = m.photo && <Image src={mood(m.photo[0])} alt="" fill priority={first} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw" className="object-cover" style={{ objectPosition: m.photo[1] }} />;
  return (
    <Sheet label={name} title={name} testId="example-mate" triggerClass="card block w-full text-left leading-[1.5]!" trigger={
      <>
        <span className={cn("relative block overflow-hidden rounded-[20px] bg-muted", grid ? "aspect-square" : "aspect-[16/10]")}>{photo || <Cover alt="" service={service} />}<Tag /></span>
        <span className="mt-2.5 block">
          <span className={cn("line-clamp-2 font-semibold! break-keep", grid ? "text-[16px] leading-[1.4]!" : "text-[19px]")}>{name}</span>
          <span className={cn("block truncate text-muted-foreground", grid ? "text-[14px]" : "text-[16px]")}>{line}</span>
          <span className={cn("mt-0.5 block font-semibold! text-[var(--brand)]", grid ? "text-[16px]" : "text-[18px]")}>{m.hall ? listQuote(m.hall.info, guests).text : `${formatPrice(m.price)}부터`}</span>
          <span className="block text-[14px] text-muted-foreground">예시 가격</span>
        </span>
      </>
    }>
      <div className="relative h-[220px] overflow-hidden rounded-[20px] bg-muted">{photo || <Cover alt="" service={service} />}<Tag /></div>
      <p className="mt-4 text-[16px] leading-[1.6] font-semibold! break-keep" data-testid="example-note">예시 화면입니다. 실제 메이트가 아니어서 예약할 수 없습니다.</p>
      <p className="mt-4 text-[19px] font-semibold!">{m.title}</p>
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

/** 메이트가 아직 없는 직군에 예시를 보여 준다. 예시가 없는 직군이면 아무것도 그리지 않는다 */
export function ExampleMates({ category, names, guests, grid = false }: { category?: string; names: Map<string, string>; guests?: number; /** 휴대폰에서도 두 줄로 */ grid?: boolean }) {
  const rows = category
    ? (EXAMPLE_MATES[category] ?? []).map((m, i) => ({ key: `${category}${i}`, service: category, m, name: `예시 ${names.get(category) ?? "메이트"} ${"AB"[i]}` }))
    : EXAMPLE_MIX.filter((s) => names.has(s)).map((s) => ({ key: s, service: s, m: EXAMPLE_MATES[s][0], name: `예시 ${names.get(s)}` }));
  if (rows.length === 0) return null;
  return (
    <section data-testid="example-mates" aria-label="예시 메이트">
      <p className="mb-5 rounded-2xl bg-notice px-4 py-3 text-[16px] leading-[1.6] break-keep"><b>모두 예시입니다.</b> 실제 메이트가 아닙니다.</p>
      <ul className={cn("grid gap-y-7 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-3", grid && "grid-cols-2 gap-x-3 lg:grid-cols-4")}>{rows.map((r, i) => <li key={r.key}><Card m={r.m} name={r.name} service={r.service} grid={grid} guests={guests} first={i === 0} /></li>)}</ul>
    </section>
  );
}
