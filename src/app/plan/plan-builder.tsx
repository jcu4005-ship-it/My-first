"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { ServiceFace, type ServicePhoto } from "@/components/layout/service-face";
import { Cover } from "@/components/media/cover";
import { Button } from "@/components/ui/button";
import { Go } from "@/components/ui/go";
import { HALL } from "@/config/wedding";
import { BudgetBar, Programme, share } from "@/components/plans/programme";
import { formatMonthDay, formatPrice } from "@/lib/format";
import { isHall } from "@/lib/products/hall-quote";
import { buildPlanTable, canAdd, cheaper, pickPlan, selectionTotal, shortWon, splitByPins, type PlanCandidate } from "@/lib/plans/compose";
import { MAN_MIN, SCALE_END, manToPos, posToMan, stepMan } from "@/lib/plans/budget-scale";
import { PLAN_MAX_CATEGORIES, type PlanInput } from "@/lib/plans/input";
import { publicImageUrl } from "@/lib/storage/images";
import { cn } from "@/lib/utils";

import { savePlanAction } from "./actions";
import { MateSheet } from "./mate-sheet";

const DEFAULT_MAN = 500;

/** 메이트 한 줄. 누르면 소개와 포트폴리오가 열린다. against: 지금 고른 상품의 가격 (바꾸면 얼마나 달라지는지 적는다) */
function Mate({ c, onOpen, against }: { c: PlanCandidate; onOpen: (c: PlanCandidate) => void; against?: number }) {
  const diff = against === undefined ? 0 : c.starting_price - against;
  return (
    <button type="button" onClick={() => onOpen(c)} className="row min-w-0 flex-1 gap-4!" aria-haspopup="dialog" data-testid="plan-mate">
      <span className="relative block h-[88px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-muted"><Cover src={publicImageUrl("product-photos", c.cover_path)} alt="" service={c.covers[0]} sizes="72px" /></span>
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="line-clamp-2 text-[18px] leading-[1.4] font-semibold! break-keep">{c.title}</span>
        <span className="truncate text-[16px] text-muted-foreground">{c.provider_name}{c.team.length > 0 ? ` 외 ${c.team.length}명 (팀 상품)` : ""}</span>
        {(c.rating_avg != null || c.price_type === "consult") && <span className="text-[14px] text-muted-foreground">{[c.price_type === "consult" && "유료 상담", c.rating_avg != null && `후기 ${c.rating_avg} (${c.review_count}개)`].filter(Boolean).join(", ")}</span>}
        {against !== undefined && <span className="text-[16px] tabular-nums">{isHall(c) && "계약금 "}{shortWon(c.starting_price)} <span className="text-muted-foreground">{diff === 0 ? "같은 금액" : diff > 0 ? `${shortWon(diff)} 더` : `${shortWon(-diff)} 덜`}</span></span>}
        <span className="sr-only">소개·포트폴리오 보기</span>
      </span>
      <Go />
    </button>
  );
}

