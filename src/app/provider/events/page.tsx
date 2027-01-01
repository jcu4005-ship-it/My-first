import type { Metadata } from "next";

import { DayMark } from "@/components/layout/day-mark";
import { StatusPill } from "@/components/forms/controls";
import { MatePage } from "@/components/mate/mate-page";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { requireActiveMember } from "@/lib/auth/guards";
import { RESPONSE_LABEL, RESPONSE_TONE, getProviderEventInvites } from "@/lib/plans/queries";

import { RespondForm } from "./respond-form";

export const metadata: Metadata = { title: "참여할 수 있는 행사" };
export const instant = false;

export default async function ProviderEventsPage() {
  await requireActiveMember("/provider/events");
  const items = await getProviderEventInvites();
  const first = items.find((i) => i.plan_status === "open" && i.response === "pending")?.id;
  return (
    <MatePage testId="provider-events-page" className="px-5 pt-[11px]">
        <h1>참여할 수 있는 행사</h1>
        <p className="mt-2 text-sm text-muted-foreground">고객이 참여 여부를 물어본 행사입니다. 답해도 예약이 확정되지는 않습니다.</p>
        {items.length === 0 ? (
          <div className="mt-5"><EmptyPhoto testId="provider-events-empty" photo="table" at="50% 14%" title="아직 들어온 행사가 없습니다">
            <p className="mt-2 text-sm text-muted-foreground">상품에 예약 가능한 날짜를 열어 두면 조건이 맞는 행사를 알려 드립니다.</p></EmptyPhoto>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-4">
            {items.map((i) => (
              <li key={i.id} className="border-t border-border pt-7 pb-4" data-testid="provider-event" data-response={i.response}>
                <div className="flex items-start gap-4"><DayMark day={i.event_day} /><div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                  <h2>{i.event_type_name}</h2>
                  <StatusPill tone={RESPONSE_TONE[i.response]}>{RESPONSE_LABEL[i.response]}</StatusPill>
                </div></div>
                <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">지역</dt><dd>{i.region}</dd>
                  <dt className="text-muted-foreground">필요 서비스</dt><dd>{i.categories.join(", ")}</dd>
                  <dt className="text-muted-foreground">내 상품</dt><dd>{i.product_title ?? "-"}{i.selected && <strong className="ml-2 w5">고객이 담았습니다</strong>}</dd>
                  {i.styles.length > 0 && <><dt className="text-muted-foreground">분위기</dt><dd>{i.styles.join(", ")}</dd></>}
                  {i.note && <><dt className="text-muted-foreground">요청사항</dt><dd className="whitespace-pre-line">{i.note}</dd></>}
                  {i.response_note && <><dt className="text-muted-foreground">내 메모</dt><dd>{i.response_note}</dd></>}
                </dl>
                {i.plan_status === "open" ? <RespondForm id={i.id} current={i.response} main={i.id === first} /> : <p className="mt-3 text-sm text-muted-foreground">마감된 행사입니다.</p>}
              </li>
            ))}
          </ul>
        )}
    </MatePage>
  );
}
