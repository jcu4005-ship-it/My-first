import { FormMessage } from "@/components/forms/field";
import type { FormState } from "@/lib/forms";

const SHOW = 5; // 고른 날짜를 글로 다 적는 최대 개수

/** 달력에서 날짜를 고르면 화면 아래에 붙는 줄: 고른 날짜와 버튼, 저장 결과 (전체 일정·상품별 날짜 공용) */
export function ScheduleBar({ month, picked, state, children }: { month: string; picked: string[]; state: FormState; children: React.ReactNode }) {
  const names = picked.slice(0, SHOW).map((d) => Number(d.slice(8))).join(", ");
  return (
    <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-background lg:bottom-0" data-testid="schedule-bar">
      <div className="mx-auto w-full max-w-[640px] px-5 py-3">
        {picked.length > 0 && <p className="m-body m-strong" aria-live="polite">{Number(month.slice(5))}월 {names}일{picked.length > SHOW ? ` 외 ${picked.length - SHOW}일` : ""} 선택</p>}
        {(picked.length === 0 || state.status === "error") && <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />}
        {picked.length > 0 && children}
      </div>
    </div>
  );
}
