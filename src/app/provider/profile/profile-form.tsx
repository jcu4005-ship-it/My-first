"use client";

import { TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { addWorkLinkAction, saveMateProfileAction } from "./actions";

/** 고객에게 보이는 소개 고치기 */
export function MateProfileForm({ v }: { v: Record<"headline" | "bio" | "career" | "regions" | "styleTags" | "instagram", string> }) {
  const [state, form, pending] = useDirectFormAction(saveMateProfileAction);
  const e = state.fieldErrors ?? {};
  return (
    <form {...form} noValidate className="mt-5 flex flex-col gap-6" data-testid="mate-profile-form">
      <Field name="headline" label="한 줄 소개" defaultValue={v.headline} error={e.headline} maxLength={60} />
      <TextareaField name="bio" label="자기소개" rows={5} defaultValue={v.bio} error={e.bio} maxLength={2000} hint="고객이 메이트를 고를 때 읽는 글이에요. 20자 이상." />
      <TextareaField name="career" label="경력" rows={4} defaultValue={v.career} error={e.career} maxLength={1500} />
      <Field name="regions" label="활동 지역 (쉼표로 구분)" defaultValue={v.regions} error={e.regions} placeholder="서울, 경기" />
      <Field name="styleTags" label="스타일 (쉼표로 구분)" defaultValue={v.styleTags} error={e.styleTags} placeholder="따뜻한, 단정한" />
      <Field name="instagram" label="인스타그램 아이디" defaultValue={v.instagram} error={e.instagram} placeholder="@아이디" />
      <Button type="submit" disabled={pending} className="self-start">{pending ? "저장 중…" : "소개 저장"}</Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}

export function WorkLinkForm() {
  const [state, form, pending] = useDirectFormAction(addWorkLinkAction);
  return (
    <form {...form} key={state.status === "success" ? String(state.message) : "form"} noValidate className="mt-4 flex flex-col gap-4" data-testid="work-link-form">
      <Field name="url" label="링크 주소" type="url" inputMode="url" placeholder="https://" />
      <Field name="title" label="링크 이름" placeholder="예: 본식 영상 모음" maxLength={80} />
      <Button type="submit" variant="outline" disabled={pending} className="self-start">링크 더하기</Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
