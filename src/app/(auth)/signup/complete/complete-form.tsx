"use client";

import { useActionState } from "react";
import Link from "next/link";

import { Field, FormMessage } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/forms";

import { completeSocialSignupAction } from "../../actions";
import { Check } from "../signup-form";

export function CompleteSignupForm({ inviteOnly, initialInviteCode, next }: { inviteOnly: boolean; initialInviteCode?: string; next?: string }) {
  const [state, action, pending] = useActionState(completeSocialSignupAction, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5" noValidate data-testid="complete-signup-form">
      <FormMessage message={state.message} />
      {next && <input type="hidden" name="next" value={next} />}
      {inviteOnly && (
        <div className="rounded-2xl bg-forest/5 p-4" data-testid="invite-field">
          <Field
            name="inviteCode"
            label="초대 코드"
            autoComplete="off"
            required
            defaultValue={state.values?.inviteCode ?? initialInviteCode}
            error={e.inviteCode}
            hint="지금은 초대받은 분만 가입할 수 있는 비공개 베타예요. 받은 초대 코드를 입력해 주세요."
          />
        </div>
      )}
      <Field
        name="nickname"
        label="닉네임"
        autoComplete="nickname"
        required
        defaultValue={state.values?.nickname}
        error={e.nickname}
        hint="2~20자, 한글·영문·숫자·_·. 사용 가능. 실명 대신 쓰고 싶은 이름을 정해 주세요."
      />
      <fieldset className="mt-2 flex flex-col gap-3 rounded-xl border p-4">
        <legend className="px-1 text-sm font-medium">약관 동의</legend>
        <div className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
          <p><strong className="text-foreground">수집 항목</strong> 간편 로그인(카카오·네이버)에서 받는 이메일</p>
          <p><strong className="text-foreground">이용 목적</strong> 회원 식별, 로그인, 프로그램 신청 관리, 알림</p>
          <p><strong className="text-foreground">보관 기간</strong> 탈퇴 시 즉시 삭제·익명화 (법령상 보관이 필요한 기록 제외)</p>
          <p>
            <Link href="/privacy" target="_blank" className="underline underline-offset-4">개인정보 처리방침 전문</Link>
          </p>
        </div>
        <Check name="agreeTerms" label="이용약관 동의" required error={e.agreeTerms} href="/terms" />
        <Check name="agreePrivacy" label="개인정보 수집·이용 동의" required error={e.agreePrivacy} href="/privacy" />
        <Check name="confirmAge14" label="만 14세 이상입니다" required error={e.confirmAge14} />
        <Check name="agreeMarketing" label="이벤트·혜택 정보 수신 동의" />
      </fieldset>
      <Button type="submit" size="lg" disabled={pending} className="mt-2">
        {pending ? "처리 중…" : "가입 완료"}
      </Button>
    </form>
  );
}
