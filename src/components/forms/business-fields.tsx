"use client";

import { SelectField } from "@/components/forms/controls";
import { BusinessDocumentField } from "@/components/forms/business-document-field";
import { Field } from "@/components/forms/field";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";

/** 사업자 정보 입력칸 묶음 (입점 지원서와 사업자 정보 변경 신청에서 같이 쓴다) */
export function BusinessFields({
  values: v,
  errors: e,
  userId,
  legend = "사업자 정보",
}: {
  values: Record<string, string>;
  errors: Record<string, string>;
  userId: string;
  legend?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-5" data-testid="business-fields">
      {legend && <legend className="eyebrow mb-2 text-muted-foreground">{legend}</legend>}
      <p className="bg-notice px-4 py-3 text-sm text-notice-foreground">
        사업자등록이 있는 개인사업자·법인사업자만 입점할 수 있습니다. 운영팀이 사업자등록증과 대조해 직접 확인한 뒤 입점을 승인합니다.
      </p>
      <SelectField name="businessType" label="사업자 유형" defaultValue={v.businessType ?? ""} error={e.businessType}
        options={[{ value: "", label: "선택해 주세요" }, { value: "individual", label: "개인사업자" }, { value: "corporate", label: "법인사업자" }]} />
      <Field name="businessNumber" label="사업자등록번호" defaultValue={v.businessNumber} error={e.businessNumber} inputMode="numeric"
        placeholder="000-00-00000" hint="숫자 10자리. 화면에는 앞 3자리만 보이게 가려서 표시합니다." autoComplete="off" />
      <Field name="legalName" label="상호(법인명)" defaultValue={v.legalName} error={e.legalName} />
      <Field name="representativeName" label="대표자명" defaultValue={v.representativeName} error={e.representativeName} />
      <Field name="businessAddress" label="사업장 주소" defaultValue={v.businessAddress} error={e.businessAddress} />
      <SelectField name="businessRegion" label="사업장 지역(시·도)" defaultValue={v.businessRegion ?? ""} error={e.businessRegion}
        options={[{ value: "", label: "선택해 주세요" }, ...BUSINESS_REGIONS.map((r) => ({ value: r, label: r }))]} />
      <Field name="businessItem" label="업태·종목" defaultValue={v.businessItem} error={e.businessItem} placeholder="예: 서비스업 / 행사 진행" />
      <BusinessDocumentField userId={userId} initialPath={v.documentPath ?? ""} error={e.documentPath} />
    </fieldset>
  );
}
