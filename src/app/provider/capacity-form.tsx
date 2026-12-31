"use client";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Input } from "@/components/ui/input";
import { MAX_DAILY_CAPACITY } from "@/lib/products/schedule";

import { setBookingCapacityAction } from "./actions";

/** 하루에 확정할 수 있는 예약 수 (기본 1건) */
export function CapacityForm({ capacity }: { capacity: number }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(setBookingCapacityAction);
  return (
    <form action={action} onSubmit={onSubmit} className="mt-4" data-testid="capacity-form">
      <div className="flex items-center gap-2">
        <label htmlFor="capacity-input" className="m-body">하루</label>
        <Input id="capacity-input" aria-label="하루 예약 가능 수" name="capacity" type="number" inputMode="numeric" min={1} max={MAX_DAILY_CAPACITY} step={1} required defaultValue={capacity} className="w-16! px-0! text-center" />
        <span className="m-body">건까지</span>
        <SubmitButton pending={pending} label="예약 수 저장하기" variant="outline" className="w-auto ml-auto px-3!" />
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
