"use client";

import { useState } from "react";

import { stripMetadata } from "@/components/forms/image-upload-field";
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "@/lib/storage/images";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

import { addWorkPhotosAction } from "./actions";

const AT_ONCE = 10;

/** 작업 사진 올리기: 고르면 바로 올라가고 포트폴리오에 더해진다. 촬영 위치 같은 숨은 정보는 지우고 올린다 */
export function WorkPhotoUpload({ userId, room }: { userId: string; room: number }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setBusy(true);
    setNote(null);
    const max = Math.min(room, AT_ONCE), stamp = Date.now(), paths: string[] = [];
    const storage = createSupabaseBrowserClient().storage.from("product-photos");
    for (const [i, file] of files.slice(0, max).entries()) {
      if (!(IMAGE_TYPES as readonly string[]).includes(file.type) || file.size > IMAGE_MAX_BYTES) continue;
      try {
        const clean = await stripMetadata(file);
        const path = `${userId}/work-${stamp}-${i}.${clean.type === "image/png" ? "png" : clean.type === "image/webp" ? "webp" : "jpg"}`;
        const { error } = await storage.upload(path, clean, { contentType: clean.type, upsert: false });
        if (!error) paths.push(path);
      } catch { /* 처리하지 못한 사진은 아래에서 장수로 알려 준다 */ }
    }
    let added = 0, message: string | undefined;
    if (paths.length > 0) {
      try {
        ({ added, message } = await addWorkPhotosAction(paths));
      } catch {
        message = "연결이 끊겨 저장을 확인하지 못했어요. 새로고침해 주세요.";
      }
    }
    const missed = files.length - added;
    setNote(missed === 0 ? { bad: false, text: `사진 ${added}장을 올렸어요.` } : { bad: true, text: message ?? `${added}장을 올렸고 ${missed}장은 올리지 못했어요. jpg, png, webp 5MB 이하 사진을 한 번에 ${max}장까지 올릴 수 있어요.` });
    setBusy(false);
  }

  return (
    <div className="mt-4">
      {room > 0 ? (
        <label className={`flex min-h-[54px] items-center justify-center border border-foreground text-[16px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${busy ? "opacity-60" : "cursor-pointer"}`}>
          {busy ? "올리는 중…" : "작업 사진 올리기"}
          <input type="file" accept={IMAGE_TYPES.join(",")} multiple className="sr-only" onChange={onFiles} disabled={busy} data-testid="work-photo-input" />
        </label>
      ) : <p className="text-[15px] text-muted-foreground">작품을 40개까지 올렸어요. 더 올리려면 지금 있는 작품을 지워 주세요.</p>}
      <p className="mt-2 text-[13px] text-muted-foreground">직접 작업한 사진만 올려 주세요. 사진 속 분들의 동의도 필요해요.</p>
      {note && <p role={note.bad ? "alert" : "status"} className={`mt-2 text-[14px] ${note.bad ? "text-destructive" : ""}`} data-testid="work-photo-note">{note.text}</p>}
    </div>
  );
}
