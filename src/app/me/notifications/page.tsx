import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CalendarCheck, MessageCircle, MessagesSquare, Receipt, Scale, SlidersHorizontal, Star, Store, type LucideIcon } from "lucide-react";

import { Dot } from "@/components/layout/dot";
import { AppBar } from "@/components/layout/app-bar";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { ActionForm } from "@/components/forms/action-form";
import { Blue } from "@/components/layout/blue";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
import type { Hue } from "@/config/service-icons";
import { requireMember } from "@/lib/auth/guards";
import { formatShortDateTime } from "@/lib/format";
import { polite } from "@/lib/polite";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { markAllReadAction, setGuideMailAction } from "./actions";

export const metadata: Metadata = { title: "알림" };
export const instant = false;

/** 알림 종류를 그림과 색으로 */
function face(kind: string, link: string | null): { icon: LucideIcon; hue: Hue } {
  const k = `${kind} ${link ?? ""}`;
  if (/review/.test(kind) && !/product_review|provider/.test(kind)) return { icon: Star, hue: "butter" };
  if (/support|help/.test(k)) return { icon: MessageCircle, hue: "sky" };
  if (/chat|message/.test(k)) return { icon: MessagesSquare, hue: "sky" };
  if (/dispute/.test(k)) return { icon: Scale, hue: "peach" };
  if (/pay|refund/.test(k)) return { icon: Receipt, hue: "sage" };
  if (/plan|event/.test(k)) return { icon: SlidersHorizontal, hue: "lilac" };
  if (/reserv|order|quote|change/.test(k)) return { icon: CalendarCheck, hue: "rose" };
  if (/product|provider/.test(k)) return { icon: Store, hue: "sage" };
  return { icon: Bell, hue: "butter" };
}

export default async function NotificationsPage() {
  const member = await requireMember("/me/notifications");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .eq("user_id", member.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const { data: setting } = await supabase.from("app_settings").select("email_notifications_enabled").maybeSingle();
  const mail = setting?.email_notifications_enabled ? (await supabase.rpc("my_guide_mail")).data !== false : null; // 이메일 알림을 켜기 전에는 보이지 않는다
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <Blue>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16">
        <AppBar back="/me" title="알림" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          {unread > 0 && <ActionForm action={async () => { "use server"; return markAllReadAction(); }} hidden={{}} label="모두 읽음으로 표시" />}
        </div>
        {items.length === 0 ? (
          <EmptyPhoto photo="magnolia" title="아직 알림이 없습니다" />
        ) : (
          <ul className="mt-4 flex flex-col gap-2.5" data-testid="notification-list">
            {items.map((n) => (
              <li key={n.id} data-testid="notification" data-kind={n.kind}>
                <Link href={n.link ?? "/me"} className="pane flex items-center gap-3.5 p-4">
                  <Dot {...face(n.kind, n.link)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className={n.read_at ? "" : "font-semibold!"}>{!n.read_at && <span className="mr-2 inline-block size-2 rounded-full bg-[var(--brand)] align-middle" role="img" aria-label="읽지 않음" />}{polite(n.title)}</span>
                    </span>
                    {n.body && <span className="mt-1 block text-sm text-muted-foreground">{polite(n.body)}</span>}
                    <time className="mt-1 block text-[14px] text-muted-foreground">{formatShortDateTime(n.created_at)}</time>
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {mail !== null && (
          <section className="mt-10 border-t border-[var(--rule)] pt-5" data-testid="guide-mail" data-on={mail}>
            <h2 className="font-semibold">안내 메일</h2>
            <p className="mt-1 mb-3 text-[14px] text-muted-foreground">참여 가능 여부 소식을 하루 한 번 모아 보냅니다. 예약과 거래에 필요한 메일은 끌 수 없습니다.</p>
            <ActionForm key={String(mail)} action={setGuideMailAction} hidden={{ on: mail ? "false" : "true" }} label={mail ? "안내 메일 끄기" : "안내 메일 받기"} />
          </section>
        )}
      </main>
    </Blue>
  );
}
