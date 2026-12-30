"use client";

import { Field, FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { inviteTeamMemberAction } from "./actions";

export function TeamInviteForm({ productId }: { productId: string }) {
  const [state, formProps, pending] = useDirectFormAction(inviteTeamMemberAction);
  return (
    <form {...formProps} className="mt-4 flex flex-col gap-4" data-testid="team-invite-form">
      <input type="hidden" name="productId" value={productId} />
      <Field idPrefix="team" name="slug" label="메이트 프로필 주소" placeholder="예: https://…/providers/kim-singer" hint="메이트 찾기에서 함께할 메이트의 주소를 복사해 넣어 주세요." />
      <Field idPrefix="team" name="role" label="맡는 일 (선택)" maxLength={60} placeholder="예: 축가 1곡" />
      <div><Button type="submit" variant="outline" disabled={pending}>{pending ? "초대 중…" : "초대하기"}</Button></div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
