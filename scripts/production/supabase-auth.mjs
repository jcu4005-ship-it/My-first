#!/usr/bin/env node
/**
 * 운영 Supabase 로그인 설정을 코드 기준으로 맞춥니다. (스테이징과 같은 규칙, 사이트 주소만 운영 주소)
 *  - 기본은 "미리보기": 현재 값과 바뀔 값만 비교해 출력합니다 (APPLY=yes 일 때만 실제 변경).
 *  - 가입 허용(초대제는 DB가 막음), 이메일 인증 필수, 익명 로그인·수동 연결 끔, 비밀번호 10자+영문·숫자, 2단계 인증(TOTP)

 *  - 메일 문구(가입 인증·비밀번호 재설정): supabase/templates 의 token_hash 링크 방식
 *  - 사이트 주소·리디렉트 주소 = PRODUCTION_SITE_URL (기본 https://roundi.kr)
 * 출력하는 것은 아래 목록의 설정 키와 값뿐입니다. 메일 비밀번호 등 다른 값은 읽어도 출력하지 않습니다.
 */
import { readFileSync } from "node:fs";
import { api, need } from "../staging/lib.mjs";

const token = need("SUPABASE_ACCESS_TOKEN");
const ref = need("PROJECT_REF");
const siteUrl = (process.env.PRODUCTION_SITE_URL || "https://roundi.kr").replace(/\/$/, "");
const apply = process.env.APPLY === "yes";

if (!/^https:\/\/[a-z0-9.-]+$/.test(siteUrl)) {
  console.error("::error::PRODUCTION_SITE_URL 은 https 주소여야 합니다");
  process.exit(2);
}

const desired = {
  disable_signup: false,
  external_email_enabled: true,
  mailer_autoconfirm: false,
  external_anonymous_users_enabled: false,
  security_manual_linking_enabled: false,
  security_update_password_require_reauthentication: true,
  password_min_length: 10,
  password_required_characters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789",
  mfa_totp_enroll_enabled: true,
  mfa_totp_verify_enabled: true,
  site_url: siteUrl,
  uri_allow_list: `${siteUrl}/**`,
};

// 메일 문구: 어느 브라우저·메일 앱에서 열어도 되는 링크(token_hash) 방식 (supabase/templates 와 같은 파일, 스테이징과 동일)
const tpl = (name) => readFileSync(new URL(`../../supabase/templates/${name}.html`, import.meta.url), "utf8").trim();
Object.assign(desired, {
  mailer_subjects_confirmation: "이메일 주소를 인증해 주세요",
  mailer_templates_confirmation_content: tpl("confirmation"),
  mailer_subjects_recovery: "비밀번호 재설정 안내",
  mailer_templates_recovery_content: tpl("recovery"),
});
const show = (v) => { const t = JSON.stringify(v) ?? "null"; return t.length > 90 ? `${t.slice(0, 90)}…(${t.length}자)` : t; };

const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const current = await api(url, { token });

let changes = 0;
for (const [k, v] of Object.entries(desired)) {
  const cur = current?.[k];
  const same = typeof v === "string" && typeof cur === "string" ? cur.trim() === v.trim() : cur === v;
  if (!same) changes += 1;
  console.log(`${same ? "  같음" : "→ 변경"}  ${k}: ${show(cur)} → ${show(v)}`);
}

if (!apply) {
  console.log(`\n미리보기 끝: 바뀔 설정 ${changes}개 (실제 변경하지 않음)`);
  process.exit(0);
}
if (changes === 0) {
  console.log("\n이미 같은 설정입니다. 변경하지 않습니다.");
  process.exit(0);
}
await api(url, { token, method: "PATCH", body: desired });
console.log(`\n로그인 설정 적용 완료 (사이트 주소: ${siteUrl})`);
