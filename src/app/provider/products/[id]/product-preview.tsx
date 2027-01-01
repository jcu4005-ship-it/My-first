"use client";

import { Check } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { formatShort } from "@/lib/format";
import { publicImageUrl } from "@/lib/storage/images";
import { normalizePrice } from "@/lib/validation/product";

export type Draft = { title: string; summary: string; description: string; events: number; regions: string; startingPrice: string; priceType: string; cancellationPolicy: string };

/** 적는 동안 옆에 보이는 목록 모습과, 심사를 요청하려면 남은 칸 (심사 조건은 productSubmitSchema 와 같다) */
export function ProductPreview({ now, photos, category, hall }: { now: Draft; photos: { path: string }[]; category: string; hall: boolean }) {
  const len = (s: string) => s.trim().length;
  const price = normalizePrice(now.startingPrice);
  const need = [
    { id: "title", label: "상품명", ok: len(now.title) >= 2 },
    { id: "summary", label: "한 줄 소개", ok: len(now.summary) >= 5 },
    { id: "regions", label: "활동 지역", ok: len(now.regions) > 0 },
    { id: "description", label: "상세 설명", ok: len(now.description) >= 20 },
    { id: "product-form-events", label: "행사", ok: now.events > 0 },
    { id: "startingPrice", label: hall ? "계약금" : "가격", ok: price !== "" },
    { id: "photos", label: "사진", ok: photos.length > 0 },
    { id: "cancellationPolicy", label: "취소·변경 정책", ok: len(now.cancellationPolicy) >= 10 },
  ];
  const left = need.filter((n) => !n.ok);
  return (
    <aside className="mt-10 border-t border-foreground pt-5 lg:sticky lg:top-24 lg:mt-0" aria-label="미리보기와 남은 칸" data-testid="product-preview">
      <h2>고객이 보는 목록 모습</h2>
      <div className="mt-4 max-w-[260px]">
        <span className="mate-photo-box block" style={{ aspectRatio: "3 / 4" }}><Cover src={photos[0] ? publicImageUrl("product-photos", photos[0].path) : null} alt="" service={category} sizes="260px" /></span>
        <span className="mate-text mt-2.5">
          <span className="mate-name">{now.title.trim() || "상품명"}</span>
          <span className="mate-sub">{now.summary.trim() || "한 줄 소개"}</span>
          <span className="mate-price">{price ? `${hall ? "계약금 " : now.priceType === "consult" ? "유료 상담 " : ""}${formatShort(Number(price))}${hall || now.priceType === "consult" ? "" : "부터"}` : "가격"}</span>
        </span>
      </div>
      <p className="m-strong mt-7 text-[16px]" role="status" data-testid="product-left">{left.length === 0 ? "심사를 요청할 수 있습니다" : `심사 요청까지 ${left.length}칸 남았습니다`}</p>
      <ul className="mt-2 border-t border-border">
        {need.map((n) => <li key={n.id} className="border-b border-border"><a href={`#${n.id}`} className="row min-h-[44px]! text-[16px]" data-done={n.ok}><span className={n.ok ? "text-muted-foreground" : "font-semibold!"}>{n.label}</span>{n.ok ? <Check role="img" aria-label="적음" className="size-5" strokeWidth={1.75} /> : <span className="text-[14px] text-muted-foreground">비어 있음</span>}</a></li>)}
      </ul>
    </aside>
  );
}
