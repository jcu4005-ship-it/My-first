"use client";

import Link from "next/link";
import { useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Cover } from "@/components/media/cover";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { budgetNote, replaceInSelection, selectionTotal, type PlanCandidate, type PlanCombo } from "@/lib/plans/compose";
import type { PlanInput } from "@/lib/plans/input";
import { publicImageUrl } from "@/lib/storage/images";
import { cn } from "@/lib/utils";

import { savePlanAction } from "./actions";

function Budget({ total, budget }: { total: number; budget: number | null }) {
  const note = budgetNote(total, budget);
  return note && <span className={note.over ? "text-sm font-semibold text-destructive" : "text-sm text-muted-foreground"}>{note.text}</span>;
}

function Row({ c }: { c: PlanCandidate }) {
  return (
    <span className="flex min-w-0 flex-1 gap-3.5">
      <span className="relative block h-[104px] w-[84px] shrink-0 overflow-hidden rounded-xl bg-muted">
        <Cover src={publicImageUrl("product-photos", c.cover_path)} alt="" word={c.provider_name} seed={c.slug} sizes="84px" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="line-clamp-2 text-[18px] leading-snug font-bold tracking-[-0.03em] break-keep">{c.title}</span>
        <span className="mt-0.5 truncate text-sm text-muted-foreground">{c.provider_name}{c.team.length > 0 ? ` 외 ${c.team.length}명 (팀 상품)` : ""}</span>
        <span className="mt-0.5 text-sm"><strong>{formatPrice(c.starting_price)}</strong>{c.price_type === "consult" && " · 유료 상담"}{c.rating_avg != null && <span className="text-muted-foreground"> · ★ {c.rating_avg} ({c.review_count})</span>}</span>
      </span>
    </span>
  );
}

