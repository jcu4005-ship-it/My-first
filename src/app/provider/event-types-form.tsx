"use client";

import { EventChecks } from "@/components/forms/category-checks";
import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import type { CategoryGroup } from "@/lib/categories/tree";

import { setEventTypesAction } from "./actions";

/** 활동할 행사 고르기 (여러 개) */
export function EventTypesForm({ groups, selected }: { groups: CategoryGroup[]; selected: string[] }) {
  const [state, formProps, pending] = useDirectFormAction(setEventTypesAction);
  return (
    <form {...formProps} className="mt-5 flex flex-col gap-4" data-testid="event-types-form">
      <EventChecks groups={groups} selected={selected} legend="활동할 행사" hint="준비 중인 행사도 미리 골라 둘 수 있습니다." />
      <SubmitButton pending={pending} label="활동 행사 저장하기" variant="outline" />
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
