"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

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
      <div className="flex items-end gap-2">
        <textarea ref={ref} name="body" rows={2} maxLength={1000} required aria-label="메시지" placeholder="메시지를 입력하세요" className="min-w-0 flex-1 border p-3 text-[15px]" />
        <Button type="submit" disabled={pending}>{pending ? "전송 중" : "보내기"}</Button>
      </div>
      {state.status === "error" && <FormMessage message={state.message} />}
    </form>
  );
}
