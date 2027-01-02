/**
 * 환경변수 검증
 *
 * - 비밀키는 코드에 쓰지 않고 환경변수로만 받습니다.
 * - 잘못된 설정(실결제 모드, 운영 결제키, 브라우저로 노출되는 비밀키)은 서버 시작·빌드 단계에서 바로 막습니다.
 * - 이 파일은 순수 함수만 포함해 자동 테스트가 가능합니다.
 */
import { z } from "zod";

export const APP_ENVS = ["local", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/**
 * 결제 모드는 현재 "test"만 허용합니다.
 * 실결제(live)는 PG 계약·정산 구조 확인 및 창업자 승인 후 별도 변경으로만 추가합니다. (설계안 2-6, 10-1)
 */
export const ALLOWED_PAYMENT_MODES = ["test"] as const;
export type PaymentMode = (typeof ALLOWED_PAYMENT_MODES)[number];

const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const envSchema = z.object({
  NEXT_PUBLIC_APP_ENV: z.enum(APP_ENVS).default("local"),
  NEXT_PUBLIC_SITE_URL: optionalString.pipe(z.string().url().optional()),

  NEXT_PUBLIC_SUPABASE_URL: optionalString.pipe(z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  SUPABASE_SECRET_KEY: optionalString,

  // 임시 공개 모드(운영 DB 준비 전): 소개·약관만 보여 줌 (src/lib/site-mode.ts)
  SITE_MODE: optionalString,

  NEXT_PUBLIC_PAYMENT_MODE: z
    .string()
    .default("test")
    .refine((v) => (ALLOWED_PAYMENT_MODES as readonly string[]).includes(v), {
      message:
        "실결제(live) 모드는 아직 허용되지 않습니다. PG 계약·정산 구조 확인과 승인 후 활성화됩니다. NEXT_PUBLIC_PAYMENT_MODE=test 로 설정하세요.",
    })
    .transform((v) => v as PaymentMode),
  NEXT_PUBLIC_TOSS_CLIENT_KEY: optionalString,
  TOSS_SECRET_KEY: optionalString,

  // 네이버 간편 로그인 (서버 전용 비밀값. NEXT_PUBLIC_NAVER_LOGIN=on 과 함께 설정해야 켜짐)
  NAVER_CLIENT_ID: optionalString,
  NAVER_CLIENT_SECRET: optionalString,

  // 운영자 카카오톡 알림 (모두 비우면 알림을 보내지 않음)
  KAKAO_REST_API_KEY: optionalString,
  KAKAO_REFRESH_TOKEN: optionalString,
  KAKAO_CLIENT_SECRET: optionalString,

  // 이메일 알림 (하나라도 비우면 메일을 보내지 않음. 관리자 화면의 스위치도 켜야 함)
  EMAIL_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  EMAIL_TEST_TO: optionalString,
  // 알림이 하루에 쓸 수 있는 통수 (비우면 50). 가입 메일과 같은 계정을 쓰면 계정 한도보다 넉넉히 작게
  EMAIL_DAILY_CAP: optionalString.pipe(z.string().regex(/^[1-9]\d{0,4}$/, "1 이상의 숫자여야 합니다.").transform(Number).optional()),
  // 반송·수신 거부 소식을 확인하는 비밀값 (비우면 소식을 받지 않음)
  EMAIL_WEBHOOK_SECRET: optionalString.pipe(z.string().startsWith("whsec_").optional()),
  NOTIFY_SECRET: optionalString.pipe(z.string().min(32, "32자 이상이어야 합니다.").optional()),
});

export type Env = z.infer<typeof envSchema>;

export type EnvResult =
  | { ok: true; env: Env }
  | { ok: false; errors: string[] };

/** 시험용 DB의 번호 (브라우저에도 보이는 공개 주소의 일부라 비밀이 아니다) */
const STAGING_DB = "jgfjsvwlhfqommszeiqk";

/**
 * 승인된 운영 배포가 아니면 시험용 DB와 내 컴퓨터의 DB만 연결할 수 있다.
 * 막을 주소를 적는 대신 허용할 주소만 적는다. 그래서 운영 DB를 대문자, 부호, 다른 도메인으로 바꿔 적어도 통과하지 못한다.
 */
function isTestDatabase(url: string, onVercel: boolean): boolean {
  const { origin, username, password, hostname } = new URL(url); // 주소를 해석하면 대소문자와 부호가 하나로 정리된다
  if (username || password) return false;
  return origin === `https://${STAGING_DB}.supabase.co` || (!onVercel && ["127.0.0.1", "localhost"].includes(hostname));
}

/** 이름에 이런 단어가 있으면 브라우저로 노출되면 안 되는 비밀값으로 봅니다. */
const SECRET_NAME_PATTERN = /(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD)/i;

/** JWT 형태의 Supabase 키에서 role(권한)이나 ref(어느 DB의 키인지) 값을 꺼냅니다(구형 anon/service_role 키 대비). */
function jwtClaim(token: string, claim: "role" | "ref"): string | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const value = (JSON.parse(
      Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
    ) as Record<string, unknown>)[claim];
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const errors: string[] = [];

  // 1) NEXT_PUBLIC_ 접두사는 브라우저에 그대로 노출됩니다. 비밀값 이름에 붙어 있으면 차단합니다.
  for (const key of Object.keys(source)) {
    if (key.startsWith("NEXT_PUBLIC_") && SECRET_NAME_PATTERN.test(key)) {
      errors.push(
        `${key}: 비밀값으로 보이는 환경변수에 NEXT_PUBLIC_ 접두사가 붙어 있어 브라우저에 노출됩니다. 접두사를 제거하세요.`,
      );
    }
  }

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".") || "(env)"}: ${issue.message}`);
    }
    return { ok: false, errors };
  }
  const env = parsed.data;

  // 2) 공개용 Supabase 키 자리에 비밀키가 들어간 경우 차단
  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (publishable) {
    if (publishable.startsWith("sb_secret_") || jwtClaim(publishable, "role") === "service_role") {
      errors.push(
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 비밀키(secret/service_role)가 들어 있습니다. 공개용(publishable/anon) 키를 넣으세요.",
      );
    }
  }

  // 3) 테스트 결제 모드에서는 토스페이먼츠 테스트 키(test_ 로 시작)만 허용
  if (env.NEXT_PUBLIC_PAYMENT_MODE === "test") {
    for (const [name, value] of [
      ["NEXT_PUBLIC_TOSS_CLIENT_KEY", env.NEXT_PUBLIC_TOSS_CLIENT_KEY],
      ["TOSS_SECRET_KEY", env.TOSS_SECRET_KEY],
    ] as const) {
      if (value && !value.startsWith("test_")) {
        errors.push(
          `${name}: 테스트 결제 모드에서는 토스페이먼츠 테스트 키(test_ 로 시작)만 사용할 수 있습니다.`,
        );
      }
    }
  }

  // 4) 운영 배포는 승인 전까지 차단 (Vercel이 Production으로 빌드하면 실패)
  if (source.VERCEL_ENV === "production" && source.ALLOW_PRODUCTION_DEPLOY !== "approved") {
    errors.push(
      "VERCEL_ENV: 운영(Production) 배포는 아직 허용되지 않습니다. 스테이징(Preview)으로만 배포하세요.",
    );
  }

  // 4-1) 승인된 운영 배포가 아니면 시험용 DB만 쓴다. 다른 주소가 들어가 있으면 빌드가 실패해 사이트가 만들어지지 않는다
  const approvedProduction = env.NEXT_PUBLIC_APP_ENV === "production" && source.ALLOW_PRODUCTION_DEPLOY === "approved" && source.VERCEL_ENV === "production";
  if (!approvedProduction) {
    const onVercel = Boolean(source.VERCEL || source.VERCEL_ENV);
    if (env.NEXT_PUBLIC_SUPABASE_URL && !isTestDatabase(env.NEXT_PUBLIC_SUPABASE_URL, onVercel)) {
      errors.push("NEXT_PUBLIC_SUPABASE_URL: 운영 사이트가 아닌 곳에서는 시험용 DB만 연결할 수 있습니다. 시험용 DB 주소를 넣으세요.");
    }
    for (const name of ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const) {
      const ref = env[name] && jwtClaim(env[name], "ref");
      if (ref && ref !== STAGING_DB) errors.push(`${name}: 시험용 DB의 키가 아닙니다.`);
    }
  }
  if (env.EMAIL_API_KEY && env.NEXT_PUBLIC_APP_ENV !== "production" && !env.EMAIL_TEST_TO) {
    errors.push("EMAIL_TEST_TO: 운영이 아닌 곳에서 메일을 보내려면 시험 주소를 정해야 합니다.");
  }

  // 5) 스테이징·운영은 Supabase 연결과 서버 비밀키(결제 확정·환불 기록용)가 필수.
  //    사이트 주소는 운영만 필수 (스테이징은 Vercel이 자동으로 넣는 배포 주소로 충분)
  if (env.NEXT_PUBLIC_APP_ENV === "production" && !env.NEXT_PUBLIC_SITE_URL) {
    errors.push("NEXT_PUBLIC_SITE_URL: production 환경에서는 필수입니다.");
  }
  if (env.SITE_MODE !== undefined && env.SITE_MODE !== "coming_soon") {
    errors.push("SITE_MODE: 허용되는 값은 coming_soon 뿐입니다. (끄려면 이 환경변수를 지우세요)");
  }
  // 임시 공개 모드는 DB를 읽지 않으므로 운영에서도 Supabase 설정 없이 열 수 있음 (운영 배포 승인 확인 위 4번은 그대로)
  const comingSoon = env.SITE_MODE === "coming_soon";
  if (!comingSoon && (env.NEXT_PUBLIC_APP_ENV === "production" || env.NEXT_PUBLIC_APP_ENV === "staging")) {
    for (const name of [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_SECRET_KEY",
    ] as const) {
      if (!env[name]) errors.push(`${name}: ${env.NEXT_PUBLIC_APP_ENV} 환경에서는 필수입니다.`);
    }
  }

  // 6) 서버 비밀키 자리에 공개 키가 들어간 경우
  if (env.SUPABASE_SECRET_KEY && env.SUPABASE_SECRET_KEY.startsWith("sb_publishable_")) {
    errors.push("SUPABASE_SECRET_KEY: 공개(publishable) 키가 들어 있습니다. 비밀(secret) 키를 넣으세요.");
  }

  return errors.length ? { ok: false, errors } : { ok: true, env };
}

/** 검증 실패 시 이유를 모두 담아 예외를 던집니다. 빌드·서버 시작 시 사용합니다. */
export function assertValidEnv(source: Record<string, string | undefined>): Env {
  const result = parseEnv(source);
  if (!result.ok) {
    throw new Error(
      ["환경변수 설정에 문제가 있습니다:", ...result.errors.map((e) => `  - ${e}`)].join("\n"),
    );
  }
  return result.env;
}

/** 외부 서비스 연결 상태 요약 (값은 노출하지 않고 설정 여부만) */
export function integrationStatus(env: Env) {
  return {
    supabase: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    supabaseServer: Boolean(env.SUPABASE_SECRET_KEY),
    tossPayments: Boolean(env.NEXT_PUBLIC_TOSS_CLIENT_KEY && env.TOSS_SECRET_KEY),
  };
}
