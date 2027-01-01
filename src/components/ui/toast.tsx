"use client";

import { useEffect, useState } from "react";

const EVENT = "app:done";
/** 처리가 끝나면서 버튼이 화면에서 사라질 때, 결과를 화면 위쪽에 잠깐 알려 준다 */
export const toast = (text: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: text }));

export function Toaster() {
  const [text, setText] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => { setText((e as CustomEvent<string>).detail); clearTimeout(timer); timer = setTimeout(() => setText(""), 4000); };
    window.addEventListener(EVENT, show);
    return () => { window.removeEventListener(EVENT, show); clearTimeout(timer); };
  }, []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-5">
      {text && <p className="bg-[#e5f0ea] px-4 py-3 text-[16px] text-[#1e5a40]" data-testid="toast">{text}</p>}
    </div>
  );
}
