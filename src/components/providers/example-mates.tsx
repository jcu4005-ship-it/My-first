import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { HallQuote, HallQuoteProvider } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import { Sheet } from "@/components/ui/sheet";
import { EXAMPLE_MATES, EXAMPLE_MIX, type ExampleMate } from "@/config/example-mates";
import { mood } from "@/config/mood";
import { formatPrice } from "@/lib/format";
import { hallLine, listQuote } from "@/lib/products/hall-quote";
import { cn } from "@/lib/utils";

const Tag = () => <span className="absolute top-3 left-3 bg-white px-2.5 py-0.5 text-[14px] font-semibold! text-[#161514]">예시</span>;

function Card({ m, name, guests, first }: { m: ExampleMate; name: string; guests?: number; first: boolean }) {
  const line = m.hall ? hallLine(m.hall.info, false) : `${m.place}, ${m.title}`;
  const photo = m.photo && <Image src={mood(m.photo[0])} alt="" fill priority={first} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw" className="object-cover" style={{ objectPosition: m.photo[1] }} />;
  return (
    <Sheet label={name} title={name} testId="example-mate" triggerClass="card mb-[26px] block w-full text-left leading-[1.55]!" trigger={
      <>
        {photo && <span className="relative -mx-5 mb-3.5 block h-[216px] overflow-hidden bg-muted sm:mx-0">{photo}<Tag /></span>}
        <span className={cn("block", !photo && "border-t border-border pt-4")}>
          <span className="flex items-center justify-between gap-2"><span className="truncate text-[19px] font-semibold!">{name}</span><ChevronRight aria-hidden className="size-5 shrink-0" strokeWidth={1.6} /></span>
          <span className="block truncate text-[16px] text-muted-foreground">{line}</span>
          <span className="mt-1 block text-[16px] font-semibold!">{m.hall ? listQuote(m.hall.info, guests).text : `${formatPrice(m.price)}부터`} <span className="text-[14px] font-normal! text-muted-foreground">(예시 가격)</span></span>
        </span>
      </>
    }>
      {photo && <div className="relative h-[220px] overflow-hidden bg-muted">{photo}<Tag /></div>}
      <p className="mt-4 text-[15px] leading-[1.6] font-semibold! break-keep" data-testid="example-note">예시 화면입니다. 실제 메이트가 아니어서 예약할 수 없습니다.</p>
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
export function ExampleMates({ category, names, guests }: { category?: string; names: Map<string, string>; guests?: number }) {
  const rows = category
    ? (EXAMPLE_MATES[category] ?? []).map((m, i) => ({ key: `${category}${i}`, m, name: `예시 ${names.get(category) ?? "메이트"} ${"AB"[i]}` }))
    : EXAMPLE_MIX.filter((s) => names.has(s)).map((s) => ({ key: s, m: EXAMPLE_MATES[s][0], name: `예시 ${names.get(s)}` }));
  if (rows.length === 0) return null;
  return (
    <section data-testid="example-mates" aria-label="예시 메이트">
      <div className="mb-5 bg-notice px-4 py-3 text-[15px] leading-[1.6] break-keep">
        <p className="font-semibold!">메이트가 곧 입점합니다</p>
        <p className="text-muted-foreground">아래는 입점하면 이렇게 보인다는 예시입니다. 이름과 가격, 사진은 실제가 아닙니다.</p>
      </div>
      <ul className="sm:grid sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-3">{rows.map((r, i) => <li key={r.key}><Card m={r.m} name={r.name} guests={guests} first={i === 0} /></li>)}</ul>
    </section>
  );
}
