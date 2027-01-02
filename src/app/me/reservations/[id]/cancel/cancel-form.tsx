"use client";

import Link from "next/link";
import { useState } from "react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { cancelConfirmedAction } from "../../actions";

/** 첫 번째 버튼은 확인 칸을 열기만 한다. 되돌릴 수 없는 일이라 한 번 더 묻는다 */
export function CancelForm({ id }: { id: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(cancelConfirmedAction);
  const [sure, setSure] = useState(false);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="cancel-form" className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-2 text-sm font-semibold">취소 사유 (선택, 메이트에게 보입니다)
        <textarea name="reason" rows={3} maxLength={500} className="w-full py-3 text-[16px] font-normal" />
      </label>
      {!sure ? <button type="button" className="btn btn-red w-full" onClick={() => setSure(true)} data-testid="cancel-next">예약 취소하기</button> : (
        <div className="rounded-2xl bg-notice p-4 text-notice-foreground" role="group" aria-label="취소 확인" data-testid="cancel-sure">
          <p className="text-[18px] font-semibold! break-keep">정말 취소할까요?</p>
          <p className="mt-1 text-[16px] break-keep">누르면 바로 취소되고 되돌릴 수 없습니다. 날짜가 다시 열려 다른 고객이 예약할 수 있습니다.</p>
          <input type="hidden" name="agree" value="1" />
          <SubmitButton pending={pending} label="네, 취소합니다" busyLabel="취소하는 중…" variant="danger" className="mt-4 w-full" data-testid="cancel-confirm" />
        </div>
      )}
      <FormMessage message={state.message} tone="error" />
      <Link href="/me/reservations" className="btn w-full">예약 그대로 두기</Link>
    </form>
  );
}
