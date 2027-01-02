"use client";

import { useSearchParams } from "next/navigation";
import { LockKeyhole, Mail } from "lucide-react";

import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { signInAction } from "../actions";

export function LoginForm() {
  const [state, formProps, pending] = useDirectFormAction(signInAction); // 실패해도 적은 이메일이 남는다 (받은함 8차 M4)
  const search = useSearchParams();
  const next = search.get("next") ?? "";
  const notice = search.get("notice");
  const verified = notice === "verified";
  const e = state.fieldErrors ?? {};
  return (
    <form {...formProps} className="flex flex-col gap-5" noValidate>
      {verified && !state.message && <FormMessage message="이메일 인증이 완료됐습니다. 로그인해 주세요." tone="success" />}
      {notice === "naver-email" && !state.message && <FormMessage message="네이버에서 이메일 제공에 동의해야 가입할 수 있습니다. 다시 시도하거나 다른 방법으로 가입해 주세요." />}
      {notice === "naver-existing" && !state.message && <FormMessage message="이 이메일은 이미 이메일·비밀번호로 가입돼 있습니다. 아래에서 이메일로 로그인해 주세요." />}
      <FormMessage message={state.message} />
      <input type="hidden" name="next" value={next} />
      <Field icon={Mail} name="email" label="이메일" type="email" autoComplete="email" required defaultValue={state.values?.email} error={e.email} />
      <Field icon={LockKeyhole} name="password" label="비밀번호" type="password" autoComplete="current-password" required error={e.password} />
      <SubmitButton pending={pending} label="로그인" />
    </form>
  );
}
