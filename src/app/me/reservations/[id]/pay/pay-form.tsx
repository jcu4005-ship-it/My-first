"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { testPayAction } from "./actions";

export function PayForm({ id }: { id: string }) {
  const [state, formProps, pending] = useDirectFormAction(testPayAction);
  return (
    <form {...formProps} className="mt-6 flex flex-col gap-4" data-testid="pay-form">
      <input type="hidden" name="id" value={id} />
      <label className="flex items-start gap-2.5 text-sm leading-relaxed"><input type="checkbox" name="agree" value="1" required className="mt-1 size-4 shrink-0" /><span>결제 금액과 취소·변경 정책을 확인했고 동의해요.</span></label>
      <Button type="submit" size="lg" disabled={pending} className="final w5 w-full" data-testid="pay-submit">{pending ? "처리 중…" : "[테스트] 결제하고 예약 확정"}</Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
