"use client";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import type { FormState } from "@/lib/forms";

/** 긴 글 한 칸과 보내기 버튼 (상품 문의와 답변) */
export function TextForm({ action: fn, hidden, name, label, hint, min, max, rows = 5, submit, testId }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; hidden: Record<string, string>; name: string; label: string; hint?: string; min: number; max: number; rows?: number; submit: string; testId: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(fn);
  const id = `${testId}-${hidden.id ?? "new"}`;
  return (
    <form action={action} onSubmit={onSubmit} data-testid={testId} className="flex flex-col gap-3">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label htmlFor={id} className="text-[16px] font-semibold">{label}</label>
      <textarea id={id} name={name} rows={rows} minLength={min} maxLength={max} required aria-describedby={hint ? `${id}-hint` : undefined} className="w-full border border-border bg-card p-3 text-[16px]" />
      {hint && <p id={`${id}-hint`} className="text-[14px] leading-[1.6] break-keep text-muted-foreground">{hint}</p>}
      <SubmitButton pending={pending} label={submit} className="w-full" />
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
