import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate } from "@/lib/format";
import { getMyChanges, getMyReservations } from "@/lib/products/reservations";
import { getPublicOpenDays } from "@/lib/products/public-queries";

import { ChangeForm } from "./change-form";

export const metadata: Metadata = { title: "예약 취소·변경 요청" };
export const instant = false;

export default async function ChangePage({ params }: PageProps<"/me/reservations/[id]/change">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/change`);
  const [list, changes] = await Promise.all([getMyReservations(), getMyChanges()]);
  const r = list.find((x) => x.id === id && x.status === "accepted");
  if (!r) notFound();
  const pending = changes.find((c) => c.reservation_id === id && c.status === "pending");
  const days = (await getPublicOpenDays(r.product_slug)).filter((d) => d !== r.event_day);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="change-page">
        <Link href="/me/reservations" className="text-sm text-muted-foreground">← 내 예약 요청</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">예약 취소·변경 요청</h1>
        <p className="mt-3 text-sm">{r.product_title} · {r.provider_name} · 행사일 {formatDate(r.event_day)}</p>
        {pending ? (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="change-pending">이미 보낸 요청이 있어요. 사업자 확인을 기다리고 있어요.</p>
        ) : (
          <ChangeForm reservationId={id} openDays={days} />
        )}
      </main>
      <SiteFooter />
    </>
  );
}
