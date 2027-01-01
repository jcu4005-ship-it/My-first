import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BookingHead } from "@/components/layout/booking-head";
import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getProductThumbs } from "@/lib/products/public-queries";
import { getMyReviewable } from "@/lib/products/reservations";

import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "후기 쓰기" };
export const instant = false;

export default async function ReviewPage({ params }: PageProps<"/me/reservations/[id]/review">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/review`);
  const target = (await getMyReviewable()).find((r) => r.reservation_id === id);
  if (!target) notFound(); // 확정+행사일 지남+아직 후기 없음인 본인 예약만
  const thumbs = await getProductThumbs([target.product_slug]);

  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="review-page">
        <AppBar back="/me/reservations" title="후기 쓰기" />
        <BookingHead thumb={thumbs.get(target.product_slug)} title={target.product_title} sub={target.provider_name} day={target.event_day} />
        <ReviewForm id={id} />
      </main>
    </>
  );
}
