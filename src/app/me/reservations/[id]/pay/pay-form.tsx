"use client";

import { useEffect, useRef, useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { testPayAction } from "./actions";

export function PayForm({ id }: { id: string }) {
  const [state, formProps, pending] = useDirectFormAction(testPayAction);
  const [agreed, setAgreed] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (box.current?.checked) setAgreed(true); }, []); // 화면이 준비되기 전에 누른 것도 놓치지 않는다
  return (
    <form {...formProps} className="mt-6 flex flex-col gap-4" data-testid="pay-form">
      <input type="hidden" name="id" value={id} />
      <label className="opt text-[16px]!"><input type="checkbox" name="agree" value="1" required ref={box} onChange={(e) => setAgreed(e.target.checked)} /><span>결제 금액과 취소·변경 정책을 확인했고 동의합니다.</span></label>
      <SubmitButton pending={pending} label="[테스트] 결제하고 예약 확정하기" busyLabel="결제 중…" disabled={!agreed} className="w-full" data-testid="pay-submit" />
      {!agreed && <p className="text-[14px]">위의 칸을 눌러 동의하면 결제할 수 있습니다.</p>}
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
