"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { sendMessageAction } from "./actions";

export function MessageForm({ id }: { id: string }) {
  const [state, formProps, pending] = useDirectFormAction(sendMessageAction);
  const ref = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state.status === "success" && ref.current) ref.current.value = "";
  }, [state]);
  // 화면을 보고 있을 때만 새 메시지를 확인한다
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 15_000);
    return () => clearInterval(t);
  }, [router]);
  return (
    <form {...formProps} className="mt-6" data-testid="chat-form">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-col gap-3">
        <textarea ref={ref} name="body" rows={2} maxLength={1000} required aria-label="메시지" placeholder="메시지를 입력하세요" className="w-full resize-none py-2 text-[16px]" />
        <SubmitButton pending={pending} label="메시지 보내기" className="w-full" />
      </div>
      {state.status === "error" && <FormMessage message={state.message} />}
    </form>
  );
}
