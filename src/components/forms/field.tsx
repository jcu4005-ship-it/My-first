import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** 라벨 + 입력 + 오류 문구 묶음 */
export function Field({
  name,
  label,
  error,
  hint,
  idPrefix,
  icon: Icon,
  ...inputProps
}: { name: string; label: string; error?: string; hint?: string; /** 같은 화면에 같은 이름의 입력칸이 여러 폼에 있을 때 id 충돌을 피함 */ idPrefix?: string; /** 입력칸 앞의 작은 그림 */ icon?: LucideIcon } & React.ComponentProps<"input">) {
  const id = idPrefix ? `${idPrefix}-${name}` : name;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className={Icon && "with-icon"}>
        <Input
          id={id}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
          {...inputProps}
        />
        {Icon && <Icon aria-hidden strokeWidth={1.7} />}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormMessage({ message, tone = "error" }: { message?: string; tone?: "error" | "success" }) {
  if (!message) return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      data-testid={tone === "error" ? "form-error" : "form-success"}
      className={
        tone === "error"
          ? "rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          : "rounded-lg bg-notice px-3 py-2 text-sm text-notice-foreground"
      }
    >
      {message}
    </p>
  );
}
