"use client";

import { useEffect, useRef } from "react";

import { Go } from "@/components/ui/go";

/**
 * 여러 건을 한 건만 펼쳐 두는 묶음 (D-054). 접히면 "날짜 · 이름 ›" 한 줄, 누르면 그 건이 펼쳐지고 나머지는 접힌다.
 * 주소 끝의 #id 로 들어오면 그 건을 펼쳐서 보여 준다.
 */
export function Fold({ id, only = false, open, line, head, children }: { id?: string; /** 한 건뿐이면 접지 않는다 */ only?: boolean; open: boolean; line: React.ReactNode; head: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const show = () => {
      const el = ref.current;
      if (!id || !el || window.location.hash !== `#${id}`) return;
      for (let d: HTMLDetailsElement | null = el; d; d = d.parentElement?.closest("details") ?? null) d.open = true; // 접힌 묶음 안에 있으면 바깥도 연다
      requestAnimationFrame(() => el.scrollIntoView());
    };
    show();
    window.addEventListener("hashchange", show);
    return () => window.removeEventListener("hashchange", show);
  }, [id]);
  if (only) return <div id={id} className="scroll-mt-20"><div className="pt-5">{head}</div>{children}</div>;
  return (
    <details ref={ref} id={id} name="booking" open={open || undefined} className="fold scroll-mt-20">
      <summary className="row">
        <span className="if-closed flex min-w-0 flex-1 items-center justify-between gap-3 py-3">{line}</span>
        <span className="if-open block min-w-0 flex-1 pt-5">{head}</span>
        <Go />
      </summary>
      {children}
    </details>
  );
}
