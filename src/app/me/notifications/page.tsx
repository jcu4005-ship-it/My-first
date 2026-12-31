import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { BackLink } from "@/components/layout/back-link";
import { Blue } from "@/components/layout/blue";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import { requireMember } from "@/lib/auth/guards";
import { formatShortDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { markAllReadAction } from "./actions";

export const metadata: Metadata = { title: "알림" };
export const instant = false;

export default async function NotificationsPage() {
  const member = await requireMember("/me/notifications");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .eq("user_id", member.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-6 sm:px-6">
        <BackLink href="/me" label="마이페이지" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[30px] font-bold tracking-[-0.02em] sm:text-[38px]">알림</h1>
          {unread > 0 && <ActionForm action={async () => { "use server"; return markAllReadAction(); }} hidden={{}} label="모두 읽음으로 표시" />}
        </div>
        {items.length === 0 ? (
          <p className="mt-8 border-t border-border py-8 text-muted-foreground">아직 알림이 없어요.</p>
        ) : (
          <ul className="mt-6 border-b border-border" data-testid="notification-list">
            {items.map((n) => (
              <li key={n.id} data-testid="notification" data-kind={n.kind}>
                <Link href={n.link ?? "/me"} className="row border-t border-border py-4">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className={n.read_at ? "" : "font-semibold!"}>{!n.read_at && <span className="mr-2 inline-block size-2 rounded-full! bg-[#a3322a] align-middle" role="img" aria-label="읽지 않음" />}{n.title}</span>
                      <time className="shrink-0 text-[13px] text-muted-foreground">{formatShortDateTime(n.created_at)}</time>
                    </span>
                    {n.body && <span className="mt-1 block text-sm text-muted-foreground">{n.body}</span>}
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </Blue>
  );
}
