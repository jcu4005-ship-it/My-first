"use client";

import { useState } from "react";

import { Field } from "@/components/forms/field";
import { SelectField } from "@/components/forms/controls";
import { HALL_ITEMS, HALL_POLICIES, type HallTerm } from "@/lib/products/hall-terms";

const OPTIONS = [{ value: "", label: "선택 안 함" }, ...HALL_POLICIES.map(([value, label]) => ({ value, label }))];

/** 웨딩홀 상품: 항목별로 포함인지, 외부 업체를 쓸 수 있는지, 비용이 더 드는지 적는다 */
export function HallTermsFields({ defaults, errors }: { defaults: HallTerm[]; errors: Record<string, string> }) {
  const [policy, setPolicy] = useState<Record<string, string>>(Object.fromEntries(defaults.map((t) => [t.item, t.policy])));
  return (
    <fieldset className="flex flex-col gap-4" data-testid="product-hall-terms">
      <legend>항목별 포함과 외부 업체</legend>
      <p className="text-sm text-muted-foreground">고객이 예약 전에 확인하는 내용입니다. 고르지 않은 항목은 &quot;예식장에 확인할 항목&quot;으로 모아서 보입니다.</p>
      {HALL_ITEMS.map(([item, name]) => {
        const now = policy[item] ?? "";
        return (
          <div key={item} className="grid gap-3 border-t pt-4 sm:grid-cols-2" data-item={item} onChange={(e) => { if (e.target instanceof HTMLSelectElement) setPolicy({ ...policy, [item]: e.target.value }); }}>
            <SelectField name={`hallPolicy_${item}`} label={name} options={OPTIONS} defaultValue={now} />
            {now !== "" && now !== "included" && (
              <Field name={`hallPrice_${item}`} label={now === "extra" ? "추가 비용 (원)" : "추가 비용 (원, 있을 때만)"} aria-label={`${name} 추가 비용`} inputMode="numeric" defaultValue={defaults.find((t) => t.item === item)?.extra_price ?? ""} error={errors[`hallPrice_${item}`]} />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
