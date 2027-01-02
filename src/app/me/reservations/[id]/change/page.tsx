import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BookingHead } from "@/components/layout/booking-head";
import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getMyChanges, getMyReservations } from "@/lib/products/reservations";
import { getProductThumbs, getPublicOpenDays } from "@/lib/products/public-queries";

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
  const [open, thumbs] = await Promise.all([getPublicOpenDays(r.product_slug), getProductThumbs([r.product_slug])]);
  const days = open.filter((d) => d !== r.event_day);
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="change-page">
        <AppBar back="/me/reservations" title="예약 취소·변경 요청" />
        <BookingHead thumb={thumbs.get(r.product_slug)} title={r.product_title} sub={r.provider_name} day={r.event_day} />
        {pending ? (
          <p className="mt-6 rounded-2xl bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="change-pending">이미 보낸 요청이 있습니다. 메이트의 확인을 기다리고 있습니다.</p>
        ) : (
          <ChangeForm reservationId={id} openDays={days} />
        )}
      </main>
    </>
  );
}
