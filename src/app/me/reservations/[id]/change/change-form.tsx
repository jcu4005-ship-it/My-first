"use client";

import { useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { formatDate } from "@/lib/format";

import { requestChangeAction } from "../../actions";

/** 날짜 변경 요청. 메이트가 승인해야 바뀐다 */
export function ChangeForm({ reservationId, openDays }: { reservationId: string; openDays: string[] }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestChangeAction);
  const [day, setDay] = useState("");
  return (
    <form action={action} onSubmit={onSubmit} data-testid="change-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      <div>
        <label htmlFor="change-day" className="text-sm font-semibold">바꿀 날짜 (예약 가능한 날만)</label>
        {openDays.length === 0 ? (
          <p className="mt-2 text-[16px]" data-testid="change-no-days">지금은 예약 가능한 다른 날짜가 없습니다. 메이트와 대화해 날짜를 열어 달라고 부탁해 보세요.</p>
        ) : (
          <select id="change-day" name="newDay" required value={day} onChange={(e) => setDay(e.target.value)} className="mt-2 h-12 w-full text-[16px]" data-testid="change-day">
            <option value="" disabled>날짜를 골라 주세요</option>
            {openDays.map((d) => <option key={d} value={d}>{formatDate(d)}</option>)}
          </select>
        )}
      </div>
      <div>
        <label htmlFor="change-reason" className="text-sm font-semibold">사유 (선택)</label>
        <textarea id="change-reason" name="reason" rows={3} maxLength={500} className="mt-2 w-full border border-border bg-card p-3 text-sm" />
      </div>
      <p className="text-[16px] break-keep text-muted-foreground">메이트가 승인해야 바뀝니다. 승인 전에는 지금 예약이 그대로 유지됩니다.</p>
      <div>
        {!day && openDays.length > 0 && <p id="change-why" className="mb-2 text-[16px]" data-testid="change-why">날짜를 고르면 보낼 수 있습니다.</p>}
        <SubmitButton pending={pending} disabled={openDays.length === 0} aria-describedby={day ? undefined : "change-why"} label="날짜 변경 요청 보내기" className="w-full" data-testid="change-submit" />
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
