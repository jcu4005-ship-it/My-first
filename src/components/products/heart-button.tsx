"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { useState, useTransition } from "react";

import { toggleFavoriteAction } from "@/app/products/[slug]/actions";

const BOX = "absolute top-3 right-0 grid size-11 place-items-center border border-[#77736d] bg-white active:bg-[#e6e2da] sm:right-3";

/** 목록 사진 위의 하트: 카드에 적힌 상품을 저장한다. loginHref 가 있으면(로그인 전) 로그인으로 보낸다 */
export function HeartButton({ product, name, saved, loginHref }: { product: string; name: string; saved: boolean; loginHref?: string }) {
  const [on, setOn] = useState(saved);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (loginHref) return <Link href={loginHref} className={BOX} aria-label={`${name} 저장하기, 로그인 필요`} data-testid="heart-login"><Heart aria-hidden className="size-6" strokeWidth={1.6} /></Link>;
  const toggle = () => start(async () => {
    const data = new FormData();
    data.set("slug", product);
    const r = await toggleFavoriteAction({ status: "idle" }, data).catch(() => null);
    if (r?.status === "success") { setOn(!on); setError(""); } else setError(r?.message ?? "저장하지 못했어요. 다시 눌러 주세요.");
  });
  return (
    <>
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} aria-label={`${name} 저장하기`} className={BOX} data-testid="heart"><Heart aria-hidden className={on ? "size-6 fill-current" : "size-6"} strokeWidth={1.6} /></button>
      {error && <p role="alert" className="absolute top-[60px] right-0 bg-white px-3 py-2 text-[14px] text-destructive sm:right-3">{error}</p>}
    </>
  );
}
