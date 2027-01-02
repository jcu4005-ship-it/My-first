import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppBar } from "@/components/layout/app-bar";
import { BookingHead } from "@/components/layout/booking-head";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getProductThumbs, getPublicProduct } from "@/lib/products/public-queries";
import { isHall } from "@/lib/products/hall-quote";
import { getEventInfo, getMyOrders, getMyReservations } from "@/lib/products/reservations";
import { kstToday } from "@/lib/products/schedule";

import { InfoForm } from "./info-form";

export const metadata: Metadata = { title: "시간과 장소" };
export const instant = false;

export default async function InfoPage({ params }: PageProps<"/me/reservations/[id]/info">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/info`);
  const live = (s: string) => s === "requested" || s === "awaiting_payment" || s === "accepted";
  const [list, infos, orders] = await Promise.all([getMyReservations(), getEventInfo(), getMyOrders()]);
  const r = list.find((x) => x.id === id && live(x.status) && x.event_day >= kstToday());
  if (!r) notFound();
  const [thumbs, product] = await Promise.all([getProductThumbs([r.product_slug]), getPublicProduct(r.product_slug)]);
  const others = orders.find((o) => o.items.some((i) => i.reservation_id === id))?.items.filter((i) => i.reservation_id !== id && live(i.status) && list.find((x) => x.id === i.reservation_id)?.event_day === r.event_day) ?? [];
  const i = infos.get(id);
  return (
    <>
      <SiteHeader tabBar={false} pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="info-page">
        <AppBar back="/me/reservations" title="시간과 장소" />
        <BookingHead thumb={thumbs.get(r.product_slug)} title={r.product_title} sub={r.provider_name} day={r.event_day} />
        <InfoForm id={id} start={i?.start_time} region={i?.region} venue={i?.venue} hall={Boolean(product && isHall(product))} others={others.map((o) => o.provider_name)} />
      </main>
    </>
  );
}
