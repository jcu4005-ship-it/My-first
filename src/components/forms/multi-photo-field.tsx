"use client";

import { useEffect, useState } from "react";

import { stripMetadata } from "@/components/forms/image-upload-field";
import { IMAGE_MAX_BYTES, IMAGE_TYPES, publicImageUrl } from "@/lib/storage/images";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Photo = { path: string; alt: string };

/**
 * 상품 사진 여러 장 올리기: 고르면 바로 본인 폴더(사용자id/)에 올리고, 폼의 저장·심사 요청 버튼을 눌러야 반영됩니다.
 * 첫 번째 사진이 대표 사진입니다. 촬영 위치 같은 숨은 정보는 지운 뒤 올립니다.
 */
export function MultiPhotoField({
  bucket,
  userId,
  initial,
  max,
  error,
  onPhotos,
}: {
  /** 사진이 바뀔 때마다 알린다 (미리보기용) */
  onPhotos?: (photos: Photo[]) => void;
  bucket: string;
  userId: string;
  initial: Photo[];
  max: number;
  error?: string;
}) {
  const [photos, setPhotos] = useState<Photo[]>(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => onPhotos?.(photos), [photos, onPhotos]);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setProblem(null);
    const room = max - photos.length;
    if (room <= 0) return setProblem(`사진은 최대 ${max}장까지 올릴 수 있습니다.`);
    setBusy(true);
    const added: Photo[] = [];
    let failed = false;
    for (const file of files.slice(0, room)) {
      if (!(IMAGE_TYPES as readonly string[]).includes(file.type) || file.size > IMAGE_MAX_BYTES) {
        failed = true;
        continue;
      }
      try {
        const clean = await stripMetadata(file);
        const ext = clean.type === "image/png" ? "png" : clean.type === "image/webp" ? "webp" : "jpg";
        const path = `${userId}/product-${Date.now()}-${added.length}.${ext}`;
        const { error: upErr } = await createSupabaseBrowserClient().storage.from(bucket).upload(path, clean, { contentType: clean.type, upsert: false });
        if (upErr) failed = true;
        else added.push({ path, alt: "" });
      } catch {
        failed = true;
      }
    }
    setPhotos((prev) => [...prev, ...added]);
    setBusy(false);
    if (failed) setProblem("일부 사진을 올리지 못했습니다. jpg, png, webp 5MB 이하 사진만 올릴 수 있습니다.");
    else if (files.length > room) setProblem(`사진은 최대 ${max}장까지라 일부만 올렸습니다.`);
  }

  const move = (i: number, to: number) =>
    setPhotos((prev) => {
      const next = [...prev];
      const [item] = next.splice(i, 1);
      next.splice(to, 0, item);
      return next;
    });

  return (
    <div className="flex flex-col gap-3" data-testid="product-photos-field">
      <span className="text-sm font-medium">상품 사진 ({photos.length}/{max})</span>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="product-photos-list">
        {photos.map((p, i) => {
          const url = publicImageUrl(bucket, p.path);
          return (
            <li key={p.path} className="flex flex-col gap-1" data-testid="product-photo-item">
              <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                {url && (
                  // eslint-disable-next-line @next/next/no-img-element -- 방금 올린 사진 미리보기
                  <img src={url} alt={p.alt || `상품 사진 ${i + 1}`} className="absolute inset-0 size-full object-cover object-top" />
                )}
                {i === 0 && <span className="absolute left-1 top-1 bg-background px-1.5 py-0.5 text-xs">대표</span>}
              </div>
              <input type="hidden" name={`photoPath_${i}`} value={p.path} />
              <input
                name={`photoAlt_${i}`}
                value={p.alt}
                maxLength={100}
                placeholder="사진 설명 (선택)"
                aria-label={`사진 ${i + 1} 설명`}
                onChange={(e) => setPhotos((prev) => prev.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))}
                className="h-11 w-full min-w-0 rounded-xl border border-border bg-white px-2 text-xs"
              />
              <div className="flex flex-col gap-2">
                {i > 0 && (
                  <button type="button" className="btn" onClick={() => move(i, i - 1)}>앞으로 옮기기</button>
                )}
                <button type="button" className="btn btn-red" onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))} data-testid="product-photo-remove">사진 빼기</button>
              </div>
            </li>
          );
        })}
      </ul>
      {photos.length < max && (
        <label className="btn self-start" aria-busy={busy}>
          {busy ? "올리는 중…" : "사진 추가하기"}
          <input type="file" accept={IMAGE_TYPES.join(",")} multiple className="sr-only" onChange={onFiles} disabled={busy} data-testid="product-photos-input" />
        </label>
      )}
      <p className="text-xs text-muted-foreground">jpg, png, webp · 한 장당 5MB 이하 · 첫 번째 사진이 대표 사진입니다.</p>
      {(problem || error) && <p className="text-sm text-destructive" role="alert" data-testid="product-photos-error">{problem ?? error}</p>}
    </div>
  );
}
