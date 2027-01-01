import { describe, expect, it } from "vitest";

import { assertValidEnv, integrationStatus, parseEnv } from "@/config/env";

const errorsOf = (src: Record<string, string | undefined>) => {
  const r = parseEnv(src);
  return r.ok ? [] : r.errors;
};

/** 테스트용 가짜 JWT (서명 검증 없이 payload만 의미 있음) */
const fakeJwt = (payload: object) =>
  ["e30", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig"].join(".");

describe("환경변수 검증", () => {
  it("아무 값이 없으면 로컬·테스트 결제 모드 기본값으로 통과한다", () => {
    const r = parseEnv({});
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.env.NEXT_PUBLIC_APP_ENV).toBe("local");
      expect(r.env.NEXT_PUBLIC_PAYMENT_MODE).toBe("test");
    }
  });

  it("실결제(live) 모드는 거부한다", () => {
    const errors = errorsOf({ NEXT_PUBLIC_PAYMENT_MODE: "live" });
    expect(errors.join()).toContain("실결제(live) 모드는 아직 허용되지 않습니다");
  });

  it("테스트 모드에서 토스 운영 키(live_)를 거부한다", () => {
    const errors = errorsOf({
      NEXT_PUBLIC_TOSS_CLIENT_KEY: "live_ck_abc",
      TOSS_SECRET_KEY: "live_sk_abc",
    });
    expect(errors).toHaveLength(2);
  });

  it("토스 테스트 키(test_)는 허용한다", () => {
    expect(
      parseEnv({ NEXT_PUBLIC_TOSS_CLIENT_KEY: "test_ck_abc", TOSS_SECRET_KEY: "test_sk_abc" }).ok,
    ).toBe(true);
  });

  it("비밀값 이름에 NEXT_PUBLIC_ 접두사가 붙으면 거부한다", () => {
    expect(errorsOf({ NEXT_PUBLIC_SUPABASE_SECRET_KEY: "x" }).join()).toContain("브라우저에 노출");
    expect(errorsOf({ NEXT_PUBLIC_TOSS_SECRET_KEY: "x" })).not.toHaveLength(0);
    expect(errorsOf({ NEXT_PUBLIC_SERVICE_ROLE: "x" })).not.toHaveLength(0);
  });

  it("공개 키 자리에 Supabase 비밀키가 들어가면 거부한다", () => {
    expect(
      errorsOf({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_abc" }),
    ).not.toHaveLength(0);
    expect(
      errorsOf({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: fakeJwt({ role: "service_role" }) }),
    ).not.toHaveLength(0);
  });

  it("공개 키(publishable/anon)는 허용한다", () => {
    expect(parseEnv({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc" }).ok).toBe(true);
    expect(parseEnv({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: fakeJwt({ role: "anon" }) }).ok).toBe(
      true,
    );
  });

  it("Vercel 운영(Production) 배포는 승인 전까지 거부, Preview는 허용", () => {
    expect(errorsOf({ VERCEL_ENV: "production" }).join()).toContain("운영(Production) 배포");
    expect(parseEnv({ VERCEL_ENV: "preview" }).ok).toBe(true);
  });

  it("스테이징·운영은 Supabase 연결·서버 비밀키 필수, 사이트 주소는 운영만 필수", () => {
    expect(errorsOf({ NEXT_PUBLIC_APP_ENV: "production" })).toHaveLength(4);
    expect(errorsOf({ NEXT_PUBLIC_APP_ENV: "staging" })).toHaveLength(3); // 스테이징은 사이트 주소 선택
    expect(
      parseEnv({
        NEXT_PUBLIC_APP_ENV: "staging",
        NEXT_PUBLIC_SUPABASE_URL: "https://jgfjsvwlhfqommszeiqk.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
        SUPABASE_SECRET_KEY: "sb_secret_x",
      }).ok,
    ).toBe(true);
  });

  it("서버 비밀키 자리에 공개 키를 넣으면 거부한다", () => {
    expect(errorsOf({ SUPABASE_SECRET_KEY: "sb_publishable_abc" }).join()).toContain("SUPABASE_SECRET_KEY");
  });

  it("알 수 없는 환경 이름과 잘못된 URL을 거부한다", () => {
    expect(errorsOf({ NEXT_PUBLIC_APP_ENV: "prod" })).not.toHaveLength(0);
    expect(errorsOf({ NEXT_PUBLIC_SUPABASE_URL: "not-a-url" })).not.toHaveLength(0);
  });

  it("빈 문자열은 설정되지 않은 것으로 본다", () => {
    expect(parseEnv({ NEXT_PUBLIC_SUPABASE_URL: "", TOSS_SECRET_KEY: "" }).ok).toBe(true);
  });

  it("assertValidEnv는 모든 오류를 모아 예외를 던진다", () => {
    expect(() =>
      assertValidEnv({ NEXT_PUBLIC_PAYMENT_MODE: "live", NEXT_PUBLIC_TOSS_SECRET: "x" }),
    ).toThrow(/환경변수 설정에 문제가 있습니다/);
  });

  it("V3: 오류 메시지에는 변수 이름만 있고 값은 들어가지 않는다", () => {
    const secretish = "sb_secret_SHOULD_NOT_APPEAR_1234";
    const r = parseEnv({
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secretish,
      NEXT_PUBLIC_SUPABASE_SECRET_KEY: secretish,
      TOSS_SECRET_KEY: "live_sk_SHOULD_NOT_APPEAR",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const text = r.errors.join("\n");
      expect(text).not.toContain(secretish);
      expect(text).not.toContain("live_sk_SHOULD_NOT_APPEAR");
    }
  });

  it("연결 상태 요약에는 설정 여부만 있고 값은 없다", () => {
    const r = parseEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const status = integrationStatus(r.env);
      expect(status).toEqual({ supabase: true, supabaseServer: false, tossPayments: false });
      expect(JSON.stringify(status)).not.toContain("sb_publishable_abc");
    }
  });

  it("운영 DB 주소는 승인된 운영 배포에서만 받고, 미리보기와 내 컴퓨터에서는 빌드를 막는다", () => {
    const db = { NEXT_PUBLIC_SUPABASE_URL: "https://ogjeexbjjxtlrcyhljwt.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc", SUPABASE_SECRET_KEY: "sb_secret_abc", NEXT_PUBLIC_SITE_URL: "https://test.local" };
    const live = { ...db, NEXT_PUBLIC_APP_ENV: "production", ALLOW_PRODUCTION_DEPLOY: "approved", VERCEL_ENV: "production" };
    expect(parseEnv(live).ok).toBe(true);
    for (const bad of [db, { ...db, NEXT_PUBLIC_APP_ENV: "staging", VERCEL_ENV: "preview" }, { ...live, VERCEL_ENV: "preview" }, { ...live, ALLOW_PRODUCTION_DEPLOY: undefined, VERCEL_ENV: undefined }]) {
      expect(errorsOf(bad).join()).toContain("시험용 DB만");
    }
    expect(errorsOf({ ...db, NEXT_PUBLIC_SUPABASE_URL: "https://jgfjsvwlhfqommszeiqk.supabase.co", NEXT_PUBLIC_APP_ENV: "staging", VERCEL_ENV: "preview" })).toEqual([]);
  });

  it("미리보기에는 시험용 DB만 연결된다: 운영 주소를 바꿔 적거나 다른 도메인·키를 써도 막는다", () => {
    const live = "ogjeexbjjxtlrcyhljwt", test = "https://jgfjsvwlhfqommszeiqk.supabase.co";
    const base = { NEXT_PUBLIC_APP_ENV: "staging", VERCEL: "1", VERCEL_ENV: "preview", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", SUPABASE_SECRET_KEY: "sb_secret_x" };
    const approved = { NEXT_PUBLIC_APP_ENV: "production", ALLOW_PRODUCTION_DEPLOY: "approved", NEXT_PUBLIC_SITE_URL: "https://test.local" };
    const key = (ref: string) => `e30.${Buffer.from(JSON.stringify({ ref, role: "service_role" })).toString("base64url")}.s`;
    for (const ok of [test, `${test}/`, ` ${test} `, test.toUpperCase().replace("HTTPS", "https")]) expect(errorsOf({ ...base, NEXT_PUBLIC_SUPABASE_URL: ok })).toEqual([]);
    for (const bad of [`https://${live}.supabase.co`, `https://${live.toUpperCase()}.SUPABASE.CO`, `https://%6fgjeexbjjxtlrcyhljwt.supabase.co`, `https://${live}.supabase.co.`, `https://${live}.supabase.co:443/`, `https://${live}.storage.supabase.co`, `https://ｏgjeexbjjxtlrcyhljwt.supabase.co`, "https://db.example.com", "https://roundi.kr", `${test}.example.com`, `${test}@${live}.supabase.co`, `${test.replace("https://", "https://a:b@")}`, `https://${live}.supabase.co/?x=${test}`, `https://${live}.supabase.co/#${test}`, `${test}:8443`, test.replace("https", "http"), "http://127.0.0.1:54321", "http://localhost:54321"]) {
      for (const extra of [{}, approved, { ...approved, VERCEL_ENV: undefined }, { VERCEL_ENV: "development" }, { SITE_MODE: "coming_soon" }]) expect(errorsOf({ ...base, NEXT_PUBLIC_SUPABASE_URL: bad, ...extra }).join(), bad).toContain("시험용 DB만");
    }
    for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) expect(errorsOf({ ...base, NEXT_PUBLIC_SUPABASE_URL: test, [name]: key(live) }).join()).toContain("시험용 DB의 키가 아닙니다");
    expect(errorsOf({ ...base, NEXT_PUBLIC_SUPABASE_URL: test, SUPABASE_SECRET_KEY: key("jgfjsvwlhfqommszeiqk") })).toEqual([]);
    for (const own of ["http://127.0.0.1:54321", "http://localhost:54321"]) expect(errorsOf({ NEXT_PUBLIC_SUPABASE_URL: own })).toEqual([]);
  });

  it("운영이 아닌 곳에서는 시험 주소를 정해야 메일 키를 쓸 수 있다", () => {
    expect(errorsOf({ EMAIL_API_KEY: "k" }).join()).toContain("EMAIL_TEST_TO");
    expect(parseEnv({ EMAIL_API_KEY: "k", EMAIL_TEST_TO: "me@test.local" }).ok).toBe(true);
    for (const v of ["0", "-1", "abc"]) expect(parseEnv({ EMAIL_DAILY_CAP: v }).ok).toBe(false);
    const r = parseEnv({ EMAIL_DAILY_CAP: "80" });
    expect(r.ok && r.env.EMAIL_DAILY_CAP).toBe(80);
  });
});
