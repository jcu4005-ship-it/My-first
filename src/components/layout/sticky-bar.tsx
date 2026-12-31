"use client";

import { useEffect, useState } from "react";

/** 휴대폰 화면 아래에 붙는 버튼 줄. 데려다줄 자리(target)가 이미 보이면 숨어서, 검은 버튼이 한 화면에 하나만 남는다 */
export function StickyBar({ target, children, testId }: { target: string; children: React.ReactNode; testId?: string }) {
  const [there, setThere] = useState(false);
  useEffect(() => {
    const el = document.getElementById(target);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setThere(e.isIntersecting), { rootMargin: "0px 0px -90px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [target]);
  return (
    <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden ${there ? "hidden" : ""}`} data-testid={testId}>
      <div className="flex h-[76px] items-center justify-between gap-2 px-5">{children}</div>
    </div>
  );
}
