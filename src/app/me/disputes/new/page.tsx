import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDate } from "@/lib/format";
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
  // 내가 고객이거나 사업자인 확정 예약만
  const [mine, received] = await Promise.all([getMyReservations(), getProviderReservations("accepted").catch(() => [])]);
  const asCustomer = mine.find((r) => r.id === id && r.status === "accepted");
  const asProvider = received.find((r) => r.id === id);
  const title = asCustomer?.product_title ?? asProvider?.product_title;
  const day = asCustomer?.event_day ?? asProvider?.event_day;
  if (!title || !day) notFound();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="new-dispute-page">
        <Link href="/me/disputes" className="text-sm text-muted-foreground">← 신고 내역</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">예약 신고</h1>
        <p className="mt-3 text-sm">{title} · 행사일 {formatDate(day)}</p>
        <DisputeForm reservationId={id} />
      </main>
      <SiteFooter />
    </>
  );
}
