"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { setFeeAction } from "./actions";

export function FeeForm({ percent }: { percent: number | null }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(setFeeAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="fee-form" className="mt-4 flex flex-col gap-3 sm:max-w-sm">
      <label className="text-sm font-semibold" htmlFor="fee-percent">중개 수수료율 (%)</label>
      <Input id="fee-percent" name="percent" type="number" step="0.01" min="0" max="30" defaultValue={percent ?? ""} placeholder="비워 두면 미정" />
      <Input name="reason" placeholder="변경 사유 (2자 이상)" aria-label="변경 사유" />
      <div><Button type="submit" disabled={pending} data-testid="fee-submit">저장</Button></div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
