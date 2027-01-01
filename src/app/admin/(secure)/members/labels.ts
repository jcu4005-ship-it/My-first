export type AdminMember = { id: string; nickname: string; email: string; status: "active" | "suspended" | "withdrawn"; roles: string[]; created_at: string };
export const MEMBER_STATUS_LABEL = { active: "정상", suspended: "정지", withdrawn: "탈퇴" } as const;
export const MEMBER_STATUS_TONE = { active: "ok", suspended: "warn", withdrawn: "muted" } as const;
const ROLE: Record<string, string> = { participant: "고객", host: "메이트", admin: "관리자" };
export const roleNames = (roles: string[]) => roles.map((r) => ROLE[r] ?? r).join(", ");
