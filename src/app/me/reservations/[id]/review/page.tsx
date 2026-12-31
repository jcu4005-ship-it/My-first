import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate } from "@/lib/format";
import { getMyReviewable } from "@/lib/products/reservations";

import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "후기 쓰기" };
export const instant = false;

export default async function ReviewPage({ params }: PageProps<"/me/reservations/[id]/review">) {
  const { id } = await params;
  await requireActiveMember(`/me/reservations/${id}/review`);
  const target = (await getMyReviewable()).find((r) => r.reservation_id === id);
  if (!target) notFound(); // 확정+행사일 지남+아직 후기 없음인 본인 예약만

  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="review-page">
        <AppBar back="/me/reservations" title="후기 쓰기" />
        <p className="mt-3 text-sm">{target.product_title} · {target.provider_name} · 행사일 {formatDate(target.event_day)}</p>
        <ReviewForm id={id} />
      </main>
    </>
  );
}
