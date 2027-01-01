"use client";

import { useRef } from "react";
import { ChevronDown } from "lucide-react";

/** 누르면 아래에서 올라오는 고르기 판. trigger 를 주면 사진 칸 모양으로 연다. 안의 링크를 누르거나 바깥·닫기를 누르면 닫힌다 */
export function Sheet({ label, title, testId, trigger, triggerClass = "tile", on, children }: { label: string; trigger?: React.ReactNode; triggerClass?: string; title: string; testId: string; /** 고른 조건이 있으면 색을 채운다 */ on?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const lock = (on: boolean) => { document.body.style.overflow = on ? "hidden" : ""; };
  const close = () => ref.current?.close();
  return (
    <>
      <button type="button" className={trigger ? triggerClass : "sel"} data-on={on || undefined} aria-haspopup="dialog" data-testid={testId} onClick={() => { ref.current?.showModal(); lock(true); }}>
        {trigger ?? <>{label}<ChevronDown aria-hidden className="size-5 shrink-0" strokeWidth={1.6} /></>}
      </button>
      <dialog ref={ref} aria-label={title} className="sheet" data-testid={`${testId}-sheet`} onClose={() => lock(false)}
        onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).closest("a")) close(); }}>
        <div className="flex max-h-[85dvh] flex-col px-5 pb-[calc(20px+env(safe-area-inset-bottom))]">
          <div className="flex h-16 shrink-0 items-center justify-between"><h2>{title}</h2><button type="button" className="btn" onClick={close}>닫기</button></div>
          <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
        </div>
      </dialog>
    </>
  );
}
