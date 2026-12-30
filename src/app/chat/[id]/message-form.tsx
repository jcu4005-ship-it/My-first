"use client";

import { Send } from "lucide-react";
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
        <textarea ref={ref} name="body" rows={1} maxLength={1000} required aria-label="메시지" placeholder="메시지를 입력하세요" className="min-w-0 flex-1 resize-none rounded-[24px]! border px-5 py-3 text-[15px]" />
        <Button type="submit" size="icon" disabled={pending} aria-label="보내기" className="size-12 shrink-0 rounded-full"><Send aria-hidden className="size-5" /></Button>
      </div>
      {state.status === "error" && <FormMessage message={state.message} />}
    </form>
  );
}
