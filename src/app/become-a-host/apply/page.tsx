import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { APPLICATION_STATUS_LABEL, getMyApplication, type HostApplicationRow } from "@/lib/hosting/applications";
import { getMyHostProfile } from "@/lib/hosting/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { ApplicationForm } from "./application-form";

export const metadata: Metadata = { title: "메이트 지원" };
export const instant = false;

const STEPS: { key: HostApplicationRow["status"]; label: string }[] = [
  { key: "draft", label: "작성" },
  { key: "submitted", label: "제출" },
  { key: "reviewing", label: "심사" },
  { key: "approved", label: "결과" },
];

function toDefaults(a: HostApplicationRow | null): Record<string, string> {
  if (!a) return {};
  return {
    displayName: a.display_name, contactPhone: a.contact_phone ?? "", pillar: a.pillar ?? "", fields: a.fields.join(", "),
    headline: a.headline, bio: a.bio, career: a.career, credentials: a.credentials, portfolioUrl: a.portfolio_url ?? "",
    teachingExperience: a.teaching_experience, instagram: a.instagram_handle ?? "", passion: a.passion, oftenAsked: a.often_asked, programProposal: a.program_proposal,
    valueToParticipants: a.value_to_participants, preferredFormat: a.preferred_format, consent: a.consented_at ? "on" : "",
  };
}

type CreatorPrefill = { name?: string; strength?: string; experience?: string; motivation?: string; link_url?: string | null; wished_activity?: string | null; contact_phone?: string };

/** 메이트 지원서(초대받아 가입한 경우)의 내용을 메이트 지원서 칸에 미리 채움. 저장은 아니고, 본인이 확인·수정해서 제출 */
function prefillToDefaults(p: CreatorPrefill): Record<string, string> {
  return {
    displayName: p.name ?? "", contactPhone: p.contact_phone ?? "", bio: p.strength ?? "", career: p.experience ?? "",
    passion: p.motivation ?? "", portfolioUrl: p.link_url ?? "", programProposal: p.wished_activity ?? "",
  };
}

function StatusTrack({ status }: { status: HostApplicationRow["status"] }) {
  const order = { draft: 0, revision_requested: 0, submitted: 1, reviewing: 2, approved: 3, rejected: 3 } as const;
  const at = order[status];
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="진행 단계">
      {STEPS.map((s, i) => (
        <li key={s.key} className="flex flex-col gap-2">
          <span className={`h-0.5 ${i <= at ? "bg-foreground" : "bg-border"}`} />
          <span className={`text-xs ${i === at ? "font-semibold" : "text-muted-foreground"}`}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

export default async function ApplyPage() {
  const member = await requireActiveMember("/become-a-host/apply");
  const host = await getMyHostProfile(member.id);
  if (host?.status === "approved" && member.roles.includes("host")) redirect("/host");
  const app = await getMyApplication(member.id);
  let prefill: Record<string, string> | null = null;
  if (!app) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.rpc("my_creator_application_prefill");
    if (data && typeof data === "object" && !Array.isArray(data)) prefill = prefillToDefaults(data as CreatorPrefill);
  }
  const editable = !app || app.status === "draft" || app.status === "revision_requested";
  const canReapply = app?.status === "rejected";

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8">
        <p className="eyebrow text-muted-foreground">Become a Host</p>
        <h1 className="mt-2 font-display text-3xl font-medium sm:text-4xl">메이트 지원서</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          입장료는 없어요. 전문가가 아니어도 괜찮아요. 완벽한 답보다 솔직한 답을 기다려요. 운영팀이 확인한 뒤 결과를 알려 드려요.{" "}
          <Link href="/become-a-host" className="underline underline-offset-4">메이트 정책 보기</Link>
        </p>

        {host?.status === "suspended" ? (
          <p className="mt-8 bg-notice px-4 py-3 text-sm text-notice-foreground">이용이 제한된 메이트 계정입니다. 운영팀에 문의해 주세요.</p>
        ) : (
          <div className="mt-8 flex flex-col gap-8">
            {app && (
              <section className="border p-5" data-testid="application-status" data-status={app.status}>
                <div className="flex items-center justify-between">
                  <p className="eyebrow text-muted-foreground">내 지원 상태</p>
                  <span className="text-sm font-semibold">{APPLICATION_STATUS_LABEL[app.status]}</span>
                </div>
                <div className="mt-4"><StatusTrack status={app.status} /></div>
                {app.status === "revision_requested" && app.review_note && (
                  <p className="mt-4 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="revision-note">
                    <strong>운영팀 수정 요청:</strong> {app.review_note}
                  </p>
                )}
                {app.status === "rejected" && (
                  <p className="mt-4 text-sm text-muted-foreground" data-testid="reject-note">
                    {app.review_note ? `반려 사유: ${app.review_note}` : "이번 지원은 반려되었어요."} 내용을 보완해 새로 지원할 수 있어요.
                  </p>
                )}
                {(app.status === "submitted" || app.status === "reviewing") && (
                  <p className="mt-4 text-sm text-muted-foreground">심사 중이에요. 결과는 알림과 이 화면에서 확인할 수 있어요.</p>
                )}
              </section>
            )}

            {editable || canReapply ? (
              <>
                {prefill && (
                  <p className="mb-4 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="creator-prefill-note">
                    메이트 지원 때 적어 주신 내용을 미리 채워 두었어요. 확인하고 고쳐서 제출해 주세요.
                  </p>
                )}
                <ApplicationForm defaults={canReapply ? { ...toDefaults(app), consent: "" } : prefill ?? toDefaults(app)} />
              </>
            ) : (
              app && (
                <section className="flex flex-col gap-4 text-sm" data-testid="application-summary">
                  <p className="eyebrow text-muted-foreground">제출한 내용</p>
                  <dl className="flex flex-col">
                    {[
                      ["활동 이름", app.display_name],
                      ["시간 가는 줄 모르고 하는 일", app.passion],
                      ["주변에서 자주 묻거나 부탁하는 것", app.often_asked],
                      ["만들고 싶은 모임", app.program_proposal],
                      ["경력·자격", app.career],
                    ].filter(([, val]) => val)
                    .map(([k, val]) => (
                      <div key={k} className="border-b py-3">
                        <dt className="text-xs text-muted-foreground">{k}</dt>
                        <dd className="mt-1 whitespace-pre-line">{val}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button asChild variant="outline" className="self-start"><Link href="/me">마이페이지로</Link></Button>
                </section>
              )
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
