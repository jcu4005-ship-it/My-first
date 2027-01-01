"use client";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Input } from "@/components/ui/input";
import type { PlanResponse } from "@/lib/plans/queries";

import { respondEventAction } from "./actions";

export function RespondForm({ id, current, main }: { id: string; current: PlanResponse; /** 아직 답하지 않은 맨 위 한 건 */ main: boolean }) {
  const [state, formProps, pending, by] = useDirectFormAction(respondEventAction);
  return (
    <form {...formProps} className="mt-4 flex flex-col gap-3" data-testid="event-respond-form">
      <input type="hidden" name="id" value={id} />
      <Input name="note" maxLength={300} placeholder="메모 (상담이 필요하면 꼭 적어 주세요)" aria-label="고객에게 전할 메모" />
      {current !== "pending" && <p className="m-note">답을 바꾸려면 아래에서 다시 눌러 주세요.</p>}
      <SubmitButton pending={pending} by={by} label="참여할 수 있습니다" busyLabel="답을 보내는 중…" name="response" value="available" variant={main ? "default" : "outline"} aria-pressed={current === "available"} />
      <SubmitButton pending={pending} by={by} label="상담이 필요합니다" busyLabel="답을 보내는 중…" name="response" value="consult" variant="outline" aria-pressed={current === "consult"} />
      <SubmitButton pending={pending} by={by} label="참여할 수 없습니다" busyLabel="답을 보내는 중…" name="response" value="unavailable" variant="danger" aria-pressed={current === "unavailable"} />
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
