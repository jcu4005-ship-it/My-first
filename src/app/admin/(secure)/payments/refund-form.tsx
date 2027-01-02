"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { recordTestRefundAction } from "./actions";

export function RefundForm({ id, max }: { id: string; max: number }) {
  const [state, formProps, pending] = useDirectFormAction(recordTestRefundAction);
  return (
    <form {...formProps} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start" data-testid="refund-form">
      <input type="hidden" name="id" value={id} />
      <Input name="amount" inputMode="numeric" defaultValue={max} aria-label="환불 금액(원)" className="sm:w-36" />
      <Input name="reason" maxLength={300} placeholder="환불 사유 (고객에게 보입니다)" aria-label="환불 사유" />
      <Button type="submit" variant="outline" disabled={pending}>환불 처리 기록</Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
