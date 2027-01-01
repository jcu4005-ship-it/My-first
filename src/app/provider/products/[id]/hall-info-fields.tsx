"use client";

import { useState } from "react";

import { Field } from "@/components/forms/field";
import { SelectField } from "@/components/forms/controls";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { MEAL_TYPES, type HallInfo } from "@/lib/products/hall-info";

/** 웨딩홀 상품: 예상 총액에 쓰는 세 칸을 먼저, 그다음 위치와 인원 */
export function HallInfoFields({ info, errors: e }: { info: HallInfo | null; errors: Record<string, string> }) {
  const none = { value: "", label: "선택 안 함" };
  const [key, setKey] = useState<Record<string, string>>({ hallRentalPrice: String(info?.rental_price ?? ""), hallMealPrice: String(info?.meal_price ?? ""), hallMinGuarantee: String(info?.min_guarantee ?? "") });
  const set = (ev: React.ChangeEvent<HTMLInputElement>) => setKey({ ...key, [ev.target.name]: ev.target.value });
  const blank = ([["hallRentalPrice", "대관료"], ["hallMealPrice", "식대"], ["hallMinGuarantee", "최소 보증 인원"]] as const).filter(([k]) => key[k].trim() === "").map(([, name]) => name);
  return (
    <fieldset className="flex flex-col gap-5" data-testid="product-hall-info">
      <legend>웨딩홀 정보</legend>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field name="hallRentalPrice" label="대관료 (원, 없으면 0)" inputMode="numeric" value={key.hallRentalPrice} onChange={set} error={e.hallRentalPrice} placeholder="3000000" />
        <Field name="hallMealPrice" label="식대 (1인, 원)" inputMode="numeric" value={key.hallMealPrice} onChange={set} error={e.hallMealPrice} placeholder="70000" />
        <Field name="hallMinGuarantee" label="최소 보증 인원 (명)" inputMode="numeric" value={key.hallMinGuarantee} onChange={set} error={e.hallMinGuarantee} placeholder="200" />
      </div>
      <div aria-live="polite">
        {blank.length > 0
          ? <p className="border border-[#77736d] bg-notice px-4 py-3 text-[16px] leading-[1.6] break-keep" data-testid="hall-missing"><strong className="font-semibold!">고객에게 예상 총액이 보이지 않습니다.</strong> 비어 있는 칸: {blank.join(", ")}</p>
          : <p className="text-sm text-muted-foreground">이 세 가지로 고객에게 예상 총액을 보여 줍니다. 예약 금액에는 더해지지 않습니다.</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField name="hallRegion" label="위치 (시·도)" options={[none, ...BUSINESS_REGIONS.map((r) => ({ value: r, label: r }))]} defaultValue={info?.region ?? ""} error={e.hallRegion} />
        <Field name="hallDistrict" label="위치 (구·군)" defaultValue={info?.district ?? ""} error={e.hallDistrict} maxLength={20} placeholder="예: 구로구" />
        <Field name="hallSeats" label="좌석 수 (명)" inputMode="numeric" defaultValue={info?.seats ?? ""} error={e.hallSeats} placeholder="220" />
        <Field name="hallMaxGuests" label="최대 인원 (명)" inputMode="numeric" defaultValue={info?.max_guests ?? ""} error={e.hallMaxGuests} placeholder="500" />
        <Field name="hallInterval" label="예식 간격 (분)" inputMode="numeric" defaultValue={info?.interval_min ?? ""} error={e.hallInterval} placeholder="120" />
        <SelectField name="hallMealType" label="식사 종류" options={[none, ...MEAL_TYPES.map(([value, label]) => ({ value, label }))]} defaultValue={info?.meal_type ?? ""} />
      </div>
      <p className="text-sm text-muted-foreground">비워 둔 칸은 고객 화면에 나오지 않습니다.</p>
    </fieldset>
  );
}
