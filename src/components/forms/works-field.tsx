"use client";

import { useState } from "react";

import { stripMetadata } from "@/components/forms/image-upload-field";
import { IMAGE_MAX_BYTES, IMAGE_TYPES, PHOTO_BUCKET, VIDEO_BUCKET, VIDEO_MAX_BYTES, VIDEO_TYPES, WORK_PHOTOS_MAX, WORK_VIDEOS_MAX, workFile, workUrl } from "@/lib/storage/images";
import { stripVideoPlace } from "@/lib/storage/video";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const has = (list: readonly string[], type: string) => list.includes(type);

/** 한 개 올리기. 촬영 위치를 지우고, 큰 사진은 줄여서 본인 폴더에 올린다. 못 올리면 이유를 돌려준다 */
async function upload(file: File, userId: string): Promise<{ url: string } | { why: string }> {
  if (file.type.startsWith("audio/") || /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(file.name)) return { why: "노래 파일은 올릴 수 없습니다. 노래하는 영상을 올려 주세요." };
  const video = has(VIDEO_TYPES, file.type);
  if (!video && !has(IMAGE_TYPES, file.type)) return { why: "사진은 jpg, png, webp, 영상은 mp4, mov만 올릴 수 있습니다." };
  if (video && file.size > VIDEO_MAX_BYTES) return { why: `영상이 50MB보다 큽니다 (지금 ${Math.ceil(file.size / 1024 / 1024)}MB). 잘 나온 부분만 짧게 잘라 올려 주세요.` };
  try {
    const clean = video ? await stripVideoPlace(file) : await stripMetadata(file);
    if (!video && clean.size > IMAGE_MAX_BYTES) return { why: "사진이 너무 큽니다. 다른 사진을 골라 주세요." };
    const ext = { "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov" }[clean.type] ?? "jpg";
    const bucket = video ? VIDEO_BUCKET : PHOTO_BUCKET, path = `${userId}/work-${crypto.randomUUID()}.${ext}`;
    const { error } = await createSupabaseBrowserClient().storage.from(bucket).upload(path, clean, { contentType: clean.type, upsert: false });
    const url = workUrl(bucket, path);
    return error || !url ? { why: "올리지 못했습니다. 인터넷 연결을 확인하고 다시 올려 주세요." } : { url };
  } catch {
    return { why: video ? "이 영상은 읽을 수 없습니다. 다른 영상을 골라 주세요." : "이 사진은 읽을 수 없습니다. 다른 사진을 골라 주세요." };
  }
}

/** 작업 사진·영상: 휴대폰에서 바로 골라 올린다. 첫 사진이 대표 사진이 된다. 저장된 것(saved)이 아니면 뺄 때 파일도 지운다 */
export function WorksField({ userId, initial, saved, error, onBusy, ask }: { userId: string; initial: string[]; saved: string[]; error?: string; onBusy: (busy: boolean) => void; /** 직군에 맞춘 안내 */ ask?: string }) {
  const [urls, setUrls] = useState(initial);
  const [now, setNow] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setProblem(null);
    onBusy(true);
    const videos = urls.filter((u) => workFile(u)?.video).length;
    const room = { photo: WORK_PHOTOS_MAX - (urls.length - videos), video: WORK_VIDEOS_MAX - videos };
    let why: string | null = null;
    for (const [i, file] of files.entries()) {
      const kind = file.type.startsWith("video/") ? "video" : "photo";
      if (room[kind] <= 0) { why ??= `사진은 ${WORK_PHOTOS_MAX}장, 영상은 ${WORK_VIDEOS_MAX}개까지 올릴 수 있습니다.`; continue; }
      setNow(`${files.length > 1 ? `${files.length}개 중 ${i + 1}번째 ` : ""}${kind === "video" ? "영상 올리는 중…" : "사진 올리는 중…"}`);
      const r = await upload(file, userId);
      if ("why" in r) { why ??= r.why; continue; }
      room[kind]--;
      setUrls((prev) => [...prev, r.url]);
    }
    setProblem(why);
    setNow(null);
    onBusy(false);
  }

  function remove(url: string) {
    setUrls((prev) => prev.filter((u) => u !== url));
    const f = workFile(url);
    if (f && !saved.includes(url)) void createSupabaseBrowserClient().storage.from(f.bucket).remove([f.path]);
  }

  const first = urls.find((u) => !workFile(u)?.video);
  return (
    <div className="flex flex-col gap-3" data-testid="works-field">
      <span className="text-sm font-medium">작업 사진·영상</span>
      {urls.length > 0 && (
        <ul className="grid grid-cols-3 gap-2" data-testid="works-list">
          {urls.map((u, i) => {
            const f = workFile(u);
            return f && (
              <li key={u} className="flex flex-col gap-1.5">
                <span className="relative block aspect-square overflow-hidden rounded-xl bg-muted">
                  {f.video ? <video src={`${f.src}#t=0.1`} muted playsInline preload="metadata" aria-label="올린 영상" className="size-full object-cover object-top" />
                    // eslint-disable-next-line @next/next/no-img-element -- 방금 올린 사진 미리보기
                    : <img src={f.src} alt={`올린 사진 ${i + 1}`} className="size-full object-cover object-top" />}
                  {(f.video || u === first) && <span className="absolute top-1.5 left-1.5 rounded-md bg-white px-1.5 py-0.5 text-[14px]">{f.video ? "영상" : "대표"}</span>}
                </span>
                <button type="button" className="btn btn-red px-2!" onClick={() => remove(u)} disabled={now !== null} aria-label={`${f.video ? "영상" : `사진 ${i + 1}`} 빼기`}>빼기</button>
              </li>
            );
          })}
        </ul>
      )}
      <label className="btn w-full" aria-busy={now !== null}>
        <span role="status">{now ?? (urls.length > 0 ? "더 올리기" : "사진·영상 올리기")}</span>
        <input type="file" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")} multiple className="sr-only" onChange={onFiles} disabled={now !== null} data-testid="works-input" />
      </label>
      {ask && <p className="text-[16px] break-keep" data-testid="works-ask">{ask}</p>}
      <p className="text-xs text-muted-foreground">직접 작업한 사진 {WORK_PHOTOS_MAX}장, 영상 {WORK_VIDEOS_MAX}개(하나에 50MB)까지. 사진 속 분들의 동의도 받아 주세요. 첫 사진이 대표 사진이 됩니다.</p>
      {(problem || error) && <p className="text-sm text-destructive" role="alert" data-testid="works-error">{problem ?? error}</p>}
      <input type="hidden" name="works" value={urls.join(",")} />
    </div>
  );
}
