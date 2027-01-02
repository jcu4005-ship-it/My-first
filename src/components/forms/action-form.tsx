"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";

import { FormMessage } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { initialFormState, type FormState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { did, doing } from "@/lib/verb";

type Note = { name: string; placeholder: string; /** 숫자만 받는 칸 */ numeric?: boolean };
type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** 버튼 하나(+선택적 사유 입력)로 서버 처리를 실행하는 작은 폼 */
export function ActionForm({
  action,
  hidden,
  label,
  variant = "outline",
  note,
  choice,
  confirmText,
  done,
  testId,
  className,
  buttonClassName,
}: {
  action: Action;
  hidden: Record<string, string>;
  label: string;
  variant?: "default" | "outline" | "danger";
  note?: Note | Note[];
  /** 버튼 앞에 고르는 칸 하나 */
  choice?: { name: string; label: string; options: { value: string; label: string }[] };
  confirmText?: string;
  /** 끝난 뒤 버튼이 사라지는 경우에 보여 줄 말 (기본: 버튼 이름에서 만든다) */
  done?: string;
  testId?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const sentAt = useRef<string | null>(null); // 처리 중이면 누른 화면의 주소
  const doneText = useRef("");
  useEffect(() => { doneText.current = done ?? did(label); });
  // 성공하면 입력칸을 비우고, 오류면 쓴 내용을 그대로 둠
  useEffect(() => {
    sentAt.current = null;
    if (state.status === "success") formRef.current?.reset();
  }, [state]);
  // 처리에 성공해 목록이 바뀌면서 이 버튼이 사라지면, 아래에 적을 자리가 없으니 화면 위에 알려 준다
  useEffect(() => () => {
    const from = sentAt.current, text = doneText.current;
    if (from) setTimeout(() => { if (window.location.href === from) toast(text); }, 60);
  }, []);
  return (
    <form
      ref={formRef}
      action={formAction}
      data-testid={testId}
      className={cn("flex flex-col gap-2", className)}
      onSubmit={(e) => {
        // 화면 준비 후에는 직접 제출(기본 제출은 입력을 비움). 준비 전에는 기본 제출(action)로 동작
        e.preventDefault();
        if (confirmText && !window.confirm(confirmText)) return;
        const fd = new FormData(e.currentTarget);
        sentAt.current = window.location.href;
        startTransition(() => formAction(fd));
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {choice && (
        <label className="flex flex-col gap-2 text-sm font-medium">{choice.label}
          <select name={choice.name} className="h-11 max-w-xs rounded-xl border border-border bg-white px-3 text-base font-normal sm:text-sm">{choice.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        </label>
      )}
      {[note ?? []].flat().map((n) => <Input key={n.name} name={n.name} placeholder={n.placeholder} aria-label={n.placeholder} inputMode={n.numeric ? "numeric" : undefined} />)}
      <Button type="submit" variant={variant} disabled={pending} aria-busy={pending} className={cn("self-start", buttonClassName)}>
        {pending ? doing(label) : label}
      </Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
