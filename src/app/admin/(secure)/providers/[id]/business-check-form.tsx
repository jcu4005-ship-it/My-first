"use client";

import { useState } from "react";

import { SelectField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { recordBusinessCheckAction } from "../actions";

const ITEMS = [
  ["numberMatches", "number_matches", "사업자등록증의 번호와 입력한 번호가 같다"],
  ["nameMatches", "name_matches", "상호, 대표자명, 주소가 사업자등록증과 같다"],
  ["documentOk", "document_ok", "파일이 사업자등록증이고 위·변조 흔적이 없다"],
  ["statusOk", "business_status_ok", "사업 상태가 정상(계속사업자)이다 — 국세청 사업자 상태 조회로 직접 확인"],
] as const;

/** 메이트가 적은 사업자 정보를 사업자등록증과 견준다 (D-083). 틀린 곳만 펼쳐서 고친다. 관리자 수동 확인 4항목은 모두 확인해야 승인할 수 있고, 결과와 메모는 이력에 남는다 */
export function BusinessCheckForm({ applicationId, saved, info }: { applicationId: string; saved: Record<string, boolean> | null; info: { type: string; legalName: string; representative: string; address: string } }) {
  const [state, formProps, pending] = useDirectFormAction(recordBusinessCheckAction);
  const filled = Boolean(info.type && info.legalName && info.representative && info.address);
  // 제출 뒤 폼이 초기화돼도 체크 상태가 사라지지 않게 직접 관리
  const [checked, setChecked] = useState<Record<string, boolean>>(
    Object.fromEntries(ITEMS.map(([name, key]) => [name, saved?.[key] ?? false])),
  );
  return (
    <form {...formProps} noValidate className="flex flex-col gap-3" data-testid="business-check-form">
      <input type="hidden" name="applicationId" value={applicationId} />
      <p className="text-sm">{filled ? "위 정보가 사업자등록증과 같은지 확인해 주세요." : "메이트가 적지 않은 칸이 있습니다. 사업자등록증을 보고 채워 주세요."}</p>
      <details open={!filled} data-testid="business-fix">
      <summary className="btn w-fit">{filled ? "틀린 곳 고치기" : "사업자 정보 적기"}</summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <SelectField name="businessType" label="사업자 유형" defaultValue={info.type} options={[{ value: "", label: "선택해 주세요" }, { value: "individual", label: "개인사업자" }, { value: "corporate", label: "법인사업자" }]} />
        <Field name="legalName" label="상호(법인명)" defaultValue={info.legalName} autoComplete="off" />
        <Field name="representativeName" label="대표자명" defaultValue={info.representative} autoComplete="off" />
        <Field name="businessAddress" label="사업장 주소" defaultValue={info.address} placeholder="서울특별시 강남구…" autoComplete="off" />
      </div>
      </details>
      <p className="mt-2 text-sm font-medium">사업자 확인 (운영팀 수동 확인)</p>
      {ITEMS.map(([name, , label]) => (
        <label key={name} className="flex items-start gap-3 text-sm">
          <input type="checkbox" name={name} checked={checked[name]} onChange={(e) => setChecked((c) => ({ ...c, [name]: e.target.checked }))}
            className="mt-0.5 size-4" data-testid={`business-check-${name}`} />
          <span>{label}</span>
        </label>
      ))}
      <Input name="note" placeholder="확인 메모 (선택, 내부 기록)" aria-label="확인 메모" />
      <Button type="submit" variant="outline" disabled={pending} className="self-start" data-testid="business-check-save">
        {pending ? "저장 중…" : "확인 결과 저장"}
      </Button>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
