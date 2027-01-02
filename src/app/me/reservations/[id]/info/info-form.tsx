"use client";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { EventInfoFields } from "@/components/reservations/event-info-fields";

import { saveEventInfoAction } from "../../actions";

export function InfoForm({ id, others, ...info }: { id: string; start?: string | null; region?: string | null; venue?: string | null; hall: boolean; /** 같은 날 함께 예약한 다른 메이트 */ others: string[] }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(saveEventInfoAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="info-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="id" value={id} />
      <EventInfoFields {...info} />
      {others.length > 0 && !info.hall && <label className="opt"><input type="checkbox" name="all" value="1" defaultChecked /><span>함께 예약한 메이트에게도 같게 적기<span className="block text-[14px] text-muted-foreground">{others.join(", ")}</span></span></label>}
      <p className="text-[16px] break-keep text-muted-foreground">바꾸면 메이트에게 알림이 갑니다. 행사 날짜는 바뀌지 않습니다.</p>
      <SubmitButton pending={pending} label="저장하기" className="w-full" data-testid="info-submit" />
      <FormMessage message={state.message} tone="error" />
    </form>
  );
}
