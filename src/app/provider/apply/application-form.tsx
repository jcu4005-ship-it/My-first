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
import { splitSlugs, type CategoryGroup } from "@/lib/categories/tree";

import { providerApplicationAction } from "./actions";

const STEPS = ["나의 소개", "사업자 확인"];
const SECOND = ["businessNumber", "documentPath", "consent"]; // 두 번째 단계에 있는 칸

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
 * 메이트 입점 지원서: 심사에 꼭 필요한 것만 두 단계로 받는다 (D-081).
 * 한 줄 소개, 경력, 링크는 입점 뒤 내 소개에서 더하고, 상호·대표자·주소는 운영팀이 사업자등록증을 보고 적는다.
 * 모든 칸은 늘 폼 안에 있고 지금 단계만 보인다. 다음으로 넘어갈 때 임시 저장한다.
 */
export function ProviderApplicationForm({ defaults, services, userId }: { defaults: Record<string, string>; services: CategoryGroup[]; userId: string }) {
  const [state, formProps, pending, by] = useDirectFormAction(providerApplicationAction);
  const [step, setStep] = useState(1);
  const [seen, setSeen] = useState(state);
  const [saved, setSaved] = useState(defaults.works ?? "");
  if (state !== seen) { // 저장 결과가 왔다: 고칠 칸이 있으면 그 단계로, "다음"으로 저장했으면 다음 단계로
    setSeen(state);
    if (state.status === "success") setSaved(state.values?.works ?? "");
    const wrong = Object.keys(state.fieldErrors ?? {});
    if (wrong.length > 0) setStep(wrong.every((k) => SECOND.includes(k)) ? 2 : 1);
    else if (state.status === "success" && by === "next") setStep(2);
  }
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(1);
  useEffect(() => { if (moved.current !== step) { moved.current = step; top.current?.scrollIntoView({ block: "start" }); top.current?.focus({ preventScroll: true }); } }, [step]);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? defaults;
  const [picked, setPicked] = useState(defaults.category ?? "");
  const [uploading, setUploading] = useState(false);
  const docs = services.flatMap((g) => g.children).find((c) => c.slug === picked)?.extra_docs;
  return (
    <form {...formProps} onChange={(ev) => setPicked(String(new FormData(ev.currentTarget).get("category")))} className="flex flex-col gap-6" noValidate data-testid="provider-application-form">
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
        <WorksField userId={userId} initial={splitSlugs(defaults.works)} saved={splitSlugs(saved)} error={e.works} onBusy={setUploading} />
        <TextareaField name="bio" label="소개" rows={4} defaultValue={v.bio} error={e.bio} hint="경력과 잘하는 일을 편하게 적어 주세요. 20자 이상이면 됩니다." />
      </div>

      <div hidden={step !== 2} className="flex flex-col gap-6">
        <p className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground">사업자등록이 있는 개인사업자와 법인사업자만 입점할 수 있습니다. 상호와 주소는 운영팀이 사업자등록증을 보고 적으니 따로 쓰지 않아도 됩니다.</p>
        <Field name="businessNumber" label="사업자등록번호" defaultValue={v.businessNumber} error={e.businessNumber} inputMode="numeric" placeholder="000-00-00000" hint="숫자 10자리입니다." autoComplete="off" />
        <BusinessDocumentField userId={userId} initialPath={v.documentPath ?? ""} error={e.documentPath} />
        <label className="opt items-start! py-2 text-[16px]!" data-testid="consent">
          <input type="checkbox" name="consent" defaultChecked={v.consent === "on"} className="mt-0.5" />
          <span>
            제출한 정보와 자료를 심사에 이용하는 데 동의합니다. 승인되면 활동 이름, 소개, 지역, 작업 사진과 영상이 고객에게 공개됩니다. 사업자등록증은 공개하지 않습니다.
            {e.consent && <span className="mt-1 block text-destructive" role="alert">{e.consent}</span>}
          </span>
        </label>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-end">
        {step === 1 ? <SubmitButton pending={pending} disabled={uploading} by={by} label="저장하고 다음" busyLabel="저장 중…" name="intent" value="next" data-testid="application-next" /> : <SubmitButton pending={pending} by={by} label="입점 지원서 제출하기" name="intent" value="submit" />}
        <SubmitButton pending={pending} disabled={uploading} by={by} label="임시 저장하기" name="intent" value="save" variant="outline" />
        {step === 2 && <button type="button" className="btn" onClick={() => setStep(1)} data-testid="application-back">이전 단계로</button>}
      </div>
      {step === 2 && <p className="text-xs text-muted-foreground">제출하면 심사가 끝날 때까지 고칠 수 없습니다. 운영팀이 수정을 요청하면 다시 고칠 수 있습니다.</p>}
    </form>
  );
}
