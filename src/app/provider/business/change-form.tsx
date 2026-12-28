"use client";

import { BusinessFields } from "@/components/forms/business-fields";
import { FormMessage } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { providerBusinessChangeAction } from "./actions";

export function BusinessChangeForm({ defaults, userId }: { defaults: Record<string, string>; userId: string }) {
  const [state, action, pending, version] = useFormAction(providerBusinessChangeAction);
  return (
    <form key={version} action={action} className="flex flex-col gap-6" noValidate data-testid="business-change-form">
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      <BusinessFields values={state.values ?? defaults} errors={state.fieldErrors ?? {}} userId={userId} legend="새 사업자 정보" />
      <p className="text-xs text-muted-foreground">
        신청하면 운영팀이 확인하는 동안 새 판매가 잠시 멈춰요. 이미 확정된 예약과 공개 프로필은 그대로 유지돼요.
      </p>
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? "처리 중…" : "사업자 정보 변경 신청"}
      </Button>
    </form>
  );
}
