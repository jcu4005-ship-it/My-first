"use client";

import { useActionState } from "react";

import { SelectField } from "@/components/forms/controls";
import { Field, FormMessage } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { initialFormState } from "@/lib/forms";

import { addSessionAction, setOpensAtAction, updateCapacityAction, updateSessionAction } from "../../actions";

/** 30분 간격 시간 선택지 (직접 입력하지 않아도 되게) */
const TIME_OPTIONS = Array.from({ length: 36 }, (_, i) => {
  const mins = 6 * 60 + i * 30;
  const t = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  return { value: t, label: t };
});
const CAPACITY_CHOICES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 50, 100];
function capacityOptions(current?: string) {
  const n = Number(current);
  const list = Number.isInteger(n) && n > 0 && !CAPACITY_CHOICES.includes(n) ? [...CAPACITY_CHOICES, n].sort((a, b) => a - b) : CAPACITY_CHOICES;
  return list.map((c) => ({ value: String(c), label: `${c}명` }));
}

export function AddSessionForm({ meetupId }: { meetupId: string }) {
  const [state, action, pending] = useActionState(addSessionAction, initialFormState);
  const e = state.fieldErrors ?? {};
  const v = state.status === "success" ? {} : (state.values ?? {});
  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border p-5" noValidate data-testid="add-session-form" key={state.status === "success" ? state.message : "form"}>
      <input type="hidden" name="meetupId" value={meetupId} />
      <p className="font-semibold">일정 추가</p>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="date" label="날짜" type="date" defaultValue={v.date} error={e.date} />
        <SelectField name="startTime" label="시작" defaultValue={v.startTime ?? "14:00"} options={TIME_OPTIONS} error={e.startTime} />
        <SelectField name="endTime" label="종료" defaultValue={v.endTime ?? "16:00"} options={TIME_OPTIONS} error={e.endTime} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="area" label="동네 (공개)" placeholder="성수동" defaultValue={v.area} error={e.area} />
        <Field name="venueName" label="장소 이름 (공개)" placeholder="카페 레이어드 2층" defaultValue={v.venueName} error={e.venueName} />
      </div>
      <Field name="addressDetail" label="상세 주소 (확정 참가자에게만 공개)" defaultValue={v.addressDetail} error={e.addressDetail} />
      <SelectField name="capacity" label="정원 (명)" defaultValue={v.capacity ?? "8"} options={capacityOptions(v.capacity)} error={e.capacity} className="sm:max-w-[12rem]" />
      <details className="rounded-xl border border-dashed p-4" data-testid="session-more" open={Boolean(e.opensDate || e.opensTime || e.count) || undefined}>
        <summary className="cursor-pointer text-sm font-semibold">반복·열림 시각 설정 (선택)</summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <SelectField
          name="repeat"
          label="반복"
          defaultValue={v.repeat ?? "none"}
          options={[
            { value: "none", label: "한 번만" },
            { value: "weekly", label: "매주 같은 요일·시간" },
            { value: "biweekly", label: "2주마다" },
          ]}
        />
        <SelectField
          name="count"
          label="모두 몇 번"
          defaultValue={v.count ?? "1"}
          error={e.count}
          options={Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}번` }))}
        />
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">반복을 고르면 첫 날짜부터 같은 시간·장소·정원으로 한 번에 추가돼요. 이미 같은 시각에 있는 일정은 건너뛰어요.</p>
      <fieldset className="mt-4" data-testid="opens-at-fields">
        <legend className="px-1 text-sm font-semibold">열림 시각 (선택)</legend>
        <p className="mb-3 text-xs text-muted-foreground">
          정하면 그 시각 전에는 신청할 수 없고, 알림을 켜 둔 참가자와 팔로워에게 열리는 순간 알림이 가요. 비워 두면 지금처럼 바로 신청할 수 있어요. 반복 일정은 각 회차의 시작 시각과 같은 간격으로 정해져요.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="opensDate" label="오픈 일자" type="date" defaultValue={v.opensDate} error={e.opensDate} />
          <Field name="opensTime" label="오픈 시각" type="time" defaultValue={v.opensTime} error={e.opensTime} />
        </div>
      </fieldset>
      </details>
      <Button type="submit" disabled={pending} className="self-start">{pending ? "추가 중…" : "일정 추가"}</Button>
    </form>
  );
}

export function CapacityForm({ meetupId, sessionId, capacity }: { meetupId: string; sessionId: string; capacity: number }) {
  const [state, action, pending] = useActionState(updateCapacityAction, initialFormState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="meetupId" value={meetupId} />
      <input type="hidden" name="sessionId" value={sessionId} />
      <Input name="capacity" defaultValue={capacity} inputMode="numeric" aria-label="정원" className="h-9 w-20" />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>정원 변경</Button>
      {state.message && (
        <span className={state.status === "success" ? "text-xs text-muted-foreground" : "text-xs text-destructive"} role="status">
          {state.message}
        </span>
      )}
    </form>
  );
}

/** 일정별 열림 시각 정하기·지우기 */
export function OpensAtForm({ meetupId, sessionId, current }: { meetupId: string; sessionId: string; current?: { date: string; time: string } }) {
  const [state, action, pending] = useActionState(setOpensAtAction, initialFormState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" data-testid="opens-at-form">
      <input type="hidden" name="meetupId" value={meetupId} />
      <input type="hidden" name="sessionId" value={sessionId} />
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        오픈 일자
        <Input name="opensDate" type="date" defaultValue={current?.date} aria-label="오픈 일자" className="h-9 w-40" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        오픈 시각
        <Input name="opensTime" type="time" defaultValue={current?.time} aria-label="오픈 시각" className="h-9 w-32" />
      </label>
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>열림 시각 저장</Button>
      {state.message && (
        <span className={state.status === "success" ? "text-xs text-muted-foreground" : "text-xs text-destructive"} role="status">
          {state.message}
        </span>
      )}
    </form>
  );
}

type EditableSession = { id: string; date: string; startTime: string; endTime: string; area: string; venueName: string; addressDetail: string };

/** 일정 수정 (날짜·시간·장소·주소). 신청자가 없는 일정에서만 보여 준다 */
export function EditSessionForm({ meetupId, session }: { meetupId: string; session: EditableSession }) {
  const [state, action, pending] = useActionState(updateSessionAction, initialFormState);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <details className="w-full rounded-xl border border-dashed p-4" data-testid="edit-session" open={state.status === "error" || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">일정 수정 (날짜·시간·장소·주소)</summary>
      <form action={action} className="mt-4 flex flex-col gap-4" noValidate>
        <input type="hidden" name="meetupId" value={meetupId} />
        <input type="hidden" name="sessionId" value={session.id} />
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field idPrefix={`edit-${session.id}`} name="date" label="날짜" type="date" defaultValue={v.date ?? session.date} error={e.date} />
          <SelectField idPrefix={`edit-${session.id}`} name="startTime" label="시작" defaultValue={v.startTime ?? session.startTime} options={TIME_OPTIONS} error={e.startTime} />
          <SelectField idPrefix={`edit-${session.id}`} name="endTime" label="종료" defaultValue={v.endTime ?? session.endTime} options={TIME_OPTIONS} error={e.endTime} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field idPrefix={`edit-${session.id}`} name="area" label="동네 (공개)" defaultValue={v.area ?? session.area} error={e.area} />
          <Field idPrefix={`edit-${session.id}`} name="venueName" label="장소 이름 (공개)" defaultValue={v.venueName ?? session.venueName} error={e.venueName} />
        </div>
        <Field idPrefix={`edit-${session.id}`} name="addressDetail" label="상세 주소 (확정 참가자에게만 공개)" defaultValue={v.addressDetail ?? session.addressDetail} error={e.addressDetail} />
        <Button type="submit" size="sm" disabled={pending} className="self-start">수정 저장</Button>
      </form>
    </details>
  );
}
