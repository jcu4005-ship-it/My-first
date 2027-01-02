import { ServiceFace } from "@/components/layout/service-face";
import { homeServicePhoto } from "@/config/mood";
import type { CategoryGroup, CategoryNode } from "@/lib/categories/tree";

function Check({ name, node, checked }: { name: string; node: CategoryNode; checked: boolean }) {
  return (
    <label className="opt">
      <input type="checkbox" name={name} value={node.slug} defaultChecked={checked} />
      <span>{node.name}{node.status === "coming_soon" && <span className="ml-1.5 text-[14px] text-muted-foreground">준비 중</span>}</span>
    </label>
  );
}

/** 행사 고르기: 상위 행사와 세부 행사를 한 줄로 (여러 개) */
export function EventChecks({ groups, selected, legend, hint, error, testId }: { groups: CategoryGroup[]; selected: string[]; legend: string; hint?: string; error?: string; testId?: string }) {
  return (
    <fieldset data-testid={testId}>
      <legend className="text-sm font-medium">{legend}</legend>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="picks mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
        {groups.flatMap((g) => [g, ...g.children]).map((e) => <Check key={e.slug} name="events" node={e} checked={selected.includes(e.slug)} />)}
      </div>
      {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}
    </fieldset>
  );
}

/** 직군 고르기: 사진 칸으로 한눈에 (여러 개, D-061) */
export function ServiceChecks({ services, selected, name = "services", testId }: { services: CategoryNode[]; selected: string[]; name?: string; testId?: string }) {
  return (
    <div className="tiles" data-testid={testId}>
      {services.map((c) => (
        <label key={c.slug} className="tile">
          <ServiceFace slug={c.slug} name={c.name} photo={homeServicePhoto(c.slug, c.image_path)}><input type="checkbox" name={name} value={c.slug} defaultChecked={selected.includes(c.slug)} className="absolute top-1.5 left-1.5 z-10" /></ServiceFace>
        </label>
      ))}
    </div>
  );
}
