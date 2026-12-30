"use client";

import { EventChecks } from "@/components/forms/category-checks";
import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import type { CategoryGroup } from "@/lib/categories/tree";

import { setEventTypesAction } from "./actions";

/** 활동할 행사 고르기 (여러 개) */
export function EventTypesForm({ groups, selected }: { groups: CategoryGroup[]; selected: string[] }) {
  const [state, formProps, pending] = useDirectFormAction(setEventTypesAction);
  return (
    <form {...formProps} className="mt-5 flex flex-col gap-4" data-testid="event-types-form">
      <EventChecks groups={groups} selected={selected} legend="활동할 행사" hint="준비 중인 행사도 미리 골라 둘 수 있어요." />
      <Button type="submit" variant="outline" disabled={pending} className="self-start">{pending ? "처리 중…" : "활동 행사 저장"}</Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
