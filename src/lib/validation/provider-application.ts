import { z } from "zod";

import { normalizeSnsLink } from "./creator-application";

const t = (max: number, label: string) => z.string().trim().max(max, `${label}은(는) ${max}자 이내로 입력해 주세요.`);
const url = z
  .string()
  .trim()
  .transform(normalizeSnsLink)
  .pipe(
    z
      .string()
      .max(300, "링크는 300자 이내로 입력해 주세요.")
      .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "링크 주소(https://…)를 확인해 주세요."),
  );
const insta = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, ""))
  .refine((v) => v === "" || /^[A-Za-z0-9._]{1,30}$/.test(v), "인스타그램 아이디 형식을 확인해 주세요.");
const list = (max: number) =>
  z.string().transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, max));

/** 임시 저장: 길이·형식만 확인 (빈 칸 허용) */
export const providerDraftSchema = z.object({
  category: z.string().trim().max(30),
  displayName: t(30, "활동 이름"),
  headline: t(60, "한 줄 소개"),
  bio: t(2000, "자기소개"),
  career: t(1500, "경력"),
  regions: list(10),
  styleTags: list(10),
  portfolioUrl: url,
  videoUrl: url,
  instagram: insta,
  serviceIntro: t(2000, "제공 서비스"),
  consent: z.enum(["on", ""]).default(""),
});

/** 제출: 필수 항목까지 확인 (DB 함수도 같은 규칙으로 다시 확인) */
export const providerSubmitSchema = providerDraftSchema.superRefine((v, ctx) => {
  const need = (ok: boolean, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
  need(v.category !== "", "category", "지원 분야를 선택해 주세요.");
  need(v.displayName.length >= 2, "displayName", "활동 이름을 2자 이상 입력해 주세요.");
  need(v.headline.length >= 5, "headline", "한 줄 소개를 5자 이상 입력해 주세요.");
  need(v.bio.length >= 20, "bio", "자기소개를 20자 이상 입력해 주세요.");
  need(v.career.length >= 20, "career", "경력을 20자 이상 적어 주세요.");
  need(v.portfolioUrl !== "" || v.videoUrl !== "" || v.instagram !== "", "portfolioUrl", "작품을 볼 수 있는 링크(포트폴리오·영상·인스타그램) 중 하나는 꼭 필요해요.");
  need(v.serviceIntro.length >= 20, "serviceIntro", "제공하려는 서비스를 20자 이상 적어 주세요.");
  need(v.consent === "on", "consent", "개인정보·제출 자료 이용에 동의해 주세요.");
});

export const PROVIDER_KEYS = [
  "category", "displayName", "headline", "bio", "career", "regions", "styleTags", "portfolioUrl", "videoUrl", "instagram", "serviceIntro", "consent",
] as const;

export const providerReviewSchema = z.object({
  applicationId: z.uuid(),
  action: z.enum(["start_review", "request_revision", "reject", "approve"]),
  note: z.string().trim().max(500),
});

export const providerStatusSchema = z.object({
  userId: z.uuid(),
  active: z.enum(["true", "false"]),
  reason: z.string().trim().max(500),
});

export const providerVerificationSchema = z.object({
  userId: z.uuid(),
  level: z.enum(["listed", "documents", "portfolio"]),
  reason: z.string().trim().max(500),
});