/** 예산 선 + 직군 + 구성안을 한 화면에. 금액은 메이트가 등록한 가격만 쓰고, 저장·예약 때 서버가 다시 계산한다 */
export function PlanBuilder({ input, services, excluded, hall, candidates, busy, recruiting, pinned, loggedIn }: { /** 공개된 상품이 아직 하나도 없다 */ recruiting: boolean; /** 이 지역에 메이트는 있지만 이 날짜가 찬 직군 */ busy: string[]; /** 주소에 담겨 온, 정해 둔 상품 */ pinned: string[]; excluded: { slug: string; name: string }[]; hall: string; input: PlanInput; services: { slug: string; name: string; photo: ServicePhoto }[]; candidates: PlanCandidate[]; loggedIn: boolean }) {
  const [man, setMan] = useState(input.budget === null ? DEFAULT_MAN : input.budget / 10_000);
  const [decided, setDecided] = useState(input.budget !== null);
  const [cats, setCats] = useState(input.categories);
  const [pins, setPins] = useState<string[]>(pinned.filter((s) => candidates.some((c) => c.slug === s)));
  const lostPin = pinned.some((s) => !candidates.some((c) => c.slug === s));
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [swap, setSwap] = useState<string | null>(null); // 다른 메이트를 펼쳐 둔 직군
  const [opened, setOpened] = useState<PlanCandidate | null>(null); // 소개를 열어 본 메이트
  const closeSheet = useCallback(() => setOpened(null), []);
  const [state, formProps, pending] = useDirectFormAction(savePlanAction);

  const dragging = useRef(false); // 손가락으로 끄는 중
  const at = manToPos(man);
  const slide = (pos: number) => {
    // 방향키·화면 읽기는 자리가 조금만 움직인다. 그때도 눈금 한 칸은 반드시 바뀌게 한다
    setMan(!dragging.current && pos !== at && posToMan(pos) === posToMan(at) ? stepMan(man, pos > at) : posToMan(pos));
    setDecided(true);
  };

  const budget = decided && man >= 1 ? man * 10_000 : null;
  const calm = useDeferredValue(budget); // 숫자는 바로, 구성은 바로 뒤따라 바뀐다
  const base = useMemo(() => splitByPins(candidates, cats, pins), [candidates, cats, pins]);
  const table = useMemo(() => buildPlanTable(base.pool, base.need), [base]);
  const pinnedSelection = base.pinned.map((c) => ({ slug: c.slug, options: options[c.slug] ?? [] }));
  const held = selectionTotal(pinnedSelection, candidates);
  const auto = pickPlan(table, calm === null ? null : calm - held);
  const chosen = [...base.pinned, ...(auto?.slugs ?? []).map((s) => base.pool.find((c) => c.slug === s)!)];
  const selection = chosen.map((c) => ({ slug: c.slug, options: options[c.slug] ?? [] }));
  const total = selectionTotal(selection, candidates);
  const left = budget === null ? null : budget - total;
  const nameOf = (slug: string) => services.find((s) => s.slug === slug)?.name ?? slug;
  const leftText = left === null ? "" : left === 0 ? "잔여 없음" : left > 0 ? `잔여 ${shortWon(left)}` : `초과 ${shortWon(-left)}`;

  const empty = cats.filter((cat) => !chosen.some((c) => c.covers.includes(cat)));
  /** 비어 있는 이유: 예산, 이 날짜, 이 지역 */
  const whyEmpty = (cat: string) => (candidates.some((o) => o.covers.includes(cat)) ? "money" : busy.includes(cat) ? "day" : "region");
  const same = chosen.length === 0 && new Set(empty.map(whyEmpty)).size === 1 ? whyEmpty(empty[0]) : null;
  const more = left !== null && left > 0 && cats.length < PLAN_MAX_CATEGORIES ? canAdd(candidates, cats, services.map((s) => s.slug), left).slice(0, 4) : [];
  const less = left !== null && left < 0 ? cheaper(chosen, candidates, cats).slice(0, 3) : [];

  const query = new URLSearchParams([["event", input.eventType], ["day", input.day], ["region", input.region], ...(hall ? [["hall", hall]] : []), ...excluded.filter((x) => x.slug !== HALL).map((x) => ["inc", x.slug]), ...cats.map((c) => ["c", c]), ...input.styles.map((s) => ["style", s]), ...base.pinned.map((c) => ["pin", c.slug]), ["budget", budget === null ? "none" : String(man)]]).toString();
  useEffect(() => { // 새로고침하거나 로그인하고 돌아와도 고른 값이 남는다
    const t = setTimeout(() => window.history.replaceState(window.history.state, "", `/plan?${query}`), 400);
    return () => clearTimeout(t);
  }, [query]);

  const full = cats.length >= PLAN_MAX_CATEGORIES;
  const toggle = (slug: string) => {
    if (cats.includes(slug)) { if (cats.length > 1) setCats(cats.filter((c) => c !== slug)); } else if (!full) setCats([...cats, slug]);
  };
  const pin = (c: PlanCandidate) => setPins((prev) => [...prev.filter((s) => !base.pinned.find((p) => p.slug === s)?.covers.some((x) => c.covers.includes(x))), c.slug]);
  const toggleOption = (c: PlanCandidate, name: string) => {
    const cur = options[c.slug] ?? [];
    if (!pins.includes(c.slug)) pin(c); // 옵션까지 고른 메이트는 예산을 바꿔도 그대로 둔다
    setOptions({ ...options, [c.slug]: cur.includes(name) ? cur.filter((o) => o !== name) : [...cur, name] });
  };
  const browse = (cat: string) => `/providers?${new URLSearchParams([["event", input.eventType], ["category", cat], ["day", input.day], ["region", input.region]])}`; // 날짜와 지역을 그대로 들고 간다
  const costOf = (c: PlanCandidate) => selectionTotal([{ slug: c.slug, options: options[c.slug] ?? [] }], candidates);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-6 lg:grid lg:grid-cols-[256px_minmax(0,1fr)_264px] lg:items-start lg:gap-x-8 lg:pt-8">
      <div className="lg:sticky lg:top-24">
        <p className="flex items-center justify-between gap-4 text-[16px]"><span className="text-[18px] font-semibold!" data-testid="plan-when">{formatMonthDay(input.day)}, {input.region}</span><Link href={`/plan?${query}&edit=1`} className="btn px-3!">조건 바꾸기</Link></p>
        {excluded.length > 0 && <p className="mt-2 text-[14px] leading-[1.6] text-muted-foreground" data-testid="plan-excluded">예식장에 있어서 뺀 직군: {excluded.map((x) => x.name).join(", ")}</p>}

        <section aria-label="예산" className="mt-3" data-unset={!decided}>
          <div className="flex items-end justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-1.5">
              {decided ? (
                <input aria-label="예산 (만원, 숫자를 눌러 직접 입력)" inputMode="numeric" maxLength={6} value={man === 0 ? "" : man.toLocaleString("ko-KR")} onChange={(e) => setMan(Math.min(100_000, Number(e.target.value.replace(/\D/g, ""))))} onFocus={(e) => e.target.select()} onBlur={() => man === 0 && setMan(MAN_MIN)} id="plan-budget" data-testid="plan-budget"
                  className="serif h-[60px] text-[42px] leading-none" style={{ width: `${Math.max(2, man.toLocaleString("ko-KR").length) * 0.62}em` }} />
              ) : <span className="flex items-center serif h-[60px] text-[34px] leading-none">미정</span>}
              {decided && <span className="shrink-0 text-[18px]">만원</span>}
            </div>
            <label className="opt shrink-0" data-testid="plan-unsure"><input type="checkbox" checked={!decided} onChange={() => setDecided(!decided)} />예산을 아직 안 정했습니다</label>
          </div>
          <input type="range" min={0} max={SCALE_END} step={1} value={at} onPointerDown={() => { dragging.current = true; }} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }} onChange={(e) => slide(Number(e.target.value))} aria-label="예산 조절" aria-valuetext={`${man.toLocaleString("ko-KR")}만원`} data-testid="plan-range"
            className="line-range mt-1" style={{ "--at": at / SCALE_END } as React.CSSProperties} />
          <p className="grid grid-cols-3 text-[14px] text-muted-foreground"><span>100만원</span><span className="text-center">1,000만원</span><span className="text-right">5,000만원</span></p>
        </section>

        <fieldset className="mt-4">
          <legend className="text-[18px] font-semibold">필요한 직군 <span className="text-[14px] font-normal text-muted-foreground">5개까지</span></legend>
          <p role="status" className="mt-1 text-[16px] text-muted-foreground empty:hidden">{full ? "바꾸려면 고른 직군을 한 번 더 누르세요." : cats.length === 1 ? "직군은 하나 이상 있어야 합니다." : ""}</p>
          <div className="tiles pt-2 lg:grid-cols-3!" data-testid="plan-categories">
            {services.map((s) => {
              const on = cats.includes(s.slug);
              return <label key={s.slug} className="tile" data-slug={s.slug}><ServiceFace {...s}><input type="checkbox" checked={on} disabled={on ? cats.length === 1 : full} onChange={() => toggle(s.slug)} className="absolute top-1.5 left-1.5 z-10" /></ServiceFace></label>;
            })}
          </div>
        </fieldset>
      </div>

      <div className="lg:contents" data-testid="plan-result">
        <div className="mt-6 min-w-0 lg:mt-0">
        {lostPin && <p className="mb-3 border-l-[3px] border-[var(--brand)] pl-3 text-[16px] leading-[1.6] break-keep" role="status" data-testid="plan-pin-lost">골라 둔 상품은 이 날짜와 지역에 예약할 수 없어 뺐습니다.</p>}
        <Programme day={input.day} place={input.region} title={budget === null ? "구성안" : `${shortWon(budget)} 구성안`} titleId="plan-title">
        {chosen.length > 0 && <BudgetBar parts={chosen.map((c) => ({ key: c.slug, price: costOf(c) }))} budget={budget} />}
        {chosen.length > 0 && <p className="mt-2 text-center text-[14px] leading-[1.6] break-keep text-muted-foreground" data-testid="plan-reason">{left !== null && left < 0 ? "예산 안에 드는 구성이 없어 가장 가까운 금액으로 보여 드립니다." : chosen.every((c) => pins.includes(c.slug)) ? "직접 정한 상품으로 채웠습니다." : "후기와 예산을 기준으로 골랐습니다."}{empty.length > 0 && ` 아직 비어 있는 직군: ${empty.map(nameOf).join(", ")}.`}</p>}
        <ul className="mt-4" data-testid="plan-selected">
          {cats.map((cat) => {
            const c = chosen.find((x) => x.covers.includes(cat));
            const others = candidates.filter((o) => o.slug !== c?.slug && o.covers.includes(cat));
            // 아직 비어 있는 줄: 그 직군 목록으로 이어진다
            if (!c) {
              if (same) return null; // 모두 비었고 이유가 같으면 아래에서 한 번만 알린다 (K2)
              const why = whyEmpty(cat);
              const [text, go, href] = {
                money: ["예산 안에 드는 메이트가 없습니다", "목록에서 찾기", browse(cat)],
                day: [`${formatMonthDay(input.day)}에 예약할 수 있는 메이트가 없습니다`, "다른 날짜 보기", `/plan?${query}&edit=1`],
                region: [`${input.region}에는 아직 메이트가 없습니다`, "전국에서 찾기", `/providers?${new URLSearchParams([["event", input.eventType], ["category", cat], ["day", input.day]])}`],
              }[why];
              return <li key={cat} className="programme-line"><Link href={href} data-trip-clear={why === "region" ? "region" : undefined} className="row" data-testid="plan-browse" data-why={why}><span className="min-w-0 flex-1"><span className="block font-semibold!">{nameOf(cat)}</span><span className="block text-[14px] break-keep text-muted-foreground">{text}</span></span><span className="shrink-0 text-[16px] text-[var(--brand)]">{go}</span><Go /></Link></li>;
            }
            if (cats.find((x) => c.covers.includes(x)) !== cat) return null; // 팀 상품은 한 번만
            return (
              <li key={cat} className="programme-line" data-testid="plan-item" data-title={c.title}>
                <p className="programme-label"><span>{c.covers.map(nameOf).join(" + ")}{pins.includes(c.slug) && <span className="ml-2 text-[14px] text-[var(--brand)]">정해 둠</span>}</span><span className="tabular-nums">{isHall(c) && "계약금 "}{formatPrice(costOf(c))}<span className="ml-2 inline-block min-w-9 text-right text-[14px] font-normal text-muted-foreground">{share(costOf(c), total)}</span></span></p>
                <div key={c.slug} className="soft-in flex"><Mate c={c} onOpen={setOpened} /></div>
                {c.options.length > 0 && (
                  <fieldset>
                    <legend className="sr-only">{c.title} 추가 선택</legend>
                    {c.options.map((o) => (
                      <label key={o.name} className="opt">
                        <input type="checkbox" checked={(options[c.slug] ?? []).includes(o.name)} onChange={() => toggleOption(c, o.name)} />
                        <span>{o.name}</span><span className="ml-auto text-muted-foreground tabular-nums">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {others.length > 0 && <button type="button" className="btn mt-2" aria-expanded={swap === cat} onClick={() => setSwap(swap === cat ? null : cat)} data-testid="plan-swap">{swap === cat ? "다른 선택 접기" : `다른 선택 ${others.length}개 보기`}<span className="sr-only"> {nameOf(cat)}</span></button>}
                {swap === cat && <ul className="soft-in mt-3">
                  {others.map((o) => (
                    <li key={o.slug} className="border-t border-border py-3">
                      <Mate c={o} onOpen={setOpened} against={c.starting_price} />
                      <button type="button" className="btn mt-2" onClick={() => { setSwap(null); pin(o); }} data-testid="plan-swap-button">이 메이트로 바꾸기<span className="sr-only"> {o.title}</span></button>
                    </li>
                  ))}
                </ul>}
              </li>
            );
          })}
        </ul>

        {chosen.length > 0 && (
            <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-10 flex items-baseline justify-between gap-3 border-t-2 border-[var(--brand)] bg-white py-3 lg:bottom-0" data-testid="plan-summary">
              <p className="flex flex-wrap items-baseline gap-x-2.5"><span className="text-[14px] whitespace-nowrap text-muted-foreground">예상 합계</span><span className="price text-[24px] leading-tight font-semibold! whitespace-nowrap" data-testid="plan-total">{formatPrice(total)}</span></p>
              {left !== null && <p className={cn("text-[16px] whitespace-nowrap", left < 0 ? "text-destructive" : "text-muted-foreground")} data-testid="plan-left">{leftText}</p>}
            </div>
        )}
        </Programme>
        </div>
        {chosen.length > 0 ? (
          <div className="mt-6 lg:sticky lg:top-24 lg:mt-0" data-testid="plan-side">
            {/* PC에서는 식순지를 내려가며 봐도 예산이 어디에 쓰이는지 옆에 남는다. 휴대폰은 식순지의 각 줄에 같은 금액이 있다 */}
            <section className="hidden lg:block" aria-label="예산 쓰임">
              <h2>예산 쓰임</h2>
              <dl className="ledger spend mt-2">
                {chosen.map((c) => <div key={c.slug}><dt><i aria-hidden />{c.covers.map(nameOf).join(" + ")}</dt><dd>{shortWon(costOf(c))}</dd></div>)}
                {empty.map((cat) => <div key={cat} data-empty><dt><i aria-hidden />{nameOf(cat)}</dt><dd>비어 있음</dd></div>)}
                {left !== null && <div><dt className="font-semibold!">{left < 0 ? "예산을 넘은 금액" : "남은 예산"}</dt><dd className={left < 0 ? "text-destructive" : undefined}>{shortWon(Math.abs(left))}</dd></div>}
              </dl>
            </section>
            {more.length > 0 && (
              <section className="lg:mt-8" data-testid="plan-can-add">
                <h2>{shortWon(left!)} 안에서 더할 수 있는 직군</h2>
                <ul className="mt-2 border-t border-border">{more.map((m) => <li key={m.category} className="border-b border-border"><button type="button" className="row" onClick={() => toggle(m.category)} data-slug={m.category}><span className="min-w-0 flex-1"><span className="block font-semibold!">{nameOf(m.category)}</span><span className="block text-[16px] text-muted-foreground">{shortWon(m.from)}부터, {m.count}개</span></span><Plus aria-hidden className="size-5 shrink-0" /><span className="sr-only">구성에 더하기</span></button></li>)}</ul>
              </section>
            )}
            {left !== null && left < 0 && less.length === 0 && (
              <section className="lg:mt-8" data-testid="plan-lowest">
                <p className="text-[16px] leading-[1.6] break-keep">이 직군들로는 가장 낮은 금액입니다. 직군을 하나 빼거나 예산을 올려 주세요.</p>
                <button type="button" className="btn mt-3 w-full" onClick={() => setMan(Math.ceil(total / 10_000))}>예산을 {shortWon(Math.ceil(total / 10_000) * 10_000)}으로 올리기</button>
              </section>
            )}
            {less.length > 0 && (
              <section className="lg:mt-8" data-testid="plan-cheaper">
                <h2>금액을 줄이려면</h2>
                <ul className="mt-2 border-t border-border">{less.map(({ now, to, saving }) => <li key={now.slug} className="border-b border-border"><button type="button" className="row" onClick={() => pin(to)}><span className="min-w-0 flex-1"><span className="block font-semibold!">{shortWon(saving)} 줄이기</span><span className="block text-[16px] break-keep text-muted-foreground">{now.covers.map(nameOf).join(" + ")}, {to.provider_name} 선택</span></span><Go /></button></li>)}</ul>
              </section>
            )}
            <p className="mt-4 text-[14px] leading-[1.7] text-muted-foreground">아직 예약된 것은 아닙니다. 메이트가 등록한 가격을 더한 예상 금액이고, 메이트가 수락해야 확정됩니다.{chosen.some(isHall) && <strong className="font-semibold!" data-testid="plan-hall-note"> 웨딩홀은 계약금만 더했습니다. 대관료와 식대는 따로 듭니다.</strong>} 거리나 진행 시간에 따라 상담 후 달라질 수 있습니다.</p>
            {loggedIn ? (
              <form {...formProps} className="mt-4 flex flex-col gap-5" data-testid="plan-save-form">
                <input type="hidden" name="items" value={JSON.stringify(selection)} />
                <input type="hidden" name="eventType" value={input.eventType} />
                <input type="hidden" name="day" value={input.day} />
                <input type="hidden" name="region" value={input.region} />
                <input type="hidden" name="budget" value={budget ?? ""} />
                {cats.map((c) => <input key={c} type="hidden" name="c" value={c} />)}
                {input.styles.map((s) => <input key={s} type="hidden" name="style" value={s} />)}
                <details data-testid="plan-more">
                  <summary className="btn">장소·요청사항 적기 (선택)</summary>
                  <div className="soft-in flex flex-col gap-6 pt-3">
                    <div>
                      <label htmlFor="plan-venue" className="text-[14px] text-muted-foreground">행사 장소</label>
                      <input id="plan-venue" name="venue" maxLength={100} placeholder="예: 마포구 ○○웨딩홀 3층" className="h-12 w-full text-[16px]" />
                      <p className="mt-1 text-[14px] text-muted-foreground">예약을 신청한 메이트에게만 전달됩니다.</p>
                    </div>
                    <div>
                      <label htmlFor="plan-note" className="text-[14px] text-muted-foreground">요청사항</label>
                      <textarea id="plan-note" name="note" rows={3} maxLength={500} placeholder="하객 수, 진행 순서 등" className="mt-1 w-full py-2 text-[16px]" />
                      <p className="mt-1 text-[14px] text-muted-foreground">이름이나 연락처는 적지 말아 주세요.</p>
                    </div>
                    <label className="opt items-start! py-2 text-[16px]!">
                      <input type="checkbox" name="ask" value="1" className="mt-0.5" />
                      <span>조건에 맞는 메이트에게 참여 가능한지 물어보기<br /><span className="text-muted-foreground">날짜, 지역, 직군, 요청사항만 전달합니다. 이름, 예산, 상세 장소는 보이지 않습니다.</span></span>
                    </label>
                  </div>
                </details>
                <SubmitButton pending={pending} label="저장하고 예약하기" busyLabel="저장 중…" className="w-full" data-testid="plan-save" />
                <p className="text-[14px] text-muted-foreground">다음 화면에서 확인한 뒤 예약합니다.</p>
                <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
              </form>
            ) : (
              <Button asChild className="mt-5 w-full"><Link href={`/login?next=${encodeURIComponent(`/plan?${query}`)}`} data-testid="plan-login">로그인하고 예약하기</Link></Button>
            )}
          </div>
        ) : (
          <div className="pt-6 lg:pt-0" data-testid="plan-missing">
            <p className="text-[18px] font-semibold break-keep" data-recruiting={recruiting || undefined}>{recruiting ? "아직 메이트를 모집하고 있습니다" : same === "day" ? `${formatMonthDay(input.day)}에 예약할 수 있는 메이트가 없습니다` : same === "region" ? `${input.region}에는 아직 메이트가 없습니다` : "이 조건에 맞는 메이트가 아직 없습니다"}</p>
            {recruiting && <p className="mt-2 text-[16px] leading-[1.6] break-keep">메이트가 상품을 올리면 이 날짜와 예산으로 구성해 드립니다.</p>}
            <div className="mt-5 flex flex-col gap-2">
              {!recruiting && <Link href={`/plan?${query}&edit=1`} className="btn btn-1 w-full" data-testid="plan-change">{same === "day" ? "다른 날짜 보기" : same === "region" ? "다른 지역 보기" : "날짜·지역 바꾸기"}</Link>}
              <Link href={`/providers?event=${input.eventType}`} className={recruiting ? "btn btn-1 w-full" : "btn w-full"} data-testid="plan-browse-all">{recruiting ? "직군과 예시 먼저 보기" : "직군 목록 보기"}</Link>
            </div>
          </div>
        )}
      </div>
      {opened && <MateSheet key={opened.slug} c={opened} picked={chosen.some((x) => x.slug === opened.slug)} onPick={() => { setSwap(null); pin(opened); }} onClose={closeSheet} />}
    </div>
  );
}
