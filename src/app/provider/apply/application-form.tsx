"use client";

import { useEffect, useRef, useState } from "react";

import { BusinessFields } from "@/components/forms/business-fields";
import { EventChecks, ServiceChecks } from "@/components/forms/category-checks";
import { SelectField, TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { Steps } from "@/components/layout/steps";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { splitSlugs, type CategoryGroup } from "@/lib/categories/tree";

import { providerApplicationAction } from "./actions";

const STEPS = ["기본 정보", "소개와 작품", "사업자 정보"];
/** 어느 단계에 있는 칸인지. 여기에 없는 칸은 사업자 정보(3단계) */
const STEP_OF: Record<string, number> = { category: 1, services: 1, events: 1, displayName: 1, headline: 1, regions: 1, styleTags: 1, bio: 2, career: 2, portfolioUrl: 2, videoUrl: 2, instagram: 2, serviceIntro: 2 };
const firstStep = (errors: Record<string, string>) => Math.min(...Object.keys(errors).map((k) => STEP_OF[k] ?? 3));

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
 * 메이트 입점 지원서: 세 단계로 나누고, 다음으로 넘어갈 때마다 임시 저장한다 (J11).
 * 모든 칸은 늘 폼 안에 있고 지금 단계만 보인다. 저장하는 값과 심사 규칙은 그대로다.
 */
export function ProviderApplicationForm({
  defaults,
  services,
  events,
  userId,
}: {
  defaults: Record<string, string>;
  services: CategoryGroup[];
  events: CategoryGroup[];
  userId: string;
}) {
  const [state, formProps, pending, by] = useDirectFormAction(providerApplicationAction);
  const [step, setStep] = useState(1);
  const [seen, setSeen] = useState(state);
  if (state !== seen) { // 저장 결과가 왔다: 고칠 칸이 있으면 그 단계로, "다음"으로 저장했으면 다음 단계로
    setSeen(state);
    const at = firstStep(state.fieldErrors ?? {});
    if (Number.isFinite(at)) setStep(at);
    else if (state.status === "success" && by === "next") setStep(Math.min(3, step + 1));
  }
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(1);
  useEffect(() => { if (moved.current !== step) { moved.current = step; top.current?.scrollIntoView({ block: "start" }); top.current?.focus({ preventScroll: true }); } }, [step]);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? defaults;
  const leaves = services.flatMap((g) => g.children);
  const [picked, setPicked] = useState([defaults.category ?? "", ...splitSlugs(defaults.services)]);
  const [extra, setExtra] = useState(false);
  const docs = [...new Set(leaves.filter((c) => picked.includes(c.slug) && c.extra_docs).map((c) => c.extra_docs))];
  return (
    <form {...formProps} onChange={(ev) => { const fd = new FormData(ev.currentTarget); setPicked([fd.get("category"), ...fd.getAll("services")].map(String)); }} className="flex flex-col gap-6" noValidate data-testid="provider-application-form">
      <div ref={top} tabIndex={-1} className="scroll-mt-20 outline-none" data-testid="application-step" data-step={step}>
        <Steps now={step} labels={STEPS} />
        <h2 className="mt-5 text-[20px]!">{STEPS[step - 1]}</h2>
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />

      <div hidden={step !== 1} className="flex flex-col gap-5">
        <SelectField name="category" label="지원 분야 (대표 직군)" defaultValue={v.category ?? ""} error={e.category}
          options={[{ value: "", label: "선택해 주세요" }]} groups={services.map((g) => ({ label: g.name, options: g.children.map((c) => ({ value: c.slug, label: c.name })) }))} />
        <details data-testid="application-services" open={extra} onToggle={(ev) => setExtra(ev.currentTarget.open)}>
          <summary className="btn">함께 제공하는 직군 고르기 (선택)</summary>
          <p className="mt-1.5 mb-3 text-xs text-muted-foreground">대표 직군 말고도 직접 제공하는 일이 있으면 골라 주세요. 모두 합쳐 10개까지입니다.</p>
          <ServiceChecks services={services.flatMap((g) => g.children)} selected={splitSlugs(v.services)} />
          {e.services && <p className="mt-2 text-xs text-destructive" role="alert">{e.services}</p>}
        </details>
        {docs.length > 0 && <ul className="rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground" data-testid="application-extra-docs">{docs.map((d) => <li key={d}>{d}</li>)}</ul>}
        <EventChecks groups={events} selected={splitSlugs(v.events)} legend="활동할 행사 (여러 개 선택)" hint="준비 중인 행사도 미리 고를 수 있습니다. 문을 열면 고객에게 보입니다." error={e.events} testId="application-events" />
        <Field name="displayName" label="활동 이름" defaultValue={v.displayName} error={e.displayName} hint="고객에게 보이는 이름입니다." />
        <Field name="headline" label="한 줄 소개" defaultValue={v.headline} error={e.headline} hint="예: 따뜻하고 단정한 진행 (60자 이내)" />
        <RegionPicks value={v.regions ?? ""} error={e.regions} />
        <Field name="styleTags" label="스타일 키워드 (쉼표로 구분, 선택)" defaultValue={v.styleTags} error={e.styleTags} placeholder="따뜻한, 유쾌한, 단정한" />
      </div>

      <div hidden={step !== 2} className="flex flex-col gap-5">
        <TextareaField name="bio" label="자기소개" rows={4} defaultValue={v.bio} error={e.bio} hint="고객이 처음 읽는 글입니다. 20자 이상." />
        <TextareaField name="career" label="경력" rows={4} defaultValue={v.career} error={e.career} hint="진행·촬영·공연 횟수, 주요 이력 등 20자 이상." />
        <h3 className="mt-3">작품 링크</h3>
        <p className="text-xs text-muted-foreground">실제 작품을 확인할 수 있어야 심사할 수 있습니다. 셋 중 하나는 꼭 적어 주세요.</p>
        <Field name="portfolioUrl" label="포트폴리오 링크" defaultValue={v.portfolioUrl} error={e.portfolioUrl} placeholder="https://" />
        <Field name="videoUrl" label="영상 링크 (유튜브 등)" defaultValue={v.videoUrl} error={e.videoUrl} placeholder="https://" />
        <Field name="instagram" label="인스타그램" defaultValue={v.instagram} error={e.instagram} placeholder="@아이디" />
        <h3 className="mt-3">제공하려는 서비스</h3>
        <TextareaField name="serviceIntro" label="어떤 서비스를 제공하나요?" rows={4} defaultValue={v.serviceIntro} error={e.serviceIntro}
          hint="기본 구성, 추가 옵션, 대략적인 가격대 등. 상품과 가격은 입점 뒤에 따로 등록합니다." />
      </div>

      <div hidden={step !== 3} className="flex flex-col gap-6">
      <BusinessFields values={v} errors={e} userId={userId} legend="" />

      <label className="opt items-start! py-2 text-[16px]!" data-testid="consent">
        <input type="checkbox" name="consent" defaultChecked={v.consent === "on"} className="mt-0.5" />
        <span>
          심사를 위해 제출한 정보와 자료를 이용하는 데 동의합니다. 승인되면 입력한 활동 이름·소개·경력·지역이 공개 프로필에 표시됩니다. 회원 탈퇴 시 삭제됩니다.
          {e.consent && <span className="mt-1 block text-destructive">{e.consent}</span>}
        </span>
      </label>

      </div>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-end">
        {step < 3 ? <SubmitButton pending={pending} by={by} label="저장하고 다음" busyLabel="저장 중…" name="intent" value="next" data-testid="application-next" /> : <SubmitButton pending={pending} by={by} label="입점 지원서 제출하기" name="intent" value="submit" />}
        <SubmitButton pending={pending} by={by} label="임시 저장하기" name="intent" value="save" variant="outline" />
        {step > 1 && <button type="button" className="btn" onClick={() => setStep(step - 1)} data-testid="application-back">이전 단계로</button>}
      </div>
      {step === 3 && <p className="text-xs text-muted-foreground">제출하면 심사가 끝날 때까지 고칠 수 없습니다. 운영팀이 수정을 요청하면 다시 고칠 수 있습니다.</p>}
    </form>
  );
}
