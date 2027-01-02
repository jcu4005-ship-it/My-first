"use client";

import { useState } from "react";

import { EventChecks } from "@/components/forms/category-checks";
import { SelectField, TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { MultiPhotoField } from "@/components/forms/multi-photo-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import type { CategoryGroup } from "@/lib/categories/tree";
import { HALL } from "@/config/wedding";
import type { HallInfo } from "@/lib/products/hall-info";
import type { HallTerm } from "@/lib/products/hall-terms";
import { PRODUCT_LIMITS } from "@/lib/validation/product";

import { ProductPreview, type Draft } from "./product-preview";
import { HallInfoFields } from "./hall-info-fields";
import { HallTermsFields } from "./hall-terms-fields";
import { saveProductAction } from "../actions";

export type ProductFormDefaults = {
  title: string;
  summary: string;
  description: string;
  events: string[];
  services: string[];
  regions: string;
  startingPrice: string;
  priceNote: string;
  serviceDuration: string;
  priceType: string;
  inclusions: string;
  cancellationPolicy: string;
  options: { name: string; price: string; description: string }[];
  photos: { path: string; alt: string }[];
  hallTerms: HallTerm[];
  hallInfo: HallInfo | null;
};

const read = (form: HTMLFormElement): Draft => {
  const d = new FormData(form), get = (k: string) => String(d.get(k) ?? "");
  return { title: get("title"), summary: get("summary"), description: get("description"), events: d.getAll("events").length, regions: get("regions"), startingPrice: get("startingPrice"), priceType: get("priceType"), cancellationPolicy: get("cancellationPolicy") };
};

/** 상품 등록·수정 폼: 임시 저장 / 심사 요청 (같은 폼, 버튼으로 구분) */
export function ProductForm({
  productId,
  versionId,
  userId,
  defaults,
  events,
  services,
}: {
  productId: string;
  versionId: string;
  userId: string;
  defaults: ProductFormDefaults;
  events: CategoryGroup[];
  /** 내가 승인받은 직군. 첫 번째가 이 상품의 대표 직군(고정) */
  services: { slug: string; name: string }[];
}) {
  const [state, formProps, pending, by] = useDirectFormAction(saveProductAction);
  const e = state.fieldErrors ?? {};
  const [options, setOptions] = useState(defaults.options);
  const hallFirst = services[0]?.slug === HALL || defaults.services.includes(HALL); // 처음부터 웨딩홀 상품이면 가격과 사진을 맨 위에 둔다
  const [hall, setHall] = useState(hallFirst);
  const [shots, setShots] = useState(defaults.photos);
  const [now, setNow] = useState<Draft>({ title: defaults.title, summary: defaults.summary, description: defaults.description, events: defaults.events.length, regions: defaults.regions, startingPrice: defaults.startingPrice, priceType: defaults.priceType, cancellationPolicy: defaults.cancellationPolicy });
  const setOption = (i: number, key: "name" | "price" | "description", value: string) =>
    setOptions((prev) => prev.map((o, j) => (j === i ? { ...o, [key]: value } : o)));

  const photos = (
    <fieldset id="photos" className="flex scroll-mt-20 flex-col gap-5">
        <legend >사진</legend>
        <p className="text-sm text-muted-foreground" data-testid="photo-rule">실제 작업 사진이 1장 이상 있어야 심사를 요청할 수 있습니다. 3장 이상을 권합니다.{shots.length > 0 && shots.length < 3 && <span className="mt-1 block font-semibold! text-foreground" data-testid="photo-more">지금 {shots.length}장입니다. {hall ? "홀 전경, 입장로, 식사 공간" : "전체 모습, 가까이 찍은 모습, 실제 현장"}을 더 올리면 고객이 이해하기 쉽습니다.</span>}</p>
        <MultiPhotoField bucket="product-photos" userId={userId} initial={defaults.photos} max={PRODUCT_LIMITS.photos} error={e.photos} onPhotos={setShots} />
      </fieldset>
  );

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-x-14">
    <form {...formProps} onInput={(ev) => setNow(read(ev.currentTarget))} className="m-groups flex flex-col gap-7" noValidate data-testid="product-form">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="versionId" value={versionId} />
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />

      {hallFirst && hall && <HallInfoFields info={defaults.hallInfo} errors={e} />}
      {hallFirst && photos}

      <fieldset className="flex flex-col gap-5">
        <legend >기본 정보</legend>
        <Field name="title" label="상품명" defaultValue={defaults.title} error={e.title} maxLength={PRODUCT_LIMITS.title} placeholder="예: 따뜻한 웨딩 사회 (하객 눈높이 진행)" />
        <Field name="summary" label="한 줄 소개" defaultValue={defaults.summary} error={e.summary} maxLength={PRODUCT_LIMITS.summary} hint="목록에 보입니다. 5자 이상" />
        <div id="product-form-events" className="scroll-mt-20"><EventChecks groups={events} selected={defaults.events} legend="어떤 행사에 맞는 상품인가요? (여러 개 선택)" hint="준비 중인 행사는 문을 열면 고객에게 보입니다." error={e.events} testId="product-event-checks" /></div>
        <fieldset data-testid="product-service-checks">
          <legend className="text-sm font-medium">상품의 직군</legend>
          <p className="mt-1.5 text-xs text-muted-foreground">대표 직군은 상품을 만들 때 정해집니다. 한 상품에 여러 일이 들어 있으면 함께 골라 주세요 (최대 5개).</p>
          <div className="picks mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
            {services.map((s, i) => (
              <label key={s.slug} className="opt">
                <input type="checkbox" name="services" value={s.slug} defaultChecked={i === 0 || defaults.services.includes(s.slug)} disabled={i === 0} onChange={s.slug === HALL ? (ev) => setHall(ev.target.checked) : undefined} /><span>{s.name}{i === 0 && <span className="ml-1.5 text-[14px] text-muted-foreground">대표</span>}</span>
              </label>
            ))}
          </div>
          {e.services && <p className="mt-2 text-xs text-destructive" role="alert">{e.services}</p>}
        </fieldset>
        <Field name="regions" label="활동 지역" defaultValue={defaults.regions} error={e.regions} hint="쉼표(,)로 나눠 입력합니다. 시·도 이름으로 적으면 고객 검색에 잘 보입니다. 예: 서울, 경기 (최대 10곳)" />
        <TextareaField name="description" label="상세 설명" defaultValue={defaults.description} error={e.description} rows={8} maxLength={PRODUCT_LIMITS.description} hint="진행 방식, 경력, 준비 과정을 구체적으로 적어 주세요. 20자 이상" />
      </fieldset>

      <fieldset className="flex flex-col gap-5">
        <legend >가격과 포함 내용</legend>
        <SelectField name="priceType" label="상품 유형" defaultValue={defaults.priceType} error={e.priceType} options={[{ value: "fixed", label: "정해진 가격 상품" }, { value: "consult", label: "유료 상담 상품 (행사 가격을 정하기 어려울 때)" }]} />
        <Field name="serviceDuration" label="진행 시간 (선택)" defaultValue={defaults.serviceDuration} error={e.serviceDuration} maxLength={PRODUCT_LIMITS.serviceDuration} placeholder="예: 예식 1회, 약 2시간" />
        <Field name="startingPrice" label={hall ? "예약할 때 결제하는 계약금 (원)" : "기본 가격 (원)"} defaultValue={defaults.startingPrice} error={e.startingPrice} inputMode="numeric" placeholder="300000" hint={hall ? "고객은 예약할 때 이 금액과 고른 옵션만 결제합니다. 대관료와 식대는 웨딩홀 정보에 따로 적어 주세요." : "고객이 이 가격에 옵션을 더해 예약합니다. 상담 상품이면 상담 비용을 적어 주세요."} />
        <Field name="priceNote" label="추가 비용이 생기는 경우 (선택)" defaultValue={defaults.priceNote} error={e.priceNote} maxLength={PRODUCT_LIMITS.priceNote} placeholder="예: 식장 거리와 시간에 따라 달라집니다" />
        <TextareaField name="inclusions" label="포함 내용 (선택)" defaultValue={defaults.inclusions} error={e.inclusions} rows={4} hint="한 줄에 하나씩 적습니다. 최대 20줄" />
      </fieldset>

      {services.some((s) => s.slug === HALL) && <input type="hidden" name="hall" value={hall ? "1" : "0"} />}
      {!hallFirst && hall && <HallInfoFields info={defaults.hallInfo} errors={e} />}
      {hall && <HallTermsFields defaults={defaults.hallTerms} errors={e} />}

      <fieldset className="flex flex-col gap-4" data-testid="product-options">
        <legend >옵션 (선택, 최대 {PRODUCT_LIMITS.options}개)</legend>
        {options.map((o, i) => (
          <div key={i} className="grid gap-3 border-t pt-4 sm:grid-cols-[1fr_9rem]" data-testid="product-option-row">
            <Field name={`optionName_${i}`} label={`옵션 ${i + 1} 이름`} value={o.name} onChange={(ev) => setOption(i, "name", ev.target.value)} error={e[`optionName_${i}`]} maxLength={PRODUCT_LIMITS.optionName} />
            <Field name={`optionPrice_${i}`} label="추가 금액 (원)" value={o.price} onChange={(ev) => setOption(i, "price", ev.target.value)} error={e[`optionPrice_${i}`]} inputMode="numeric" />
            <div className="sm:col-span-2">
              <Field name={`optionDescription_${i}`} label="설명 (선택)" value={o.description} onChange={(ev) => setOption(i, "description", ev.target.value)} error={e[`optionDescription_${i}`]} maxLength={PRODUCT_LIMITS.optionDescription} />
            </div>
            <button type="button" className="btn btn-red m-btn sm:col-span-2" onClick={() => setOptions((prev) => prev.filter((_, j) => j !== i))}>
              옵션 빼기
            </button>
          </div>
        ))}
        {options.length < PRODUCT_LIMITS.options && (
          <Button type="button" variant="outline" onClick={() => setOptions((prev) => [...prev, { name: "", price: "", description: "" }])} data-testid="product-option-add">
            옵션 추가하기
          </Button>
        )}
      </fieldset>

      {!hallFirst && photos}

      <fieldset className="flex flex-col gap-5">
        <legend >정책 안내</legend>
        <TextareaField name="cancellationPolicy" label="취소·변경 정책" defaultValue={defaults.cancellationPolicy} error={e.cancellationPolicy} rows={4} maxLength={PRODUCT_LIMITS.cancellationPolicy} hint="예: 행사 7일 전까지 무료 취소, 이후 협의. 10자 이상" />
      </fieldset>

      <div className="flex gap-2">
        <SubmitButton pending={pending} by={by} label="임시 저장하기" name="intent" value="save" className="flex-1 basis-0" variant="outline" data-testid="product-save" />
        <SubmitButton pending={pending} by={by} label="심사 요청하기" name="intent" value="submit" className="flex-1 basis-0" data-testid="product-submit" />
      </div>
      <p className="text-xs text-muted-foreground">심사를 요청하면 운영팀이 확인하는 동안 내용을 바꿀 수 없습니다. 요청은 취소할 수 있습니다.</p>
    </form>
    <ProductPreview now={now} photos={shots} category={services[0]?.slug ?? ""} hall={hall} />
    </div>
  );
}
