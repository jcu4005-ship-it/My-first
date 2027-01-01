"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { toggleFavoriteAction } from "@/app/products/[slug]/actions";
import { cn } from "@/lib/utils";

/** 사진 위에서는 흰 하트, 사진이 없으면 검은 하트. 상자는 그리지 않고 누르는 영역은 44px */
const Heart = ({ on, plain }: { on: boolean; plain?: boolean }) => (
  <svg aria-hidden viewBox="0 0 24 24" className={cn("size-7", !plain && "drop-shadow-[0_0_2px_rgb(0_0_0/.45)]")} fill={on ? "currentColor" : plain ? "none" : "rgb(0 0 0 / .33)"} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><path d="M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z" /></svg>
);

/** 하트: 상품을 저장한다. loginHref 가 있으면(로그인 전) 로그인으로 보낸다. 자리는 부모가 className 으로 정한다 */
export function HeartButton({ product, name, saved, loginHref, plain, className, testId = "heart" }: { product: string; name: string; saved: boolean; loginHref?: string; plain?: boolean; className?: string; testId?: string }) {
  const [on, setOn] = useState(saved);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const box = cn("z-10 grid size-11 place-items-center active:opacity-60", plain ? "text-foreground" : "text-white", className);
  if (loginHref) return <Link href={loginHref} className={box} aria-label={`${name} 저장하기, 로그인 필요`} data-testid={`${testId}-login`}><Heart on={false} plain={plain} /></Link>;
  const toggle = () => start(async () => {
    const data = new FormData();
    data.set("slug", product);
    const r = await toggleFavoriteAction({ status: "idle" }, data).catch(() => null);
    if (r?.status === "success") { setOn(!on); setError(""); } else setError(r?.message ?? "저장하지 못했습니다. 다시 눌러 주세요.");
  });
  return (
    <>
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} aria-label={`${name} 저장하기`} className={box} data-testid={testId} data-saved={on ? "1" : "0"}><Heart on={on} plain={plain} /></button>
      {error && <p role="alert" className="absolute top-14 right-2 z-10 bg-white px-3 py-2 text-[14px] text-destructive">{error}</p>}
    </>
  );
}
