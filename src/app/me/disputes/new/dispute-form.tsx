"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { DISPUTE_CATEGORY_LABEL } from "@/lib/products/dispute-labels";

import { openDisputeAction } from "../actions";

export function DisputeForm({ reservationId }: { reservationId: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(openDisputeAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="dispute-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      <div>
        <label htmlFor="dispute-category" className="text-sm font-semibold">신고 종류</label>
        <select id="dispute-category" name="category" required defaultValue="" className="mt-2 h-10 w-full border border-border bg-card px-3 text-sm">
          <option value="" disabled>골라 주세요</option>
          {Object.entries(DISPUTE_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="dispute-body" className="text-sm font-semibold">내용 (10자 이상)</label>
        <textarea id="dispute-body" name="body" rows={6} minLength={10} maxLength={1000} required className="mt-2 w-full border border-border bg-card p-3 text-sm" placeholder="어떤 일이 있었는지 날짜와 상황을 구체적으로 적어 주세요" />
      </div>
      <p className="text-xs text-muted-foreground">상대방에게 알림이 가고, 상대방도 의견을 남길 수 있어요. 운영팀이 양쪽 내용을 확인해요. 환불이나 정산은 이 화면에서 처리하지 않아요.</p>
      <div>
        <Button type="submit" disabled={pending} data-testid="dispute-submit">{pending ? "접수 중…" : "신고 접수"}</Button>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
