"use client";

import { useState } from "react";

import { SelectField, TextareaField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { ImageUploadField } from "@/components/forms/image-upload-field";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { MEETUP_COVER_BUCKET } from "@/lib/meetups/cover";
import { CLASS_LEVELS, MEETUP_TYPES } from "@/lib/validation/meetup";

import { saveMeetupAction } from "../actions";

export type MeetupFormDefaults = Record<string, string>;

export function MeetupForm({
  meetupId,
  categories,
  defaults,
  userId,
}: {
  /** 사진 저장 폴더 (본인 id) */
  userId: string;
  meetupId?: string;
  categories: { slug: string; name: string }[];
  defaults?: MeetupFormDefaults;
}) {
  const [state, action, pending, version] = useFormAction(saveMeetupAction);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? defaults ?? {};
  const [price, setPrice] = useState(v.price ?? "0");
  const isPaid = Number(price.replace(/[,\s원]/g, "")) > 0;
  const section = "flex flex-col gap-5 rounded-2xl bg-card/70 p-4 sm:p-6";
  return (
    <form key={version} action={action} className="flex flex-col gap-6" noValidate data-testid="meetup-form">
      {meetupId && <input type="hidden" name="meetupId" value={meetupId} />}
      <FormMessage message={state.message} />

      <section className={section} aria-labelledby="step-1">
        <header>
          <h2 id="step-1" className="font-display text-lg font-bold">
            어떤 프로그램인가요?
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">목록과 메인에 보이는 모습이에요.</p>
        </header>
        <Field name="title" label="프로그램 제목" defaultValue={v.title} error={e.title} hint="5~60자. 무엇을 배우는 프로그램인지 한눈에 보이게" />
        <ImageUploadField
          bucket={MEETUP_COVER_BUCKET}
          userId={userId}
          initialPath={v.coverPath || null}
          name="coverPath"
          label="대표 사진 (선택)"
          filePrefix="meetup"
          testIdPrefix="meetup-cover"
          aspect="aspect-[4/3] w-48"
          hint="메인 첫 화면과 목록에 크게 보여요. 직접 찍었거나 사용 허락을 받은 사진만 올려 주세요. 촬영 위치·기기 정보는 지우고 저장해요."
        />
        <SelectField
          name="categorySlug"
          label="카테고리"
          defaultValue={v.categorySlug ?? categories[0]?.slug}
          options={categories.map((c) => ({ value: c.slug, label: c.name }))}
          error={e.categorySlug}
        />
        <Field name="summary" label="한 줄 요약" defaultValue={v.summary} error={e.summary} hint="목록 카드에 보이는 문장 (10~120자)" />
      </section>

      <section className={section} aria-labelledby="step-2">
        <header>
          <h2 id="step-2" className="font-display text-lg font-bold">
            참가자가 알고 싶은 것
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">신청을 결정하는 핵심만 적어 주세요.</p>
        </header>
        <TextareaField
          name="description"
          label="프로그램 이야기"
          rows={6}
          defaultValue={v.description}
          error={e.description}
          hint="왜 만들었는지, 무엇을 경험하는지 내 말로 적어 주세요. 상세 화면에 가장 크게 보여요."
        />
        <TextareaField
          name="learningOutcomes"
          label="참가자가 얻는 것"
          rows={3}
          defaultValue={v.learningOutcomes}
          error={e.learningOutcomes}
          placeholder={"예: 3분 자기소개를 내 말투로 완성해요.\n예: 내가 찍은 사진 한 장을 인화해 가져가요."}
          hint="한 줄에 하나씩."
        />
      </section>

      <section className={section} aria-labelledby="step-story" data-testid="story-section">
        <header>
          <h2 id="step-story" className="font-display text-lg font-bold">
            내 이야기 (선택)
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            비워 두면 상세 화면에서 그 칸은 보이지 않아요. ‘보장’, ‘마감 임박’, ‘가장 쉬운’ 같은 약속·재촉 표현은 쓸 수 없어요.
          </p>
        </header>
        <Field name="tasteLine" label="내 취향 한 줄" defaultValue={v.tasteLine} error={e.tasteLine} hint="예: 오래 쓴 만년필의 글씨체를 좋아해요 (80자 이내)" />
        <TextareaField name="whyOpen" label="이 자리를 여는 이유" rows={3} defaultValue={v.whyOpen} error={e.whyOpen} hint="직함이나 경력 대신, 왜 이 자리를 열고 싶은지 내 말로." />
        <TextareaField name="notFitFor" label="이런 분께는 맞지 않아요" rows={2} defaultValue={v.notFitFor} error={e.notFitFor} hint="경험 조건만 적어요. 예: 오래 서 있어야 해요 / 소리가 커요 / 손에 물감이 묻어요. 사람의 나이·직업으로 가르지 않아요." />
        <TextareaField name="firstTimerNote" label="처음 오는 분께" rows={3} defaultValue={v.firstTimerNote} error={e.firstTimerNote} hint="혼자 오는 분이 있는지, 첫 10분에 무엇을 하는지, 준비물. 사실만 적어 주세요." />
      </section>

      <section className={section} aria-labelledby="step-3">
        <header>
          <h2 id="step-3" className="font-display text-lg font-bold">
            참가비
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">버튼을 누르거나 직접 입력해도 돼요.</p>
        </header>
        <div className="flex flex-wrap gap-2" role="group" aria-label="참가비 빠른 선택">
          {[
            ["무료", "0"],
            ["1만 원", "10000"],
            ["2만 원", "20000"],
            ["3만 원", "30000"],
            ["5만 원", "50000"],
          ].map(([label, value]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPrice(value)}
              aria-pressed={price.replace(/[,\s원]/g, "") === value}
              className="h-10 border border-border bg-white px-4 text-sm aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
        <Field
          name="price"
          label="참가비 (원)"
          inputMode="numeric"
          value={price}
          onChange={(ev) => setPrice(ev.target.value)}
          error={e.price}
          hint="0이면 무료. 공개 후 올리면 다시 검수를 받아요"
        />
        {isPaid && (
          <TextareaField
            name="priceRationale"
            label="가격 근거 (유료 프로그램은 필수)"
            rows={2}
            defaultValue={v.priceRationale}
            error={e.priceRationale}
            placeholder="예: 3시간 실습, 재료비 1만 원 포함, 6명 정원, 완성작 1점"
            hint="운영팀이 검수할 때만 봐요. 참가자에게는 보이지 않아요. 검수 요청 전에 10자 이상 적어 주세요."
          />
        )}
      </section>

      <details className="rounded-2xl bg-card/70 p-4 sm:p-6" data-testid="meetup-more">
        <summary className="cursor-pointer text-[15px] font-semibold">더 자세히 적기 (선택)</summary>
        <p className="mt-2 text-[13px] text-muted-foreground">안 적어도 괜찮아요. 적으면 참가자가 더 안심하고 신청해요.</p>
        <div className="mt-5 flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-3">
            <SelectField name="meetupType" label="수업 방식" defaultValue={v.meetupType ?? "class"} options={MEETUP_TYPES.map((t) => ({ value: t.value, label: t.label }))} error={e.meetupType} />
            <SelectField name="level" label="난이도" defaultValue={v.level ?? "beginner"} options={CLASS_LEVELS.map((l) => ({ value: l.value, label: l.label }))} error={e.level} />
            <SelectField name="maxQuantity" label="1회 신청 가능 인원" defaultValue={v.maxQuantity ?? "1"} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `최대 ${n}명` }))} error={e.maxQuantity} />
          </div>
          <TextareaField name="targetAudience" label="이런 분께 추천해요" rows={2} placeholder="예: 발표가 부담스러운 직장인, 처음 배우는 분" defaultValue={v.targetAudience} error={e.targetAudience} />
          <TextareaField
            name="agenda"
            label="진행 순서 (한 줄에 하나)"
            rows={4}
            defaultValue={v.agenda}
            error={e.agenda}
            placeholder={"14:00 인사와 자기소개\n14:20 주제 대화"}
            hint="‘시간 내용’ 형식으로 적으면 시간표로 보여요."
          />
          <Field name="materialsNote" label="재료·도구 제공 안내 (선택)" defaultValue={v.materialsNote} error={e.materialsNote} hint="예: 재료비 포함, 완성품 지참 / 노트북 필요" />
          <TextareaField name="whatToBring" label="준비물" rows={2} defaultValue={v.whatToBring} error={e.whatToBring} />
          <TextareaField name="requirements" label="참여 조건" rows={2} defaultValue={v.requirements} error={e.requirements} />
          <TextareaField
            name="refundPolicyText"
            label="취소·환불 추가 안내 (선택)"
            rows={2}
            defaultValue={v.refundPolicyText}
            error={e.refundPolicyText}
            hint="환불 비율은 플랫폼 공통 기준(3일 전 100% · 2~1일 전 50% · 당일 환불 없음)으로 정해져요. 참가자가 알아야 할 내용만 적어 주세요."
          />
        </div>
      </details>

      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? "저장 중…" : meetupId ? "변경 내용 저장" : "저장하고 일정 추가하기"}
      </Button>
    </form>
  );
}
