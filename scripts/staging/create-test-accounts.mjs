#!/usr/bin/env node
/**
 * 스테이징 전용: 대표가 직접 써 볼 "소비자용 1개 + 호스트용 1개" 확인 계정을 만듭니다.
 * - 이메일 인증 완료 상태, 이미 있으면 비밀번호만 새로 설정(여러 번 실행해도 안전)
 * - 호스트 계정은 승인된 호스트(host_profiles approved + host 역할). 관리자 권한은 주지 않음
 * - 비밀번호·키는 출력하지 않음
 */
import { createClient } from "@supabase/supabase-js";
import { need } from "./lib.mjs";

const url = need("STAGING_SUPABASE_URL");
const secret = need("STAGING_SUPABASE_SECRET_KEY");
const password = need("TEST_ACCOUNT_PASSWORD");
if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error("::error::비밀번호는 10자 이상, 영문과 숫자를 포함해야 합니다");
  process.exit(2);
}
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUser(email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function ensure(email, nickname) {
  // 먼저 새로 만들어 보고, 이미 있으면 그때만 찾아서 비밀번호를 새로 설정 (목록 조회는 스테이징 DB에서 오류가 나서 최소화)
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nickname, consents: { terms_version: "test", privacy_version: "test", age_14_plus: true, marketing: false } },
  });
  if (!error && data.user) return data.user.id;
  if (!/already|registered|exists/i.test(error?.message ?? "")) throw error ?? new Error("createUser failed");
  const existing = await findUser(email);
  if (!existing) throw new Error(`이미 있는 계정을 찾지 못했습니다: ${email}`);
  const { error: upd } = await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
  if (upd) throw upd;
  return existing.id;
}

const consumerId = await ensure("roundi-consumer@example.com", "체험 참가자");
const hostId = await ensure("roundi-host@example.com", "체험 호스트");

const { error: hp } = await admin
  .from("host_profiles")
  .upsert({ user_id: hostId, display_name: "체험 호스트", headline: "대표 확인용 체험 호스트입니다", status: "approved" }, { onConflict: "user_id" });
if (hp) throw new Error(`호스트 준비 실패: ${hp.message}`);
const { error: rr } = await admin.from("user_roles").upsert({ user_id: hostId, role: "host" }, { onConflict: "user_id,role" });
if (rr) throw new Error(`역할 부여 실패: ${rr.message}`);

console.log("확인 계정 준비 완료: roundi-consumer@example.com (소비자), roundi-host@example.com (호스트)");
void consumerId;
