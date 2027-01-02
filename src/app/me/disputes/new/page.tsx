import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BookingHead } from "@/components/layout/booking-head";
import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getProductThumbs } from "@/lib/products/public-queries";
import { getMyDisputeWindows } from "@/lib/products/disputes";
import { getMyReservations } from "@/lib/products/reservations";
import { getProviderReservations } from "@/lib/products/reservations";

import { DisputeForm } from "./dispute-form";

export const metadata: Metadata = { title: "예약 신고" };
export const instant = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewDisputePage({ searchParams }: PageProps<"/me/disputes/new">) {
  const sp = await searchParams;
  const id = typeof sp.reservation === "string" ? sp.reservation : "";
  await requireActiveMember(`/me/disputes/new?reservation=${id}`);
  if (!UUID.test(id)) notFound();
  // 내가 고객이거나 사업자인 확정 예약, 또는 상대가 취소한 지 30일이 지나지 않은 내 예약만
  const [mine, received, windows] = await Promise.all([getMyReservations(), getProviderReservations("accepted").catch(() => []), getMyDisputeWindows()]);
  const asCustomer = mine.find((r) => r.id === id && (r.status === "accepted" || windows.get(r.id)?.is_open));
  const asProvider = received.find((r) => r.id === id);
  const title = asCustomer?.product_title ?? asProvider?.product_title;
  const day = asCustomer?.event_day ?? asProvider?.event_day;
  if (!title || !day) notFound();

  const thumbs = await getProductThumbs(asCustomer ? [asCustomer.product_slug] : []);

  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="new-dispute-page">
        <AppBar back="/me/disputes" title="예약 신고" />
        <BookingHead thumb={asCustomer && thumbs.get(asCustomer.product_slug)} title={title} sub={asCustomer?.provider_name} day={day} />
        <DisputeForm reservationId={id} />
      </main>
    </>
  );
}
