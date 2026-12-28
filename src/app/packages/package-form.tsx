"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";

import { requestPackageAction } from "./actions";

type Item = { slug: string; title: string; category_name: string; provider_name: string; starting_price: number | null };

/** 같은 날짜가 열린 상품 중 여러 개를 골라 한 번에 요청한다 (사업자마다 따로 수락·거절) */
export function PackageForm({ day, items }: { day: string; items: Item[] }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(requestPackageAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="package-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="day" value={day} />
      <fieldset>
        <legend className="text-sm font-semibold">함께 요청할 상품 (최대 5개)</legend>
        <ul className="mt-3 flex flex-col gap-2">
          {items.map((p) => (
            <li key={p.slug}>
              <label className="flex cursor-pointer items-start gap-3 border p-3 text-sm has-[:checked]:border-foreground has-[:checked]:bg-notice" data-testid="package-item" data-title={p.title}>
                <input type="checkbox" name="slugs" value={p.slug} className="mt-1 size-4" />
                <span>
                  <span className="block font-semibold">{p.title}</span>
                  <span className="block text-muted-foreground">{p.category_name} · {p.provider_name}{p.starting_price != null ? ` · ${formatPrice(p.starting_price)}부터` : ""}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div>
        <label htmlFor="package-note" className="text-sm font-semibold">사업자들에게 전할 내용 (선택)</label>
        <textarea id="package-note" name="note" rows={4} maxLength={1000} placeholder="행사 장소, 인원, 원하는 분위기 등을 적어 주세요" className="mt-2 w-full border border-border bg-card p-3 text-sm" />
      </div>
      <p className="text-xs text-muted-foreground">사업자마다 따로 수락하거나 거절해요. 일부만 확정될 수 있고, 그 경우의 처리 방식은 아직 정해지지 않았어요. 결제는 없어요.</p>
      <div>
        <Button type="submit" disabled={pending} data-testid="package-submit">{pending ? "요청 중…" : "한 번에 요청하기"}</Button>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
