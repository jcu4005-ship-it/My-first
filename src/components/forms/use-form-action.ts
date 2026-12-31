"use client";

import { startTransition, useActionState, useState } from "react";
import type { FormEvent } from "react";

import { initialFormState, type FormState } from "@/lib/forms";

type Versioned = FormState & { version?: number };

/**
 * useActionState + 결과마다 바뀌는 version.
 * React 19는 제출 뒤 폼을 초기화하는데, <select defaultValue>는 다시 채워지지 않아
 * 오류가 난 뒤 선택값이 사라진다. <form key={version}>로 다시 그려 입력값을 그대로 보여 준다.
 */
export function useFormAction(fn: (prev: FormState, formData: FormData) => Promise<FormState>) {
  const [state, action, pending] = useActionState<Versioned, FormData>(
    async (prev, formData) => ({ ...(await fn(prev, formData)), version: (prev.version ?? 0) + 1 }),
    initialFormState,
  );
  return [state, action, pending, state.version ?? 0] as const;
}

/**
 * 제출 결과가 나와도 입력칸을 자동으로 비우지 않는 폼 처리.
 * React 19는 <form action={함수}>로 제출하면 결과가 나온 "뒤에 잠시 늦게" 입력칸을 초기화한다. 그 사이에 사용자가
 * (또는 자동 시험이) 새로 입력한 값이 지워질 수 있다. 화면 준비 후에는 직접 제출(startTransition)해서 이 초기화를 피한다.
 * 화면 준비 전에는 form 의 action 으로 기본 제출한다 (ActionForm 과 같은 방식).
 * 폼을 다시 그리지 않으므로 입력 중인 값과 선택값, 파일 올리기 상태가 그대로 유지된다.
 */
export function useDirectFormAction(fn: (prev: FormState, formData: FormData) => Promise<FormState>) {
  const [state, action, pending] = useActionState<FormState, FormData>(fn, initialFormState);
  const [by, setBy] = useState(""); // 버튼이 여러 개인 폼에서 누른 버튼
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    // 누른 버튼(name/value, 예: intent=save|submit)도 함께 보낸다
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const formData = new FormData(form, submitter);
    setBy(submitter?.getAttribute("value") ?? "");
    startTransition(() => action(formData));
  };
  return [state, { action, onSubmit }, pending, by] as const;
}
