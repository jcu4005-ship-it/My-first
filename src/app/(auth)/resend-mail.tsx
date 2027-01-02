"use client";

import { useActionState, useEffect, useState } from "react";
import { Mail } from "lucide-react";

import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialFormState } from "@/lib/forms";

import { resendMailAction } from "./actions";

/** 메일 다시 받기: 한 번 보내면 1분 동안 버튼이 쉬고, 남은 시간을 보여 준다 */
export function ResendMail({ type }: { type: "signup" | "recovery" }) {
  const [state, action, pending] = useActionState(resendMailAction, initialFormState);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [seen, setSeen] = useState(state);
  if (seen !== state) { // 새 결과가 오면 1분을 다시 센다
    setSeen(state);
    if (state.status === "success") { setUntil(60); setNow(0); }
  }
  const left = until - now;
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setNow((n) => n + 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <form action={action} className="pane mt-7 flex flex-col gap-4 p-5" noValidate data-testid="resend-mail">
      <div>
        <h2 className="text-[18px]! font-semibold!">{type === "recovery" ? "재설정 메일 다시 받기" : "인증 메일 다시 받기"}</h2>
        <p className="mt-1 text-[14px] leading-[1.6] text-muted-foreground">가장 최근에 받은 메일의 링크를 눌러 주세요.</p>
      </div>
      <input type="hidden" name="type" value={type} />
      <Field icon={Mail} name="email" label="이메일" type="email" autoComplete="email" required defaultValue={state.values?.email} error={state.fieldErrors?.email} />
      <SubmitButton pending={pending} disabled={left > 0} label={left > 0 ? `${left}초 뒤에 다시 받기` : "메일 다시 받기"} busyLabel="보내는 중…" />
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
