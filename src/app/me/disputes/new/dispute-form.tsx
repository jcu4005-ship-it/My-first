"use client";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { DISPUTE_CATEGORY_LABEL } from "@/lib/products/dispute-labels";

import { openDisputeAction } from "../actions";

export function DisputeForm({ reservationId }: { reservationId: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(openDisputeAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="dispute-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      <div>
        <label htmlFor="dispute-category" className="text-sm font-semibold">신고 종류</label>
        <select id="dispute-category" name="category" required defaultValue="" className="mt-2 h-12 w-full text-[16px]">
          <option value="" disabled>골라 주세요</option>
          {Object.entries(DISPUTE_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="dispute-body" className="text-sm font-semibold">내용 (10자 이상)</label>
        <textarea id="dispute-body" name="body" rows={6} minLength={10} maxLength={1000} required className="mt-2 w-full border border-border bg-card p-3 text-sm" placeholder="어떤 일이 있었는지 날짜와 상황을 구체적으로 적어 주세요" />
      </div>
      <p className="text-xs text-muted-foreground">상대방에게 알림이 가고, 상대방도 의견을 남길 수 있습니다. 운영팀이 양쪽 내용을 확인합니다. 환불이나 정산은 이 화면에서 처리하지 않습니다.</p>
      <div>
        <SubmitButton pending={pending} label="신고하기" data-testid="dispute-submit" />
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
