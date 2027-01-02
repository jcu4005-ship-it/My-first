import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { bookPlanAction, closePlanAction } from "@/app/plan/actions";
import { AppBar } from "@/components/layout/app-bar";
import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { Cover } from "@/components/media/cover";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { VenueCheck } from "@/components/layout/venue-check";
import { needsVenueCheck } from "@/config/wedding";
import { requireActiveMember } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { BudgetBar, Programme, share } from "@/components/plans/programme";
import { formatMonthDay, formatPrice } from "@/lib/format";
import { budgetNote } from "@/lib/plans/compose";
import { PLAN_STATUS_LABEL, RESPONSE_LABEL, RESPONSE_TONE, getMyEventPlans } from "@/lib/plans/queries";
import { planMoney, planSteps, planSummary } from "@/lib/plans/progress";
import { EXPIRED_LABEL, PRICE_LABEL, RESERVATION_STATUS_LABEL, getMyPayments, getMyReservations, reservationLabel } from "@/lib/products/reservations";
import { publicImageUrl } from "@/lib/storage/images";

export const metadata: Metadata = { title: "행사 구성 확인" };
export const instant = false;

export default async function PlanDetailPage({ params, searchParams }: PageProps<"/me/plans/[id]">) {
  const { id } = await params;
  await requireActiveMember(`/me/plans/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [[p], tree, reservations, payments] = await Promise.all([getMyEventPlans(id), getCategoryTree(), getMyReservations().catch(() => []), getMyPayments().catch(() => new Map<string, { amount: number | null }>())]);
  if (!p) notFound();
  const sp = await searchParams;
  const steps = p.status === "booked" ? planSteps(p, reservations) : [];
  const money = planMoney(p.items, steps, (r) => payments.get(r)?.amount);
  const total = money.live; // 거절·취소된 예약은 빼고 센다
  const note = budgetNote(total, p.budget);
  // 마감이라도 내가 그날 이미 예약한 메이트면 "예약 마감"이 아니라 내 예약 상태를 보여 준다 (J1)
  const own = new Map(reservations.filter((r) => r.event_day === p.event_day && (r.status === "requested" || r.status === "awaiting_payment" || r.status === "accepted")).map((r) => [r.product_slug, r]));
  const mineItems = p.status === "open" ? p.items.filter((i) => own.has(i.slug)) : [];
  const closedItems = p.items.filter((i) => !i.open && !own.has(i.slug));
  const inPlan = new Set(p.items.map((i) => i.slug));
  const others = p.responses.filter((r) => !inPlan.has(r.product_slug) && r.response !== "pending");
  const waiting = p.responses.filter((r) => r.response === "pending").length;
  const booked = steps.some((s) => s.status !== null);
  const sum = planSummary(steps);
  const gone = p.items.flatMap((i) => { const at = steps.find((s) => s.slug === i.slug)?.status; return at === "declined" || at === "cancelled" ? [i] : []; });
  const again = `/plan?${new URLSearchParams([["event", p.event_type_slug], ["day", p.event_day], ["region", p.region], ...p.category_slugs.map((c) => ["c", c]), ...p.styles.map((s) => ["style", s]), ...(p.budget ? [["budget", String(Math.floor(p.budget / 10_000))]] : []), ...p.items.filter((i) => i.open).map((i) => ["pin", i.slug])] as [string, string][])}`;
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="plan-detail" data-status={p.status}>
        <AppBar back="/me/plans" title={`${p.event_type_name} 구성`}><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></AppBar>
        {sp.saved === "1" && p.status === "open" && <p className="mt-5 rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="plan-saved">구성을 저장했습니다. 아직 예약된 것은 아닙니다. 아래에서 확인하고 예약해 주세요.</p>}

        {sum && (
          <section className="mt-3" data-testid="plan-progress" aria-label="예약 진행">
            <p className="text-[20px] leading-[1.45] font-semibold! break-keep">{sum}</p>
            <div aria-hidden className="stages mt-3">{steps.map((s) => <i key={s.slug} data-at={s.status ?? undefined} />)}</div>
            {gone.map((i) => <Link key={i.slug} href={`/providers?${new URLSearchParams([["event", p.event_type_slug], ["category", tree.services.find((s) => s.name === i.category_name)?.slug ?? ""], ["day", p.event_day], ["region", p.region]])}`} className="row mt-2 border-b border-border" data-testid="plan-replace"><span><span className="block font-semibold!">다른 {i.category_name} 찾기</span><span className="block text-[16px] text-muted-foreground">같은 날짜와 지역으로 봅니다</span></span><Go /></Link>)}
          </section>
        )}
        <Programme day={p.event_day} place={[p.region, p.venue].filter(Boolean).join(", ")} title={`${p.event_type_name} 구성`} className="mt-4">
          <BudgetBar parts={p.items.filter((i) => !gone.includes(i)).map((i) => ({ key: i.slug, price: money.prices.get(i.slug)! }))} budget={p.budget} />
          {(p.styles.length > 0 || p.note) && <div className="mt-3 text-center text-[16px] leading-[1.6]">{p.styles.length > 0 && <p>{p.styles.join(", ")}</p>}{p.note && <p className="whitespace-pre-line text-muted-foreground">{p.note}</p>}</div>}
          <ul className="mt-4">
            {p.items.map((i) => (
              <li key={i.slug} className="programme-line" data-testid="plan-detail-item">
                <p className="programme-label"><span>{i.category_name}</span><span className="tabular-nums">{gone.includes(i) ? <s className="text-muted-foreground">{formatPrice(money.prices.get(i.slug)!)}</s> : <>{formatPrice(money.prices.get(i.slug)!)}<span className="ml-2 inline-block min-w-9 text-right text-[14px] font-normal text-muted-foreground">{share(money.prices.get(i.slug)!, total)}</span></>}</span></p>
                <Link href={`/products/${i.slug}`} className="row gap-4! py-2">
                  <span className="relative block h-[88px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-muted"><Cover src={publicImageUrl("product-photos", i.cover_path)} alt="" service={tree.services.find((s) => s.name === i.category_name)?.slug} sizes="72px" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[18px] leading-[1.4] font-semibold! break-keep">{i.title}</span>
                    <span className="block text-[16px] text-muted-foreground">{i.provider_name}{i.options.length > 0 ? `, 옵션 ${i.options.join(", ")}` : ""}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      {p.status === "open" && (own.has(i.slug) ? <StatusPill tone={own.get(i.slug)!.status === "accepted" ? "ok" : "accent"}>내 예약: {reservationLabel(own.get(i.slug)!)}</StatusPill> : <StatusPill tone={i.open ? "ok" : "warn"}>{i.open ? "날짜 예약 가능" : "예약 마감"}</StatusPill>)}
                      {(() => { const at = steps.find((x) => x.slug === i.slug), s = at?.status; return s && <StatusPill tone={s === "accepted" ? "ok" : s === "awaiting_payment" ? "warn" : s === "requested" ? "accent" : "muted"}>{at?.expired ? EXPIRED_LABEL : at?.price ? PRICE_LABEL : RESERVATION_STATUS_LABEL[s]}</StatusPill>; })()}
                      {i.response && i.response !== "pending" && <StatusPill tone={RESPONSE_TONE[i.response]}>{RESPONSE_LABEL[i.response]}</StatusPill>}
                    </span>
                    {(() => { const d = steps.find((x) => x.slug === i.slug)?.day; return d && d !== p.event_day && !gone.includes(i) && <span className="mt-1 block text-[16px]" data-testid="plan-moved">예약 날짜: {formatMonthDay(d)}</span>; })()}
                    {i.response_note && <span className="mt-1 block text-[16px]">메이트 메모: {i.response_note}</span>}
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-t-2 border-[var(--brand)] pt-3">
            <p className="flex items-baseline gap-2.5"><span className="text-[14px] text-muted-foreground">{booked ? "진행 중인 금액" : "예상 합계"}</span><strong className="text-[26px] leading-tight tabular-nums" data-testid="plan-detail-total">{formatPrice(total)}</strong></p>
            {note && <p className={note.over ? "text-[16px] font-semibold text-destructive" : "text-[16px] text-muted-foreground"}>{note.text}</p>}
          </div>
          {booked && (
            <dl className="ledger mt-4" data-testid="plan-money">
              <div><dt>확정된 예약</dt><dd>{formatPrice(money.confirmed)}</dd></div>
              <div><dt>{steps.some((x) => x.status === "awaiting_payment") ? "진행 중인 예약" : "답을 기다리는 예약"}</dt><dd>{formatPrice(money.waiting)}</dd></div>
              {money.gone > 0 && <div><dt>거절·취소 (합계에서 뺌)</dt><dd className="text-muted-foreground">{formatPrice(money.gone)}</dd></div>}
            </dl>
          )}
          {p.status === "open" && <p className="mt-3 text-[14px] leading-[1.6] break-keep text-muted-foreground">지금 등록된 가격으로 더한 예상 금액입니다. 메이트가 수락해야 예약이 확정되고, 금액이 달라지면 내가 동의한 뒤에만 확정됩니다.</p>}
        </Programme>

        {p.responses.length > 0 && (
          <section className="pane mt-5 p-4 text-sm" data-testid="plan-responses">
            <h2 className="text-[16px]! font-semibold">다른 메이트의 답변</h2>
            {others.length === 0 ? <p className="mt-2 text-muted-foreground">아직 다른 메이트의 답변이 없습니다.</p> : (
              <ul className="mt-2">{others.map((r) => <li key={r.product_slug}><Link href={`/products/${r.product_slug}`} className="row border-t border-border text-[16px]"><span><span className="font-semibold!">{r.provider_name}</span> · {RESPONSE_LABEL[r.response]}{r.note ? ` · ${r.note}` : ""}</span><Go /></Link></li>)}</ul>
            )}
            {waiting > 0 && <p className="mt-2 text-muted-foreground">답변을 기다리는 메이트 {waiting}명</p>}
            <p className="mt-2 text-muted-foreground">참여 가능 답변은 예약 확정이 아닙니다.</p>
          </section>
        )}

        {p.status === "open" && (
          <div className="mt-8 flex flex-col gap-4">
            {mineItems.length > 0 ? <p className="rounded-xl bg-notice px-4 py-3 text-[16px] break-keep text-notice-foreground" data-testid="plan-own-booking">이미 예약한 메이트가 있습니다: {mineItems.map((i) => i.provider_name).join(", ")}. 아래 &lsquo;다시 구성하기&rsquo;에서 그 직군을 빼면 나머지를 예약할 수 있습니다. <Link href="/me/reservations" className="font-semibold underline underline-offset-4" data-testid="plan-own-link">내 예약 보기</Link></p> : closedItems.length > 0 ? <p className="rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground">그사이 예약이 마감된 상품이 있습니다: {closedItems.map((i) => i.title).join(", ")}. 다시 구성하면 나머지 상품은 그대로 두고 마감된 직군만 새로 고릅니다.</p> : (
              <>
                <p className="text-sm leading-relaxed text-muted-foreground">예약하면 메이트마다 따로 예약이 만들어집니다. 각 상품의 취소·변경 정책도 메이트마다 다릅니다. 상품 상세에서 꼭 확인해 주세요.</p>
                {needsVenueCheck(p.event_type_slug, p.category_slugs) && <VenueCheck />}
                <ActionForm action={bookPlanAction} hidden={{ id: p.id }} label="이 구성으로 예약하기" variant="default" testId="plan-book-form" className="[&_button]:w-full" />
              </>
            )}
            <div className="flex flex-wrap items-start gap-3">
              <Link href={again} className="btn">다시 구성하기</Link>
              <ActionForm action={closePlanAction} hidden={{ id: p.id }} label="구성 닫기" variant="danger" confirmText="이 구성을 닫을까요?" testId="plan-close-form" />
            </div>
          </div>
        )}
        {p.status === "booked" && <p className="mt-8"><Link href="/me/reservations" className="btn">예약 전체 보기</Link></p>}
      </main>
    </>
  );
}
