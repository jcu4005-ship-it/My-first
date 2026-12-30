"use client";

import { SelectField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { ImageUploadField } from "@/components/forms/image-upload-field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { CATEGORY_ICONS } from "@/config/mood";
import type { AdminCategory } from "@/lib/categories/queries";
import { CATEGORY_STATUS_LABEL } from "@/lib/categories/tree";

import { saveCategoryAction } from "./actions";

export function CategoryForm({ kind, row, parent, parents, hasChildren }: { kind: "event" | "service"; row?: AdminCategory; parent?: string; parents: { slug: string; name: string }[]; hasChildren: boolean }) {
  const [state, formProps, pending] = useDirectFormAction(saveCategoryAction);
  return (
    <form {...formProps} className="mt-5 flex flex-col gap-5" data-testid="category-form">
      <input type="hidden" name="kind" value={kind} />
      {row ? <input type="hidden" name="slug" value={row.slug} /> : <><input type="hidden" name="isNew" value="1" /><Field name="slug" label="주소용 영문 이름" placeholder="예: private_chef" hint="영문 소문자와 밑줄(_)만. 나중에 바꿀 수 없어요." /></>}
      {hasChildren ? <input type="hidden" name="parent" value="" /> : (
        <SelectField name="parent" label="상위 카테고리" defaultValue={row ? row.parent_slug ?? "" : parent ?? ""} options={[{ value: "", label: "없음 (가장 위 카테고리)" }, ...parents.map((p) => ({ value: p.slug, label: p.name }))]} />
      )}
      <Field name="name" label="이름" defaultValue={row?.name} maxLength={20} />
      <Field name="nameEn" label="영문 이름 (선택)" defaultValue={row?.name_en} maxLength={40} />
      <Field name="description" label="설명 (선택)" defaultValue={row?.description} maxLength={80} />
      {kind === "service" && <Field name="extraDocs" label="입점 때 추가로 확인할 서류 안내 (선택)" defaultValue={row?.extra_docs} maxLength={100} hint="적으면 이 직군을 고른 지원자에게 보여요." />}
      <SelectField name="status" label="공개 상태" defaultValue={row?.status ?? "coming_soon"} options={(["open", "coming_soon", "hidden"] as const).map((s) => ({ value: s, label: CATEGORY_STATUS_LABEL[s] }))} />
      <Field name="sortOrder" label="보이는 순서" type="number" defaultValue={row?.sort_order ?? 100} hint="작은 숫자가 먼저 보여요." />
      <SelectField name="icon" label="아이콘" defaultValue={row?.icon ?? ""} options={[{ value: "", label: "기본" }, ...Object.entries(CATEGORY_ICONS).map(([value, [, label]]) => ({ value, label }))]} />
      {row ? <ImageUploadField bucket="category-images" userId={`${kind}/${row.slug}`} initialPath={row.image_path} name="imagePath" label="사진 (선택)" filePrefix="cover" testIdPrefix="category-image" aspect="aspect-square w-24" hint={kind === "event" ? "첫 화면에서 행사 이름을 누르면 크게 보여요. 세로로 긴 사진이 좋아요. 저장을 눌러야 반영돼요." : "행사 화면에서 직군을 누르면 크게 보여요. 저장을 눌러야 반영돼요."} /> : <p className="text-xs text-muted-foreground">사진은 추가한 뒤 &lsquo;고치기&rsquo;에서 올릴 수 있어요.</p>}
      <div><Button type="submit" size="sm" disabled={pending}>{pending ? "처리 중…" : "저장"}</Button></div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
