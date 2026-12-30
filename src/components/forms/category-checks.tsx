import { Check as CheckIcon } from "lucide-react";

import type { CategoryGroup, CategoryNode } from "@/lib/categories/tree";

const chip = "pick group cursor-pointer text-[15px] text-muted-foreground has-[:checked]:text-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground";

function Check({ name, node, checked }: { name: string; node: CategoryNode; checked: boolean }) {
  return (
    <label className={chip}>
      <input type="checkbox" name={name} value={node.slug} defaultChecked={checked} className="sr-only" />
      <CheckIcon aria-hidden className="hidden size-4 shrink-0 group-has-[:checked]:block" strokeWidth={2.2} />
      {node.name}
      {node.status === "coming_soon" && <span className="text-[13px] opacity-75">준비 중</span>}
    </label>
  );
}

/** 행사 고르기: 상위 행사와 세부 행사를 한 줄로 (여러 개) */
export function EventChecks({ groups, selected, legend, hint, error, testId }: { groups: CategoryGroup[]; selected: string[]; legend: string; hint?: string; error?: string; testId?: string }) {
  return (
    <fieldset data-testid={testId}>
      <legend className="text-sm font-medium">{legend}</legend>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        {groups.flatMap((g) => [g, ...g.children]).map((e) => <Check key={e.slug} name="events" node={e} checked={selected.includes(e.slug)} />)}
      </div>
      {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}
    </fieldset>
  );
}

/** 직군 고르기: 접거나 펼치지 않고 한눈에 (여러 개) */
export function ServiceChecks({ services, selected, name = "services", testId }: { services: CategoryNode[]; selected: string[]; name?: string; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1" data-testid={testId}>
      {services.map((c) => <Check key={c.slug} name={name} node={c} checked={selected.includes(c.slug)} />)}
    </div>
  );
}
