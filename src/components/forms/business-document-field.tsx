"use client";

import { useState } from "react";

import {
  BUSINESS_DOC_BUCKET,
  BUSINESS_DOC_EXT,
  BUSINESS_DOC_MAX_BYTES,
  BUSINESS_DOC_TYPES,
} from "@/lib/business/business-number";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * 사업자등록증 올리기: 고르면 바로 비공개 저장소의 본인 폴더(사용자id/)에 올리고,
 * 폼의 저장·제출 버튼을 눌러야 반영돼요. 다른 사람 폴더에는 올릴 수 없고(DB 정책), 주소는 화면에 나가지 않아요.
 */
export function BusinessDocumentField({ userId, initialPath, error }: { userId: string; initialPath: string; error?: string }) {
  const [path, setPath] = useState(initialPath);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProblem(null);
    if (!(BUSINESS_DOC_TYPES as readonly string[]).includes(file.type)) return setProblem("PDF, JPG, PNG 파일만 올릴 수 있어요.");
    if (file.size > BUSINESS_DOC_MAX_BYTES) return setProblem("파일은 10MB 이하만 올릴 수 있어요.");
    setBusy(true);
    const next = `${userId}/biz-${Date.now()}.${BUSINESS_DOC_EXT[file.type]}`;
    const { error: upErr } = await createSupabaseBrowserClient().storage
      .from(BUSINESS_DOC_BUCKET)
      .upload(next, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (upErr) return setProblem("파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.");
    setPath(next);
    setName(file.name);
  }

  return (
    <div className="flex flex-col gap-2" data-testid="business-document-field">
      <span className="text-sm font-medium">사업자등록증 파일</span>
      <label className="inline-flex h-10 w-fit cursor-pointer items-center rounded-[2px] border border-current/40 px-4 text-sm hover:border-current">
        {busy ? "올리는 중…" : path ? "다른 파일로 바꾸기" : "파일 올리기"}
        <input type="file" accept={BUSINESS_DOC_TYPES.join(",")} className="sr-only" onChange={onFile} disabled={busy} data-testid="business-document-input" />
      </label>
      {path && (
        <p className="text-xs text-muted-foreground" data-testid="business-document-status">
          올린 파일: {name ?? "이전에 올린 파일"} (저장·제출을 눌러야 반영돼요)
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        PDF·JPG·PNG, 10MB 이하. 주민등록번호가 보이면 가려서 올려 주세요. 심사 외에는 쓰지 않고, 운영팀 관리자만 볼 수 있어요.
      </p>
      {(problem || error) && <p className="text-sm text-destructive" role="alert">{problem ?? error}</p>}
      <input type="hidden" name="documentPath" value={path} />
    </div>
  );
}
