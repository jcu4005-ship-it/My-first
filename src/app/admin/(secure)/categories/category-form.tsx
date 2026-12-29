"use client";

import { Field, FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { saveCategoryAction } from "./actions";
import type { CategoryRow } from "./page";

export function CategoryForm({ row }: { row?: CategoryRow }) {
  const [state, formProps, pending] = useDirectFormAction(saveCategoryAction);
  const p = row?.slug ?? "new";
  return (
    <form {...formProps} className="mt-4 flex max-w-lg flex-col gap-4" data-testid="category-form">
      {row ? <input type="hidden" name="slug" value={row.slug} /> : <Field idPrefix={p} name="slug" label="주소용 영문 이름" placeholder="예: catering" hint="영문 소문자, 숫자, 밑줄(_)만. 나중에 바꿀 수 없어요." />}
      <Field idPrefix={p} name="name" label="분야 이름" defaultValue={row?.name} />
      <Field idPrefix={p} name="description" label="설명" defaultValue={row?.description} />
      <Field idPrefix={p} name="sortOrder" label="보이는 순서" type="number" defaultValue={row?.sort_order ?? 100} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" value="1" defaultChecked={row?.is_active ?? true} className="size-4" /> 고객에게 보이기</label>
      <div><Button type="submit" size="sm" disabled={pending}>저장</Button></div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
