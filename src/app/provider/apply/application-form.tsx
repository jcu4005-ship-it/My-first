"use client";

import { useEffect, useRef, useState } from "react";

import { BusinessDocumentField } from "@/components/forms/business-document-field";
import { SelectField, TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { WorksField } from "@/components/forms/works-field";
import { Steps } from "@/components/layout/steps";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { providerStepOf } from "@/lib/validation/provider-application";
import { splitSlugs, type CategoryGroup } from "@/lib/categories/tree";

import { HALL } from "@/config/wedding";
import { formatPrice } from "@/lib/format";
import { workFile } from "@/lib/storage/images";
import { normalizePrice, PRODUCT_LIMITS } from "@/lib/validation/product";

import { providerApplicationAction } from "./actions";

const STEPS = ["나의 소개", "첫 상품", "사업자 확인"];
const LAST = STEPS.length;
/** 고른 직군에 맞춘 상품 이름 예시 */
const TITLE: Record<string, string> = {
  emcee: "결혼식 사회", singer: "축가 1곡", photographer: "본식 스냅 촬영", videographer: "본식 영상 촬영", makeup: "신부 메이크업과 헤어", planner: "결혼 준비 동행", florist: "부케와 부토니에",
};
/** 고른 직군에 맞춘 소개 예시. 보기일 뿐이고 칸에 넣지 않는다 (받은함 8차 M6) */
const BIO: Record<string, string> = {
  emcee: "가족끼리 하는 작은 예식부터 큰 홀까지, 두 분 이야기를 살려 차분하게 진행합니다.",
  singer: "발라드와 뮤지컬 곡으로 축가를 부릅니다. 원하는 곡이 있으면 예식에 맞게 편곡해 드립니다.",
  photographer: "자연스러운 표정을 담습니다. 본식은 신부 대기실부터 연회장까지 함께합니다.",
  videographer: "예식의 소리와 표정을 한 편에 담습니다. 짧은 영상과 전체 영상을 함께 드립니다.",
  makeup: "피부 표현을 가볍게 하는 메이크업을 합니다. 예식장으로 찾아갑니다.",
  planner: "예산과 일정을 먼저 정리하고, 꼭 필요한 것부터 함께 고릅니다.",
  florist: "계절 꽃으로 예식장과 부케를 꾸밉니다. 원하는 색을 알려 주시면 맞춰 드립니다.",
};

/** 활동 지역: 쉼표로 적지 않고 눌러서 고른다. 예전에 적어 둔 다른 지역도 지우지 않고 함께 보여 준다 */
function RegionPicks({ value, error }: { value: string; error?: string }) {
  const [on, setOn] = useState(() => value.split(",").map((x) => x.trim()).filter(Boolean));
  const all = [...BUSINESS_REGIONS, ...on.filter((x) => !(BUSINESS_REGIONS as readonly string[]).includes(x))];
  return (
    <fieldset data-testid="application-regions">
      <legend className="text-sm font-medium">활동 지역 (여러 개 선택)</legend>
      <input type="hidden" name="regions" value={on.join(", ")} />
      <div className="picks mt-2 grid grid-cols-3 gap-x-4 sm:grid-cols-4">
        {all.map((x) => <label key={x} className="opt"><input type="checkbox" checked={on.includes(x)} disabled={!on.includes(x) && on.length >= 10} onChange={() => setOn(on.includes(x) ? on.filter((o) => o !== x) : [...on, x])} /><span>{x}</span></label>)}
      </div>
      {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}
    </fieldset>
  );
}

/**
 * 메이트 입점 지원서: 심사에 꼭 필요한 것만 세 단계로 받는다 (D-081). 첫 상품은 승인과 함께 공개된다 (D-084).
 * 한 줄 소개, 경력, 링크는 입점 뒤 내 소개에서 더하고, 상호·대표자·주소는 메이트가 적고 운영팀은 사업자등록증과 견주기만 한다 (D-083).
 * 모든 칸은 늘 폼 안에 있고 지금 단계만 보인다. 다음으로 넘어갈 때 임시 저장한다.
 */
export function ProviderApplicationForm({ defaults, services, userId }: { defaults: Record<string, string>; services: CategoryGroup[]; userId: string }) {
  const [state, formProps, pending, by] = useDirectFormAction(providerApplicationAction);
  const [step, setStep] = useState(1);
  const [seen, setSeen] = useState(state);
  const [saved, setSaved] = useState(defaults.works ?? "");
  if (state !== seen) { // 저장 결과가 왔다: 고칠 칸이 있으면 그 단계로, "다음"으로 저장했으면 다음 단계로
    setSeen(state);
    if (state.status === "success" || state.values?.saved) setSaved(state.values?.works ?? "");
    const wrong = Object.keys(state.fieldErrors ?? {});
    if (wrong.length > 0) setStep(Math.min(...wrong.map(providerStepOf)));
    else if (state.status === "success" && by === "next") setStep(Math.min(step + 1, LAST));
  }
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(1);
  useEffect(() => { if (moved.current !== step) { moved.current = step; top.current?.scrollIntoView({ block: "start" }); top.current?.focus({ preventScroll: true }); } }, [step]);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { // 고칠 칸이 있으면 첫 칸으로 데려간다 (단계를 옮긴 뒤에)
    if (!state.fieldErrors) return;
    const note = [...(form.current?.querySelectorAll<HTMLElement>('[role="alert"]:not([data-testid="form-error"])') ?? [])].find((x) => x.offsetParent);
    const box = note?.closest("label, fieldset") ?? note?.parentElement;
    box?.scrollIntoView({ block: "center" });
    box?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
  }, [state]);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? defaults;
  const [picked, setPicked] = useState(defaults.category ?? "");
  const [price, setPrice] = useState(defaults.productPrice ?? "");
  const noPhoto = !splitSlugs(saved).some((u) => workFile(u)?.video === false);
  const [uploading, setUploading] = useState(false);
  const docs = services.flatMap((g) => g.children).find((c) => c.slug === picked)?.extra_docs;
  return (
    <form ref={form} {...formProps} onChange={(ev) => { const d = new FormData(ev.currentTarget); setPicked(String(d.get("category"))); setPrice(String(d.get("productPrice"))); }} className="flex flex-col gap-6" noValidate data-testid="provider-application-form">
      <input type="hidden" name="step" value={step} />
      <div ref={top} tabIndex={-1} className="scroll-mt-20 outline-none" data-testid="application-step" data-step={step}>
        <Steps now={step} labels={STEPS} />
        <h2 className="mt-5 text-[20px]!">{STEPS[step - 1]}</h2>
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />

      <div hidden={step !== 1} className="flex flex-col gap-6">
        <SelectField name="category" label="하는 일" defaultValue={v.category ?? ""} error={e.category}
          options={[{ value: "", label: "선택해 주세요" }]} groups={services.map((g) => ({ label: g.name, options: g.children.map((c) => ({ value: c.slug, label: c.name })) }))} />
        {docs && <p className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground" data-testid="application-extra-docs">{docs}</p>}
        <Field name="displayName" label="활동 이름" defaultValue={v.displayName} error={e.displayName} hint="고객에게 보이는 이름입니다." />
        <RegionPicks value={v.regions ?? ""} error={e.regions} />
        <WorksField userId={userId} initial={splitSlugs(defaults.works)} saved={splitSlugs(saved)} error={e.works} onBusy={setUploading} ask={picked === "singer" ? "노래하거나 연주하는 모습이 담긴 영상을 올려 주세요." : picked === "emcee" ? "진행하는 모습이 담긴 영상을 올려 주세요." : undefined} />
        <TextareaField name="bio" label="소개" rows={4} defaultValue={v.bio} error={e.bio} hint={`경력과 잘하는 일을 편하게 적어 주세요. 20자 이상이면 됩니다.${BIO[picked] ? ` 예: ${BIO[picked]}` : ""}`} />
      </div>

      <div hidden={step !== 2} className="flex flex-col gap-6" data-testid="application-product">
        {picked === HALL ? <p className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground" data-testid="application-hall-note">웨딩홀은 대관료와 식대가 따로 있어, 승인된 뒤에 상품을 올립니다. 바로 다음으로 넘어가 주세요.</p>
          : <p className="text-sm leading-relaxed text-muted-foreground">승인되면 이 상품이 바로 공개됩니다. 앞에서 적은 소개, 지역, 작업 사진을 함께 씁니다. 나중에 상품 관리에서 고치고 더할 수 있습니다.</p>}
        {picked !== HALL && noPhoto && <p className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground" data-testid="application-photo-note">아직 작업 사진이 없습니다. 이전 단계에서 사진을 1장 이상 올려야 상품까지 바로 공개됩니다.</p>}
        <div hidden={picked === HALL} className="flex flex-col gap-6">
          <Field name="productTitle" label="상품 이름" defaultValue={v.productTitle} error={e.productTitle} maxLength={PRODUCT_LIMITS.title} placeholder={`예: ${TITLE[picked] ?? "결혼식 사회"}`} />
          <Field name="productPrice" label="시작 가격 (원)" defaultValue={v.productPrice} error={e.productPrice} inputMode="numeric" placeholder="300000"
            hint={/^[\d,\s]*원?$/.test(price) && Number(normalizePrice(price)) > 0 ? `고객에게 ${formatPrice(Number(normalizePrice(price)))}부터로 보입니다.` : "고객이 가장 적게 낼 때의 금액입니다."} />
          <TextareaField name="productPolicy" label="취소·변경 정책" rows={3} defaultValue={v.productPolicy} error={e.productPolicy} maxLength={PRODUCT_LIMITS.cancellationPolicy} hint="예: 행사 7일 전까지 무료 취소, 그 뒤에는 협의합니다. 10자 이상" />
        </div>
      </div>

      <div hidden={step !== 3} className="flex flex-col gap-6">
        <p className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground">사업자등록이 있는 개인사업자와 법인사업자만 입점할 수 있습니다. 사업자등록증에 적힌 그대로 적어 주세요.</p>
        <Field name="businessNumber" label="사업자등록번호" defaultValue={v.businessNumber} error={e.businessNumber} inputMode="numeric" placeholder="000-00-00000" hint="숫자 10자리입니다." autoComplete="off" />
        <Field name="legalName" label="상호" defaultValue={v.legalName} error={e.legalName} maxLength={100} autoComplete="organization" />
        <Field name="representativeName" label="대표자 이름" defaultValue={v.representativeName} error={e.representativeName} maxLength={50} autoComplete="name" />
        <Field name="businessAddress" label="사업장 주소" defaultValue={v.businessAddress} error={e.businessAddress} maxLength={200} placeholder="서울특별시 강남구…" autoComplete="street-address" />
        <BusinessDocumentField userId={userId} initialPath={v.documentPath ?? ""} error={e.documentPath} />
        <label className="opt items-start! py-2 text-[16px]!" data-testid="consent">
          <input type="checkbox" name="consent" defaultChecked={v.consent === "on"} className="mt-0.5" />
          <span>
            제출한 정보와 자료를 심사에 이용하는 데 동의합니다. 승인되면 활동 이름, 소개, 지역, 작업 사진과 영상, 첫 상품이 고객에게 공개됩니다. 사업자등록증은 공개하지 않습니다.
            {e.consent && <span className="mt-1 block text-destructive" role="alert">{e.consent}</span>}
          </span>
        </label>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-end">
        {step < LAST ? <SubmitButton pending={pending} disabled={uploading} by={by} label="저장하고 다음" busyLabel="저장 중…" name="intent" value="next" data-testid="application-next" /> : <SubmitButton pending={pending} by={by} label="입점 지원서 제출하기" name="intent" value="submit" />}
        <SubmitButton pending={pending} disabled={uploading} by={by} label="임시 저장하기" name="intent" value="save" variant="outline" />
        {step > 1 && <button type="button" className="btn" onClick={() => setStep(step - 1)} data-testid="application-back">이전 단계로</button>}
      </div>
      {step === LAST && <p className="text-xs text-muted-foreground">심사가 끝나면 바로 알림으로 알려 드립니다. 그때까지는 고칠 수 없고, 운영팀이 수정을 요청하면 다시 고칠 수 있습니다.</p>}
    </form>
  );
}
