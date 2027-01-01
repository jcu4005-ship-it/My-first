import type { Metadata } from "next";

import { AppBar } from "@/components/layout/app-bar";
import { SiteHeader } from "@/components/site-header";
import { requireMember } from "@/lib/auth/guards";
import { isSupportCategory } from "@/lib/support/types";

import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "1:1 문의" };
export const instant = false;

export default async function ContactPage({ searchParams }: PageProps<"/help/contact">) {
  await requireMember("/help/contact");
  const sp = (await searchParams) as { category?: string; subject?: string };
  const subject = typeof sp.subject === "string" ? sp.subject.trim().slice(0, 80) : undefined;
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-16">
        <AppBar back="/help" title="1:1 문의" />
        <p className="mt-2 text-sm text-muted-foreground">운영팀이 확인한 뒤 답변하고, 답변이 오면 알림으로 알려 드립니다.</p>
        <div className="mt-6">
          <ContactForm defaultCategory={isSupportCategory(sp.category) ? sp.category : undefined} defaultSubject={subject} />
        </div>
      </main>
    </>
  );
}
