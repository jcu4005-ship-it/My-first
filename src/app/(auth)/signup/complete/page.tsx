import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { cleanInvite } from "@/lib/auth/social";
import { getCurrentMember, getCurrentUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/safe-redirect";
import { getAppSettings } from "@/lib/settings/queries";

import { CompleteSignupForm } from "./complete-form";

export const metadata: Metadata = { title: "가입 마무리" };
export const instant = false;

export default async function CompleteSignupPage({ searchParams }: PageProps<"/signup/complete">) {
  const params = await searchParams;
  const next = safeNextPath(params.next, "");
  if (!(await getCurrentUser())) redirect("/login");
  if (await getCurrentMember()) redirect(next || "/me");
  const settings = await getAppSettings();
  return (
    <section>
      <h1 className="font-display text-3xl font-bold">거의 다 됐어요</h1>
      <p className="mt-2 text-sm text-muted-foreground">닉네임을 정하고 약관을 확인하면 가입이 끝나요.</p>
      <div className="mt-8">
        <CompleteSignupForm inviteOnly={settings.invite_only} initialInviteCode={cleanInvite(params.invite) || undefined} next={next} />
      </div>
    </section>
  );
}
