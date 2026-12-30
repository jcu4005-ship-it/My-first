import type { CategoryGroup, CategoryNode } from "@/lib/categories/tree";

const chip = "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-white px-4 text-[15px] has-[:checked]:border-[#1c1512] has-[:checked]:bg-[#1c1512] has-[:checked]:font-medium has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#1c1512]";

function Check({ name, node, checked }: { name: string; node: CategoryNode; checked: boolean }) {
  return (
    <label className={chip}>
      <input type="checkbox" name={name} value={node.slug} defaultChecked={checked} className="sr-only" />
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
      <div className="mt-3 flex flex-wrap gap-2">
        {groups.flatMap((g) => [g, ...g.children]).map((e) => <Check key={e.slug} name="events" node={e} checked={selected.includes(e.slug)} />)}
      </div>
      {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}
    </fieldset>
  );
}

/** 직군 고르기: 상위 직군 12개를 접어 두고, 펼치면 세부 직군 (여러 개). 고른 것이 있는 직군은 펼쳐 둔다 */
export function ServiceChecks({ groups, selected, name = "services", openFirst = 0, testId }: { groups: CategoryGroup[]; selected: string[]; name?: string; openFirst?: number; testId?: string }) {
  return (
    <div className="divide-y divide-border border-y border-border" data-testid={testId}>
      {groups.filter((g) => g.children.length > 0).map((g, i) => (
        <details key={g.slug} open={i < openFirst || g.children.some((c) => selected.includes(c.slug)) || undefined} data-testid={`service-group-${g.slug}`}>
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 text-[15px] font-medium">
            <span aria-hidden className="text-muted-foreground">▾</span><span className="shrink-0 whitespace-nowrap">{g.name}</span>
            <span className="min-w-0 truncate text-[13px] font-normal text-muted-foreground">{g.children.map((c) => c.name).join(", ")}</span>
          </summary>
          <div className="flex flex-wrap gap-2 pt-1 pb-4">
            {g.children.map((c) => <Check key={c.slug} name={name} node={c} checked={selected.includes(c.slug)} />)}
          </div>
        </details>
      ))}
    </div>
  );
}
