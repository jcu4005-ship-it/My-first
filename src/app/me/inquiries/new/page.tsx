import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { TextForm } from "@/components/forms/text-form";
import { AppBar } from "@/components/layout/app-bar";
import { Thumb } from "@/components/media/thumb";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { getProductThumbs, getPublicProduct } from "@/lib/products/public-queries";

import { askInquiryAction } from "../actions";

export const metadata: Metadata = { title: "상품 문의" };
export const instant = false;

export default async function NewInquiryPage({ searchParams }: PageProps<"/me/inquiries/new">) {
  const { product } = await searchParams;
  const slug = typeof product === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(product) ? product : "";
  await requireActiveMember(`/me/inquiries/new?product=${slug}`);
  const p = slug ? await getPublicProduct(slug) : null;
  if (!p) notFound();
  const thumbs = await getProductThumbs([slug]);
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16" data-testid="new-inquiry-page">
        <AppBar back={`/products/${slug}`} title="상품 문의" />
        <p className="mt-3 mb-7 flex items-center gap-4 border-b border-border pb-5"><Thumb {...thumbs.get(slug)} size={64} /><span className="min-w-0"><span className="block text-[18px] leading-snug font-semibold break-keep">{p.title}</span><span className="block text-[16px] text-muted-foreground">{p.provider.name}</span></span></p>
        <TextForm action={askInquiryAction} hidden={{ product: slug }} name="question" label="궁금한 점을 적어 주세요" min={5} max={500} submit="문의 보내기" testId="inquiry-form" hint="질문 하나에 답변 하나를 받습니다. 답변이 오면 알림으로 알려 드립니다. 연락처나 링크는 적을 수 없고, 예약이 확정되면 연락처를 주고받을 수 있습니다." />
        <p className="mt-6 text-[16px] break-keep text-muted-foreground">예약할 수 있는 날짜는 <Link href={`/products/${slug}#reservation`} className="font-semibold text-foreground underline underline-offset-4">상품 화면</Link>에서 바로 볼 수 있습니다.</p>
      </main>
    </>
  );
}
