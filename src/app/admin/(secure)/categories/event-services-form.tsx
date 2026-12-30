"use client";

import { ServiceChecks } from "@/components/forms/category-checks";
import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import type { CategoryGroup } from "@/lib/categories/tree";

import { saveEventServicesAction } from "./actions";

/** 이 행사를 고른 고객에게 보여 줄 직군 */
export function EventServicesForm({ event, name, groups, selected }: { event: string; name: string; groups: CategoryGroup[]; selected: string[] }) {
  const [state, formProps, pending] = useDirectFormAction(saveEventServicesAction);
  return (
    <form {...formProps} className="mt-8 max-w-2xl border p-5" data-testid="event-services-form">
      <input type="hidden" name="event" value={event} />
      <h2 className="font-semibold">{name}에 보여 줄 직군</h2>
      <p className="mt-2 mb-4 text-sm text-muted-foreground">고객이 {name}을(를) 고르면 여기서 켠 직군만 보여요. 꺼도 이미 등록한 메이트와 상품은 지워지지 않고, 이 행사에서만 안 보여요. 12개 이하로 두면 고객이 고르기 편해요.</p>
      <ServiceChecks services={groups.flatMap((g) => g.children)} selected={selected} />
      <div className="mt-5"><Button type="submit" size="sm" disabled={pending}>{pending ? "처리 중…" : "직군 저장"}</Button></div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
