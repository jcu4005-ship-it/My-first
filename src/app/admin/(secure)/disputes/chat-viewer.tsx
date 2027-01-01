"use client";

import { useActionState } from "react";

import { FormMessage } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

import { openDisputeChatAction, type ChatState } from "./actions";

/** 분쟁 예약의 대화. 사유를 적어야 열리고, 열 때마다 감사 기록이 남는다. 읽기만 할 수 있다 */
export function ChatViewer({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ChatState, FormData>(openDisputeChatAction, {});
  return (
    <section className="mt-4 border border-[var(--rule)] p-4" data-testid="dispute-chat">
      <h3 className="text-sm font-semibold">예약 대화 (신고 내용과 별개)</h3>
      {state.messages ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">열람 기록을 남겼습니다. 전화번호와 이메일은 가렸습니다.{(state.total ?? 0) > state.messages.length ? ` 전체 ${state.total}개 중 최근 ${state.messages.length}개입니다.` : ""}</p>
          {state.messages.length === 0 ? <p className="mt-3 text-sm">주고받은 대화가 없습니다.</p> : (
            <ol className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto">
              {state.messages.map((m) => <li key={m.id} className="text-sm" data-testid="dispute-chat-message" data-from={m.from}><span className="font-semibold">{m.from === "customer" ? "고객" : "메이트"}</span> <time className="text-xs text-muted-foreground">{formatDateTime(m.at)}</time><p className="whitespace-pre-line">{m.body}</p></li>)}
            </ol>
          )}
        </>
      ) : (
        <form action={action} className="mt-2 flex flex-col gap-2">
          <input type="hidden" name="id" value={id} />
          <Input name="reason" placeholder="열람 사유 (5자 이상, 기록됩니다)" aria-label="열람 사유" />
          <Button type="submit" variant="outline" disabled={pending} className="self-start">대화 열람하기</Button>
          <FormMessage message={state.message} tone="error" />
        </form>
      )}
    </section>
  );
}
