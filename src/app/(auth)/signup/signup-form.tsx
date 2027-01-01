"use client";

import { useActionState } from "react";
import Link from "next/link";

import { LockKeyhole, Mail, UserRound } from "lucide-react";

import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialFormState } from "@/lib/forms";

import { signUpAction } from "../actions";

export function Check({ name, label, required, error, href }: { name: string; label: string; required?: boolean; error?: string; href?: string }) {
  return (
    <div>
      <label className="opt py-1.5 text-[15px]!">
        <input type="checkbox" name={name} aria-invalid={error ? true : undefined} />
        <span><span className="font-medium">{required ? "[필수]" : "[선택]"}</span> {label}</span>
      </label>
      {href && <Link href={href} target="_blank" className="ulink ml-[30px] text-[14px]">{href === "/terms" ? "이용약관 보기" : "개인정보 처리방침 보기"}</Link>}
      {error && (
        <p className="mt-1 pl-7 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignUpForm({ inviteOnly = false, initialInviteCode, next }: { inviteOnly?: boolean; initialInviteCode?: string; next?: string }) {
  const [state, action, pending] = useActionState(signUpAction, initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage message={state.message} />
      {next && <input type="hidden" name="next" value={next} />}
      {inviteOnly && (
        <div className="rounded-xl bg-forest/5 p-4" data-testid="invite-field">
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
      <Field icon={Mail} name="email" label="이메일" type="email" autoComplete="email" required defaultValue={state.values?.email} error={e.email} />
      <Field
        icon={UserRound}
        name="nickname"
        label="닉네임"
        autoComplete="nickname"
        required
        defaultValue={state.values?.nickname}
        error={e.nickname}
        hint="2~20자, 한글·영문·숫자·_·. 사용 가능. 대소문자·띄어쓰기만 다른 닉네임은 같은 닉네임으로 봅니다."
      />
      <Field
        icon={LockKeyhole}
        name="password"
        label="비밀번호"
        type="password"
        autoComplete="new-password"
        required
        error={e.password}
        hint="10자 이상, 영문과 숫자를 모두 포함해 주세요."
      />
      <Field icon={LockKeyhole} name="passwordConfirm" label="비밀번호 확인" type="password" autoComplete="new-password" required error={e.passwordConfirm} />

      <fieldset className="pane mt-2 flex flex-col gap-1 p-4">
        <legend className="float-left w-full text-[18px] font-semibold">약관 동의</legend>
        <p className="clear-both text-[14px] text-muted-foreground">
          현재 약관·개인정보 처리 문구는 출시 전 법률 검토를 거쳐 확정될 임시 문안입니다.
        </p>
        <div className="my-2 rounded-2xl bg-notice p-4 text-[14px] leading-relaxed text-muted-foreground" data-testid="privacy-summary">
          <p><strong className="text-foreground">수집 항목</strong> 이메일, 비밀번호(암호화), 닉네임</p>
          <p><strong className="text-foreground">이용 목적</strong> 회원 식별, 로그인, 프로그램 신청 관리, 알림</p>
          <p><strong className="text-foreground">보관 기간</strong> 탈퇴 시 즉시 삭제·익명화 (법령상 보관이 필요한 기록 제외)</p>
          <p>동의를 거부할 수 있지만, 필수 항목에 동의하지 않으면 가입할 수 없어요.</p>
        </div>
        <Check name="agreeTerms" label="이용약관 동의" required error={e.agreeTerms} href="/terms" />
        <Check name="agreePrivacy" label="개인정보 수집·이용 동의" required error={e.agreePrivacy} href="/privacy" />
        <Check name="confirmAge14" label="만 14세 이상입니다" required error={e.confirmAge14} />
        <Check name="agreeMarketing" label="이벤트·혜택 정보 수신 동의" />
      </fieldset>

      <SubmitButton pending={pending} label="가입하기" className="mt-2" />
    </form>
  );
}
