import type { NextRequest } from "next/server";

import { assertValidEnv } from "@/config/env";
import { readEvent, verifyEvent } from "@/lib/notify/email-events";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/**
 * 메일 발송 서비스가 알려 주는 결과(도착, 반송, 스팸 신고). 비밀값을 정하지 않으면 주소가 없는 것처럼 답한다.
 * 저장하지 못하면 500으로 답해 서비스가 다시 보내게 한다. 기록에는 주소를 남기지 않는다.
 */
export async function POST(request: NextRequest) {
  const secret = assertValidEnv(process.env).EMAIL_WEBHOOK_SECRET;
  const body = secret ? await request.text() : "";
  const h = request.headers;
  if (!secret || body.length > 100_000 || !verifyEvent({ id: h.get("svix-id"), time: h.get("svix-timestamp"), signature: h.get("svix-signature") }, body, secret)) {
    return Response.json({ error: "not_found" }, { status: 404, ...NO_STORE });
  }
  const e = readEvent(body);
  if (!e) return Response.json({ ignored: true }, NO_STORE);
  const { error } = await createSupabaseServiceClient().rpc("record_email_event", { p_provider_id: e.providerId, p_type: e.type, p_address: e.address });
  if (error) {
    console.error("email event failed", error.code);
    return Response.json({ error: "failed" }, { status: 500, ...NO_STORE });
  }
  return Response.json({ ok: true }, NO_STORE);
}
