import type { Metadata } from "next";
import Link from "next/link";

import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { RESPONSE_LABEL, RESPONSE_TONE, getProviderEventInvites } from "@/lib/plans/queries";

import { RespondForm } from "./respond-form";

export const metadata: Metadata = { title: "참여할 수 있는 행사" };
export const instant = false;

export default async function ProviderEventsPage() {
  await requireActiveMember("/provider/events");
  const items = await getProviderEventInvites();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-events-page">
        <Link href="/provider" className="text-sm text-muted-foreground">← 전문가 홈</Link>
        <h1 className="mt-4">참여할 수 있는 행사</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">고객이 조건을 보고 참여 여부를 물어본 행사예요. 가격은 등록한 상품 가격이 기준이고, 여기서 답해도 예약이 확정되지는 않아요. 고객이 예약하면 따로 알려 드려요.</p>
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="provider-events-empty">
            <p className="font-semibold">아직 들어온 행사가 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">상품에 예약 가능한 날짜를 열어 두면 조건이 맞는 행사를 알려 드려요.</p>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-4">
            {items.map((i) => (
              <li key={i.id} className="rounded-2xl bg-white p-5" data-testid="provider-event" data-response={i.response}>
                <div className="flex items-start gap-4"><DayMark day={i.event_day} /><div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                  <h2>{i.event_type_name}</h2>
                  <StatusPill tone={RESPONSE_TONE[i.response]}>{RESPONSE_LABEL[i.response]}</StatusPill>
                </div></div>
                <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">지역</dt><dd>{i.region}</dd>
                  <dt className="text-muted-foreground">필요 서비스</dt><dd>{i.categories.join(", ")}</dd>
                  <dt className="text-muted-foreground">내 상품</dt><dd>{i.product_title ?? "-"}{i.selected && <strong className="ml-2 text-[#1c1512]">고객이 담았어요</strong>}</dd>
                  {i.styles.length > 0 && <><dt className="text-muted-foreground">분위기</dt><dd>{i.styles.join(", ")}</dd></>}
                  {i.note && <><dt className="text-muted-foreground">요청사항</dt><dd className="whitespace-pre-line">{i.note}</dd></>}
                  {i.response_note && <><dt className="text-muted-foreground">내 메모</dt><dd>{i.response_note}</dd></>}
                </dl>
                {i.plan_status === "open" ? <RespondForm id={i.id} current={i.response} /> : <p className="mt-3 text-sm text-muted-foreground">마감된 행사예요.</p>}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
