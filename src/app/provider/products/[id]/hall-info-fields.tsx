import { Field } from "@/components/forms/field";
import { SelectField } from "@/components/forms/controls";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { MEAL_TYPES, type HallInfo } from "@/lib/products/hall-info";

/** 웨딩홀 상품: 위치, 인원, 식대, 대관료, 예식 간격 */
export function HallInfoFields({ info, errors: e }: { info: HallInfo | null; errors: Record<string, string> }) {
  const none = { value: "", label: "선택 안 함" };
  return (
    <fieldset className="flex flex-col gap-5" data-testid="product-hall-info">
      <legend>웨딩홀 정보</legend>
      <p className="text-sm text-muted-foreground">비워 둔 칸은 고객에게 &quot;예식장에 확인하세요&quot;로 보여요. 식대와 대관료는 안내로만 보이고, 예약 금액에는 더해지지 않아요.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField name="hallRegion" label="위치 (시·도)" options={[none, ...BUSINESS_REGIONS.map((r) => ({ value: r, label: r }))]} defaultValue={info?.region ?? ""} error={e.hallRegion} />
        <Field name="hallDistrict" label="위치 (구·군)" defaultValue={info?.district ?? ""} error={e.hallDistrict} maxLength={20} placeholder="예: 구로구" />
        <Field name="hallSeats" label="좌석 수 (명)" inputMode="numeric" defaultValue={info?.seats ?? ""} error={e.hallSeats} placeholder="220" />
        <Field name="hallMaxGuests" label="최대 인원 (명)" inputMode="numeric" defaultValue={info?.max_guests ?? ""} error={e.hallMaxGuests} placeholder="500" />
        <Field name="hallMinGuarantee" label="최소 보증 인원 (명)" inputMode="numeric" defaultValue={info?.min_guarantee ?? ""} error={e.hallMinGuarantee} placeholder="200" />
        <Field name="hallInterval" label="예식 간격 (분)" inputMode="numeric" defaultValue={info?.interval_min ?? ""} error={e.hallInterval} placeholder="120" />
        <SelectField name="hallMealType" label="식사 종류" options={[none, ...MEAL_TYPES.map(([value, label]) => ({ value, label }))]} defaultValue={info?.meal_type ?? ""} />
        <Field name="hallMealPrice" label="식대 (1인, 원)" inputMode="numeric" defaultValue={info?.meal_price ?? ""} error={e.hallMealPrice} placeholder="70000" />
        <Field name="hallRentalPrice" label="대관료 (원, 없으면 0)" inputMode="numeric" defaultValue={info?.rental_price ?? ""} error={e.hallRentalPrice} placeholder="3000000" />
      </div>
    </fieldset>
  );
}
