import { timingSafeEqual } from "node:crypto";

import type { NextRequest } from "next/server";

import { displayName } from "@/config/brand";
import { assertValidEnv } from "@/config/env";
import { drainEmails, emailConfig } from "@/lib/notify/email";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * 알림 메일 대기줄 처리. 예약 작업이 비밀값과 함께 부른다.
 * 비밀값이 없거나 틀리면 주소가 없는 것처럼 답하고, 메일 설정이 없으면 아무것도 보내지 않는다.
 */
export async function POST(request: NextRequest) {
  const env = assertValidEnv(process.env);
  const given = request.headers.get("authorization") ?? "";
  if (!env.NOTIFY_SECRET || !same(Buffer.from(given).toString("base64"), Buffer.from(`Bearer ${env.NOTIFY_SECRET}`).toString("base64"))) {
    return Response.json({ error: "not_found" }, { status: 404, ...NO_STORE });
  }
  const config = emailConfig(env, displayName());
  if (!config) return Response.json({ off: true }, NO_STORE);
  const db = createSupabaseServiceClient();
  try {
    const count = await drainEmails(config, {
      claim: async (limit, cap) => {
        const { data, error } = await db.rpc("claim_notification_emails", { p_limit: limit, p_daily_cap: cap });
        if (error) throw new Error(`claim ${error.code}`);
        return data ?? [];
      },
      finish: async (id, o) => {
        const { error } = await db.rpc("finish_notification_email", { p_id: id, p_result: o.result, p_provider_id: o.providerId ?? null, p_error: o.error ?? null });
        if (error) console.error("notification email finish failed", error.code);
      },
    });
    return Response.json(count, NO_STORE);
  } catch (e) {
    console.error("notification email run failed", e instanceof Error ? e.message : "unknown");
    return Response.json({ error: "failed" }, { status: 500, ...NO_STORE });
  }
}
