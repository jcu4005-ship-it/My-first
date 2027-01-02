"use client";

import { useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { requestChangeAction } from "../../actions";

export function ChangeForm({ reservationId, openDays }: { reservationId: string; openDays: string[] }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestChangeAction);
  const [kind, setKind] = useState<"cancel" | "reschedule" | null>(null) /* 미리 골라 두지 않는다 (F2) */;
  return (
    <form action={action} onSubmit={onSubmit} data-testid="change-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      <fieldset className="flex flex-col">
        <legend className="text-sm font-semibold">무엇을 요청할까요?</legend>
        <label className="opt"><input type="radio" name="kind" value="reschedule" checked={kind === "reschedule"} onChange={() => setKind("reschedule")} data-testid="change-kind-reschedule" /> 날짜 변경</label>
        <label className="opt"><input type="radio" name="kind" value="cancel" checked={kind === "cancel"} onChange={() => setKind("cancel")} data-testid="change-kind-cancel" /> 예약 취소</label>
      </fieldset>
      {kind === "reschedule" && (
        <div>
          <label htmlFor="change-day" className="text-sm font-semibold">바꿀 날짜 (예약 가능한 날만)</label>
          {openDays.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">지금은 예약 가능한 다른 날짜가 없습니다.</p>
          ) : (
            <select id="change-day" name="newDay" required defaultValue="" className="mt-2 h-12 w-full text-[16px]" data-testid="change-day">
              <option value="" disabled>날짜를 골라 주세요</option>
              {openDays.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
        </div>
      )}
      <div>
        <label htmlFor="change-reason" className="text-sm font-semibold">사유 (선택)</label>
        <textarea id="change-reason" name="reason" rows={3} maxLength={500} className="mt-2 w-full border border-border bg-card p-3 text-sm" />
      </div>
      <p className="text-xs text-muted-foreground">메이트가 승인해야 바뀝니다. 승인 전에는 기존 예약이 그대로 유지됩니다. 환불은 이 화면에서 처리하지 않습니다.</p>
      <div>
        {!kind && <p id="change-why" className="mb-2 text-[16px]" data-testid="change-why">날짜 변경과 예약 취소 중 하나를 고르면 보낼 수 있습니다.</p>}
        <SubmitButton pending={pending} disabled={!kind} aria-describedby={kind ? undefined : "change-why"} label={kind === "cancel" ? "취소 요청 보내기" : kind ? "변경 요청 보내기" : "요청 보내기"} className="w-full" variant={kind === "cancel" ? "danger" : "default"} data-testid="change-submit" />
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
