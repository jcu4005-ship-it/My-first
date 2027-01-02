"use client";

import { EventChecks, ServiceChecks } from "@/components/forms/category-checks";
import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Go } from "@/components/ui/go";
import { Button } from "@/components/ui/button";
import type { CategoryGroup } from "@/lib/categories/tree";

import { setProviderCategoriesAction } from "../actions";

/** 메이트의 직군·활동 행사 고치기 (대표 직군은 항상 남는다) */
export function ProviderCategoriesForm({ userId, primaryName, linked, services, events }: { userId: string; primaryName: string; linked: { services: string[]; events: string[] }; services: CategoryGroup[]; events: CategoryGroup[] }) {
  const [state, formProps, pending] = useDirectFormAction(setProviderCategoriesAction);
  return (
    <details className="border-y" data-testid="provider-categories">
      <summary className="row">직군과 활동 행사 고치기 (직군 {linked.services.length}개, 행사 {linked.events.length}개)<Go /></summary>
      <form {...formProps} className="mt-2 pb-4 flex flex-col gap-5" data-testid="provider-categories-form">
        <input type="hidden" name="userId" value={userId} />
        <p className="text-sm text-muted-foreground">대표 직군은 {primaryName}입니다. 체크를 풀어도 남습니다. 저장하면 메이트에게 알림이 가고 기록이 남습니다.</p>
        <ServiceChecks services={services.flatMap((g) => g.children)} selected={linked.services} />
        <EventChecks groups={events} selected={linked.events} legend="활동 행사" />
        <div><Button type="submit" variant="outline" disabled={pending}>{pending ? "처리 중…" : "직군·행사 저장"}</Button></div>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </form>
    </details>
  );
}
