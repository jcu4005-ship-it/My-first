import * as React from "react";

import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function SelectField({
  name,
  label,
  options,
  groups = [],
  defaultValue,
  error,
  className,
  idPrefix,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  /** 묶음별 선택지 (options 뒤에 이어서 보인다) */
  groups?: { label: string; options: { value: string; label: string }[] }[];
  defaultValue?: string;
  error?: string;
  className?: string;
  /** 같은 화면에 같은 이름의 입력칸이 여러 폼에 있을 때 id 충돌을 피함 */
  idPrefix?: string;
}) {
  const id = idPrefix ? `${idPrefix}-${name}` : name;
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        className="h-11 w-full min-w-0 max-w-full rounded-xl border border-border bg-white px-3 text-base sm:text-sm"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </optgroup>
        ))}
      </select>
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}

export function TextareaField({
  name,
  label,
  error,
  hint,
  ...props
}: { name: string; label: string; error?: string; hint?: string } & React.ComponentProps<"textarea">) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Textarea id={name} name={name} aria-invalid={error ? true : undefined} {...props} />
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}

export function StatusPill({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "accent" | "ok" | "warn" }) {
  const tones = {
    muted: "border-border text-muted-foreground",
    accent: "border-foreground text-foreground",
    ok: "border-foreground bg-muted text-foreground",
    warn: "border-[#9a3a14] text-[#9a3a14]",
  };
  return (
    <span className={cn("inline-flex items-center border px-2 py-0.5 text-xs", tones[tone])} data-tone={tone} data-testid="status-pill">
      {children}
    </span>
  );
}
