/** 메이트 지원자가 초대·가입·호스트 지원서 중 어디까지 왔는지 (관리자 목록 표시용). 순수 함수라 서버·테스트 모두에서 씀 */

export type InviteInfo = { is_active: boolean; used_count: number; max_uses: number; expires_at: string | null };
export type HostAppStatus = "draft" | "submitted" | "reviewing" | "revision_requested" | "approved" | "rejected";

export type CreatorStep = {
  /** 목록 거르기용 묶음 */
  group: "invited" | "joined" | "submitted" | "done";
  label: string;
  tone: "warn" | "ok" | "muted";
};

export const STEP_GROUPS = [
  { value: "invited", label: "초대함" },
  { value: "joined", label: "가입함" },
  { value: "submitted", label: "호스트 지원서 제출" },
  { value: "done", label: "호스트 승인" },
] as const;

const HOST_LABEL: Record<HostAppStatus, CreatorStep> = {
  draft: { group: "joined", label: "호스트 지원서 작성 중", tone: "muted" },
  revision_requested: { group: "submitted", label: "호스트 지원서 수정 요청", tone: "warn" },
  submitted: { group: "submitted", label: "호스트 지원서 제출", tone: "warn" },
  reviewing: { group: "submitted", label: "호스트 심사 중", tone: "warn" },
  approved: { group: "done", label: "호스트 승인", tone: "ok" },
  rejected: { group: "done", label: "호스트 반려", tone: "muted" },
};

/**
 * @param applicantId 이 지원서와 연결된 가입 회원 (없으면 아직 가입 전)
 * @param invites 이 지원서에 만든 초대 코드들
 * @param hostStatus 연결된 회원의 가장 최근 호스트 지원서 상태 (없으면 null)
 * @returns 표시할 단계. 초대도 가입도 없으면 null
 */
export function creatorStep(applicantId: string | null, invites: InviteInfo[], hostStatus: HostAppStatus | null, now = Date.now()): CreatorStep | null {
  if (applicantId) {
    if (hostStatus) return HOST_LABEL[hostStatus];
    return { group: "joined", label: "가입함 (호스트 지원서 전)", tone: "muted" };
  }
  if (invites.length === 0) return null;
  const usable = invites.some((i) => i.is_active && i.used_count < i.max_uses && (!i.expires_at || new Date(i.expires_at).getTime() > now));
  return usable ? { group: "invited", label: "초대함 (가입 전)", tone: "warn" } : { group: "invited", label: "초대 코드 만료", tone: "muted" };
}
