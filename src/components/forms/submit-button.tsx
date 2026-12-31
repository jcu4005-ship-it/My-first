import * as React from "react";

import { Button } from "@/components/ui/button";
import { doing } from "@/lib/verb";

/**
 * 폼을 보내는 버튼. 처리 중이면 누른 버튼에만 "저장 중…"처럼 보여 준다.
 * by: 한 폼에 버튼이 여러 개일 때 누른 버튼의 value (useDirectFormAction 의 네 번째 값)
 */
export function SubmitButton({ label, busyLabel, pending, by, value, disabled, ...props }: { label: string; busyLabel?: string; pending: boolean; by?: string; value?: string } & Omit<React.ComponentProps<typeof Button>, "children" | "value">) {
  const busy = pending && (by === undefined || by === value);
  return <Button type="submit" value={value} disabled={pending || disabled} aria-busy={busy} {...props}>{busy ? (busyLabel ?? doing(label)) : label}</Button>;
}
