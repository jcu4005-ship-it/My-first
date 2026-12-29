import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentMember } from "@/lib/auth/session";
import { listProductsOpenOn } from "@/lib/products/public-queries";
import { isValidIsoDay, kstToday } from "@/lib/products/schedule";

import { PackageForm } from "./package-form";

export const instant = false;
export const metadata: Metadata = { title: "여러 사업자에게 한 번에 요청", robots: { index: false } };

export default async function PackagesPage({ searchParams }: PageProps<"/packages">) {
  const sp = await searchParams;
  const raw = typeof sp.day === "string" ? sp.day : "";
  const member = await getCurrentMember(); // 요청 데이터(쿠키)에 접근한 뒤에 현재 시각을 읽는다
  const today = kstToday();
  const day = isValidIsoDay(raw) && raw >= today ? raw : "";
  const items = day ? await listProductsOpenOn(day) : [];

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="packages-page">
        <Link href="/products" className="text-sm text-muted-foreground">← 행사 상품</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">여러 사업자에게 한 번에 요청</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">행사 날짜를 고르면 그날 예약을 받을 수 있는 상품이 나와요. 사회자, 축가, 사진처럼 여러 상품을 골라 한 번에 요청해 보세요.</p>

        <form action="/packages" method="get" className="mt-6 flex items-end gap-2" data-testid="package-day-form">
          <div>
            <label htmlFor="package-day" className="block text-sm font-semibold">행사 날짜</label>
            <input id="package-day" type="date" name="day" defaultValue={day} min={today} required className="mt-2 h-10 border border-border bg-card px-3 text-sm" />
          </div>
          <Button type="submit" variant="outline">상품 찾기</Button>
        </form>

        {day && items.length === 0 && (
          <div className="mt-8 border border-dashed p-6 text-center" data-testid="package-empty">
            <p className="font-semibold">이 날짜에 예약을 받는 상품이 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">다른 날짜를 골라 보세요.</p>
          </div>
        )}
        {day && items.length > 0 && (member && member.status === "active" ? (
          <PackageForm day={day} items={items} />
        ) : (
          <p className="mt-8 text-sm">상품 {items.length}개를 찾았어요. 요청하려면 <Link href={`/login?next=${encodeURIComponent(`/packages?day=${day}`)}`} className="font-semibold underline underline-offset-4" data-testid="package-login">로그인</Link>이 필요해요.</p>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
