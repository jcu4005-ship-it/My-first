import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { bookPlanAction, closePlanAction } from "@/app/plan/actions";
import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { Cover } from "@/components/media/cover";
import { BackLink } from "@/components/layout/back-link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { VenueCheck } from "@/components/layout/venue-check";
import { needsVenueCheck } from "@/config/wedding";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { budgetNote } from "@/lib/plans/compose";
import { PLAN_STATUS_LABEL, RESPONSE_LABEL, RESPONSE_TONE, getMyEventPlans } from "@/lib/plans/queries";
import { publicImageUrl } from "@/lib/storage/images";

export const metadata: Metadata = { title: "행사 구성 확인" };
export const instant = false;

export default async function PlanDetailPage({ params, searchParams }: PageProps<"/me/plans/[id]">) {
  const { id } = await params;
  await requireActiveMember(`/me/plans/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = (await getMyEventPlans(id))[0];
  if (!p) notFound();
  const sp = await searchParams;
  const total = p.items.reduce((n, i) => n + i.price, 0);
  const note = budgetNote(total, p.budget);
  const closedItems = p.items.filter((i) => !i.open);
  const inPlan = new Set(p.items.map((i) => i.slug));
  const others = p.responses.filter((r) => !inPlan.has(r.product_slug) && r.response !== "pending");
  const waiting = p.responses.filter((r) => r.response === "pending").length;
  const again = `/plan?${new URLSearchParams([["event", p.event_type_slug], ["day", p.event_day], ["region", p.region], ...p.category_slugs.map((c) => ["c", c]), ...p.styles.map((s) => ["style", s]), ...(p.budget ? [["budget", String(Math.floor(p.budget / 10_000))]] : [])] as [string, string][])}`;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="plan-detail" data-status={p.status}>
        <BackLink href="/me/plans" label="내 행사 구성" />
        <div className="mt-4 flex flex-wrap items-center gap-3"><h1>{p.event_type_name} 구성</h1><StatusPill tone={p.status === "booked" ? "ok" : "muted"}>{PLAN_STATUS_LABEL[p.status]}</StatusPill></div>
        {sp.saved === "1" && p.status === "open" && <p className="mt-5 rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="plan-saved">구성을 저장했어요. 아직 예약된 것은 아니에요. 아래에서 확인하고 예약해 주세요.</p>}

        <dl className="mt-6 grid grid-cols-[5rem_1fr] gap-y-2 text-[15px]">
          <dt className="text-muted-foreground">날짜</dt><dd>{formatDate(p.event_day)}</dd>
          <dt className="text-muted-foreground">장소</dt><dd>{p.region}{p.venue ? ` · ${p.venue}` : ""}</dd>
          <dt className="text-muted-foreground">서비스</dt><dd>{p.categories.join(", ")}</dd>
          {p.styles.length > 0 && <><dt className="text-muted-foreground">분위기</dt><dd>{p.styles.join(", ")}</dd></>}
          {p.budget && <><dt className="text-muted-foreground">예산</dt><dd>{formatPrice(p.budget)}</dd></>}
          {p.note && <><dt className="text-muted-foreground">요청사항</dt><dd className="whitespace-pre-line">{p.note}</dd></>}
        </dl>

        <ul className="mt-8 border-b border-border">
          {p.items.map((i) => (
            <li key={i.slug} data-testid="plan-detail-item">
              <Link href={`/products/${i.slug}`} className="row gap-4! border-t border-border py-4">
                <span className="relative block h-[112px] w-[92px] shrink-0 overflow-hidden bg-muted"><Cover src={publicImageUrl("product-photos", i.cover_path)} alt="" word={i.provider_name} seed={i.slug} sizes="112px" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted-foreground">{i.category_name}</span>
                  <span className="block text-[18px] leading-snug font-semibold! tracking-[-0.03em] break-keep">{i.title}</span>
                  <span className="block text-sm text-muted-foreground">{i.provider_name}{i.options.length > 0 ? ` · 옵션 ${i.options.join(", ")}` : ""}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm"><strong className="text-[15px]">{formatPrice(i.price)}</strong>
                    {p.status === "open" && <StatusPill tone={i.open ? "ok" : "warn"}>{i.open ? "날짜 예약 가능" : "예약 마감"}</StatusPill>}
                    {i.response && i.response !== "pending" && <StatusPill tone={RESPONSE_TONE[i.response]}>{RESPONSE_LABEL[i.response]}</StatusPill>}</span>
                  {i.response_note && <span className="mt-1 block text-sm">메이트 메모: {i.response_note}</span>}
                </span>
                <Go />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-2">
          <p><span className="block text-sm text-muted-foreground">예상 금액</span><strong className="text-[32px] leading-tight font-semibold tracking-[-0.035em] tabular-nums" data-testid="plan-detail-total">{formatPrice(total)}</strong></p>
          {note && <p className={note.over ? "text-sm font-semibold text-destructive" : "text-sm text-muted-foreground"}>{note.text}</p>}
        </div>

        {p.responses.length > 0 && (
          <section className="mt-8 border-t border-border pt-5 text-sm" data-testid="plan-responses">
            <h2 className="text-[16px]! font-semibold">다른 메이트의 답변</h2>
            {others.length === 0 ? <p className="mt-2 text-muted-foreground">아직 다른 메이트의 답변이 없어요.</p> : (
              <ul className="mt-2">{others.map((r) => <li key={r.product_slug}><Link href={`/products/${r.product_slug}`} className="row border-t border-border text-[16px]"><span><span className="font-semibold!">{r.provider_name}</span> · {RESPONSE_LABEL[r.response]}{r.note ? ` · ${r.note}` : ""}</span><Go /></Link></li>)}</ul>
            )}
            {waiting > 0 && <p className="mt-2 text-muted-foreground">답변을 기다리는 메이트 {waiting}명</p>}
            <p className="mt-2 text-muted-foreground">참여 가능 답변은 예약 확정이 아니에요.</p>
          </section>
        )}

        {p.status === "open" && (
          <div className="mt-8 flex flex-col gap-4">
            {closedItems.length > 0 ? <p className="rounded-xl bg-notice px-4 py-3 text-sm text-notice-foreground">그사이 예약이 마감된 상품이 있어요. 다시 구성해 주세요.</p> : (
              <>
                <p className="text-sm leading-relaxed text-muted-foreground">예약하면 메이트마다 따로 예약이 만들어져요. 각 상품의 취소·변경 정책도 메이트마다 달라요. 상품 상세에서 꼭 확인해 주세요.</p>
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
      <SiteFooter />
    </>
  );
}
