"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlanResponse } from "@/lib/plans/queries";

import { respondEventAction } from "./actions";

export function RespondForm({ id, current }: { id: string; current: PlanResponse }) {
  const [state, formProps, pending] = useDirectFormAction(respondEventAction);
  return (
    <form {...formProps} className="mt-4 flex flex-col gap-3" data-testid="event-respond-form">
      <input type="hidden" name="id" value={id} />
      <Input name="note" maxLength={300} placeholder="메모 (추가 상담이면 꼭 적어 주세요)" aria-label="고객에게 전할 메모" />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="response" value="available" size="sm" disabled={pending} aria-pressed={current === "available"}>참여 가능</Button>
        <Button type="submit" name="response" value="consult" size="sm" variant="outline" disabled={pending} aria-pressed={current === "consult"}>추가 상담 필요</Button>
        <Button type="submit" name="response" value="unavailable" size="sm" variant="outline" disabled={pending} aria-pressed={current === "unavailable"}>참여 불가</Button>
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
