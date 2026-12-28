"use client";

import { BusinessFields } from "@/components/forms/business-fields";
import { SelectField, TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { providerApplicationAction } from "./actions";

/** 전문가 입점 지원서: 임시 저장 / 제출 (같은 폼, 버튼으로 구분) */
export function ProviderApplicationForm({
  defaults,
  categories,
  userId,
}: {
  defaults: Record<string, string>;
  categories: { slug: string; name: string }[];
  userId: string;
}) {
  const [state, action, pending, version] = useFormAction(providerApplicationAction);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? defaults;
  return (
    <form key={version} action={action} className="flex flex-col gap-6" noValidate data-testid="provider-application-form">
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />

      <fieldset className="flex flex-col gap-5">
        <legend className="eyebrow mb-2 text-muted-foreground">01 · 기본 정보</legend>
        <SelectField name="category" label="지원 분야" defaultValue={v.category ?? ""} error={e.category}
          options={[{ value: "", label: "선택해 주세요" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]} />
        <Field name="displayName" label="활동 이름" defaultValue={v.displayName} error={e.displayName} hint="고객에게 보이는 이름이에요." />
        <Field name="headline" label="한 줄 소개" defaultValue={v.headline} error={e.headline} hint="예: 따뜻하고 단정한 진행 (60자 이내)" />
        <Field name="regions" label="활동 지역 (쉼표로 구분)" defaultValue={v.regions} error={e.regions} placeholder="서울, 경기, 인천" />
        <Field name="styleTags" label="스타일 키워드 (쉼표로 구분, 선택)" defaultValue={v.styleTags} error={e.styleTags} placeholder="따뜻한, 유쾌한, 단정한" />
      </fieldset>

      <fieldset className="flex flex-col gap-5">
        <legend className="eyebrow mb-2 text-muted-foreground">02 · 소개와 경력</legend>
        <TextareaField name="bio" label="자기소개" rows={4} defaultValue={v.bio} error={e.bio} hint="고객이 처음 읽는 글이에요. 20자 이상." />
        <TextareaField name="career" label="경력" rows={4} defaultValue={v.career} error={e.career} hint="진행·촬영·공연 횟수, 주요 이력 등 20자 이상." />
      </fieldset>

      <fieldset className="flex flex-col gap-5">
        <legend className="eyebrow mb-2 text-muted-foreground">03 · 작품 링크</legend>
        <p className="text-xs text-muted-foreground">실제 작품을 확인할 수 있어야 심사할 수 있어요. 셋 중 하나는 꼭 적어 주세요.</p>
        <Field name="portfolioUrl" label="포트폴리오 링크" defaultValue={v.portfolioUrl} error={e.portfolioUrl} placeholder="https://" />
        <Field name="videoUrl" label="영상 링크 (유튜브 등)" defaultValue={v.videoUrl} error={e.videoUrl} placeholder="https://" />
        <Field name="instagram" label="인스타그램" defaultValue={v.instagram} error={e.instagram} placeholder="@아이디" />
      </fieldset>

      <fieldset className="flex flex-col gap-5">
        <legend className="eyebrow mb-2 text-muted-foreground">04 · 제공하려는 서비스</legend>
        <TextareaField name="serviceIntro" label="어떤 서비스를 제공하나요?" rows={4} defaultValue={v.serviceIntro} error={e.serviceIntro}
          hint="기본 구성, 추가 옵션, 대략적인 가격대 등. 상품과 가격은 입점 뒤에 따로 등록해요." />
      </fieldset>

      <BusinessFields values={v} errors={e} userId={userId} legend="05 · 사업자 정보 (필수)" />

      <label className="flex items-start gap-3 text-sm" data-testid="consent">
        <input type="checkbox" name="consent" defaultChecked={v.consent === "on"} className="mt-0.5 size-4" />
        <span>
          심사를 위해 제출한 정보와 자료를 이용하는 데 동의합니다. 승인되면 입력한 활동 이름·소개·경력·지역이 공개 프로필에 표시돼요. 회원 탈퇴 시 삭제됩니다.
          {e.consent && <span className="mt-1 block text-destructive">{e.consent}</span>}
        </span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" name="intent" value="save" variant="outline" size="lg" disabled={pending}>
          {pending ? "처리 중…" : "임시 저장"}
        </Button>
        <Button type="submit" name="intent" value="submit" size="lg" disabled={pending}>
          {pending ? "처리 중…" : "입점 지원서 제출하기"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">제출하면 심사가 끝날 때까지 고칠 수 없어요. 운영팀이 수정을 요청하면 다시 고칠 수 있어요.</p>
    </form>
  );
}