/** 추천 구성 고르기 + 분야별 상품 바꾸기 + 옵션 + 합계 + 저장. 금액은 안내용이고 저장·예약 때 서버가 다시 계산한다 */
export function PlanBuilder({ input, query, combos, candidates, categoryNames, missing, loggedIn }: {
  input: PlanInput; query: string; combos: PlanCombo[]; candidates: PlanCandidate[]; categoryNames: Record<string, string>; missing: string[]; loggedIn: boolean;
}) {
  const [slugs, setSlugs] = useState(combos[0].slugs);
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [state, formProps, pending] = useDirectFormAction(savePlanAction);
  const bySlug = new Map(candidates.map((c) => [c.slug, c]));
  const selection = slugs.map((slug) => ({ slug, options: options[slug] ?? [] }));
  const total = selectionTotal(selection, candidates);
  const isCombo = (c: PlanCombo) => c.slugs.length === slugs.length && c.slugs.every((s) => slugs.includes(s));
  const covered = new Set(slugs.flatMap((s) => bySlug.get(s)?.covers ?? []));
  const label = (c: PlanCandidate) => c.covers.map((x) => categoryNames[x] ?? x).join(" + ");
  const toggleOption = (slug: string, name: string) => setOptions((prev) => {
    const cur = prev[slug] ?? [];
    return { ...prev, [slug]: cur.includes(name) ? cur.filter((o) => o !== name) : [...cur, name] };
  });

  return (
    <div className="mt-20" data-testid="plan-result">
      <h2 className="text-[26px]!">이렇게 모여요</h2>
      <ul className="mt-5 grid gap-3 sm:grid-cols-3">
        {combos.map((c) => (
          <li key={c.key}>
            <button type="button" onClick={() => { setSlugs(c.slugs); setOptions({}); }} aria-pressed={isCombo(c)} data-testid="plan-combo" data-key={c.key} data-total={c.total}
              className={cn("flex h-full w-full flex-col items-start rounded-2xl p-5 text-left", isCombo(c) ? "bg-[#1c1512] text-white [--muted-foreground:#d9cbc4] [--destructive:#ffc9bd]" : "bg-[#f3e6e0] hover:bg-[#ecd3c9]")}>
              <span className="text-[15px] font-semibold">{c.title}</span>
              <span className="mt-1 text-[26px] leading-tight font-semibold tracking-[-0.035em] tabular-nums">{formatPrice(c.total)}</span>
              <Budget total={c.total} budget={input.budget} />
              <span className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.reason}</span>
              <span className="mt-2 text-sm">{c.slugs.map((s) => bySlug.get(s)?.provider_name).join(" · ")}</span>
            </button>
          </li>
        ))}
      </ul>

      <h2 className="mt-12">담은 상품</h2>
      <p className="mt-1 text-sm text-muted-foreground">분야마다 다른 상품으로 바꾸거나 옵션을 더할 수 있어요.</p>
      <ul className="mt-5 flex flex-col gap-3" data-testid="plan-selected">
        {slugs.map((slug) => {
          const c = bySlug.get(slug)!;
          const others = candidates.filter((o) => o.slug !== slug && o.covers.some((x) => c.covers.includes(x)));
          return (
            <li key={slug} className="rounded-2xl bg-white p-4" data-testid="plan-item" data-title={c.title}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[#1c1512]">{label(c)}</span>
                <span className="flex gap-4 text-sm">
                  <Link href={`/products/${slug}`} target="_blank" className="inline-flex min-h-6 items-center underline underline-offset-4">상세·포트폴리오<span className="sr-only"> 새 창</span></Link>
                  {slugs.length > 1 && <button type="button" className="min-h-6 text-muted-foreground underline underline-offset-4" onClick={() => setSlugs((s) => s.filter((x) => x !== slug))}>빼기<span className="sr-only"> {c.title}</span></button>}
                </span>
              </div>
              <div className="mt-3 flex"><Row c={c} /></div>
              {(c.service_duration || c.price_note) && <p className="mt-2 text-sm text-muted-foreground">{[c.service_duration && `진행 ${c.service_duration}`, c.price_note].filter(Boolean).join(" · ")}</p>}
              {c.options.length > 0 && (
                <fieldset className="mt-3 flex flex-col gap-1">
                  <legend className="sr-only">{c.title} 옵션</legend>
                  {c.options.map((o) => (
                    <label key={o.name} className="flex min-h-9 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4" checked={(options[slug] ?? []).includes(o.name)} onChange={() => toggleOption(slug, o.name)} />
                      <span>{o.name}</span><span className="text-muted-foreground">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {others.length > 0 && (
                <details className="mt-3" data-testid="plan-swap">
                  <summary className="min-h-9 cursor-pointer text-sm font-semibold underline underline-offset-4">다른 상품 {others.length}개 보기</summary>
                  <ul className="mt-2 ">
                    {others.map((o) => (
                      <li key={o.slug} className="flex items-center gap-3 py-3">
                        <Row c={o} />
                        <Button type="button" size="sm" variant="outline" onClick={() => setSlugs((s) => replaceInSelection(s, o, candidates))} data-testid="plan-swap-button">바꾸기<span className="sr-only"> {o.title}</span></Button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
        {input.categories.filter((c) => !covered.has(c) && !missing.includes(c)).map((cat) => (
          <li key={cat} className="rounded-xl border border-dashed p-4" data-testid="plan-empty-slot">
            <p className="text-sm font-semibold">{categoryNames[cat]} <span className="font-normal text-muted-foreground">비어 있어요</span></p>
            <ul className="mt-1 ">
              {candidates.filter((o) => o.covers.includes(cat)).slice(0, 4).map((o) => (
                <li key={o.slug} className="flex items-center gap-3 py-3"><Row c={o} /><Button type="button" size="sm" variant="outline" onClick={() => setSlugs((s) => replaceInSelection(s, o, candidates))}>담기</Button></li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <section className="mt-6 border p-5" data-testid="plan-summary">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p><span className="block text-sm text-muted-foreground">예상 금액 ({slugs.length}개 상품)</span><strong className="text-[32px] leading-tight font-semibold tracking-[-0.035em] tabular-nums" data-testid="plan-total">{formatPrice(total)}</strong></p>
          <Budget total={total} budget={input.budget} />
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">전문가가 등록한 가격과 고른 옵션을 더한 금액이에요. 거리나 진행 시간에 따라 상담으로 달라질 수 있어요.</p>
        {loggedIn ? (
          <form {...formProps} className="mt-5 flex flex-col gap-4" data-testid="plan-save-form">
            <input type="hidden" name="items" value={JSON.stringify(selection)} />
            <input type="hidden" name="eventType" value={input.eventType} />
            <input type="hidden" name="day" value={input.day} />
            <input type="hidden" name="region" value={input.region} />
            <input type="hidden" name="budget" value={input.budget ?? ""} />
            {input.categories.map((c) => <input key={c} type="hidden" name="c" value={c} />)}
            {input.styles.map((s) => <input key={s} type="hidden" name="style" value={s} />)}
            <div>
              <label htmlFor="plan-venue" className="text-sm font-semibold">행사 장소 (선택)</label>
              <input id="plan-venue" name="venue" maxLength={100} placeholder="예: 마포구 ○○웨딩홀 3층" className="mt-2 h-12 w-full border px-3 text-[15px]" />
              <p className="mt-1 text-sm text-muted-foreground">예약을 신청한 전문가에게만 보여요.</p>
            </div>
            <div>
              <label htmlFor="plan-note" className="text-sm font-semibold">요청사항 (선택)</label>
              <textarea id="plan-note" name="note" rows={3} maxLength={500} placeholder="하객 수, 진행 순서, 원하는 느낌 등" className="mt-2 w-full border p-3 text-[15px]" />
              <p className="mt-1 text-sm text-muted-foreground">이름이나 연락처는 적지 말아 주세요.</p>
            </div>
            <label className="flex items-start gap-2.5 text-sm leading-relaxed">
              <input type="checkbox" name="ask" value="1" className="mt-1 size-4 shrink-0" />
              <span><strong className="font-semibold">조건에 맞는 전문가에게 참여 가능한지 물어보기</strong><br />날짜, 지역, 필요한 서비스, 분위기, 요청사항만 전해요. 이름, 예산, 상세 장소는 보이지 않아요.</span>
            </label>
            <div><Button type="submit" size="lg" disabled={pending} className="w-full" data-testid="plan-save">{pending ? "저장 중…" : "이 구성 저장하기"}</Button></div>
            <p className="text-sm text-muted-foreground">저장만으로는 예약되지 않아요. 다음 화면에서 확인하고 예약해요.</p>
            <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
          </form>
        ) : (
          <div className="mt-5">
            <Button asChild size="lg" className="w-full"><Link href={`/login?next=${encodeURIComponent(`/plan?${query}`)}`} data-testid="plan-login">로그인하고 저장하기</Link></Button>
          </div>
        )}
      </section>
    </div>
  );
}
