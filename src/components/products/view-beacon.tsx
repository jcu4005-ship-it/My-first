"use client";

import { useEffect } from "react";

/** 상품 화면을 2초 이상 실제로 보고 있으면 조회 1회를 알린다. 화면에는 아무것도 그리지 않는다 */
export function ViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    if (navigator.webdriver) return; // 자동 점검 도구
    let left = 2000, from = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") { if (from) left -= Date.now() - from; from = 0; return; }
      from = Date.now();
      timer = setTimeout(() => { document.removeEventListener("visibilitychange", run); void fetch("/api/view", { method: "POST", body: slug, keepalive: true }).catch(() => {}); }, Math.max(0, left));
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", run); };
  }, [slug]);
  return null;
}
