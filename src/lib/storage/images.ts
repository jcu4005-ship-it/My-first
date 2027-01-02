/** 공개 사진·영상 저장소(Supabase Storage) 공통 규칙 */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024; // 저장소 mate-videos 의 한도와 같다
export const VIDEO_TYPES = ["video/mp4", "video/quicktime"] as const;
/** 입점 지원서에 올리는 개수 (DB 함수도 같은 규칙으로 확인) */
export const WORK_PHOTOS_MAX = 10;
export const WORK_VIDEOS_MAX = 3;

/** 저장 위치(사용자id/파일명) → 공개 주소. 없으면 null */
export function publicImageUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export const PHOTO_BUCKET = "product-photos";
export const VIDEO_BUCKET = "mate-videos";

/** 메이트가 올린 작업 사진·영상의 저장용 주소. DB는 https 주소만 받는다 */
export function workUrl(bucket: string, path: string): string | null {
  return publicImageUrl(bucket, path)?.replace(/^http:/, "https:") ?? null;
}

export type WorkFile = { bucket: string; path: string; video: boolean; src: string };
/** 우리 저장소에 올린 작업 사진·영상이면 그 위치, 바깥 링크면 null */
export function workFile(url: string | null | undefined): WorkFile | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !base) return null;
  try {
    const at = new URL(url);
    if (at.host !== new URL(base).host) return null;
    const bucket = [PHOTO_BUCKET, VIDEO_BUCKET].find((b) => at.pathname.startsWith(`/storage/v1/object/public/${b}/`));
    const path = bucket && decodeURIComponent(at.pathname.slice(`/storage/v1/object/public/${bucket}/`.length));
    return bucket && path ? { bucket, path, video: bucket === VIDEO_BUCKET, src: publicImageUrl(bucket, path)! } : null;
  } catch {
    return null;
  }
}

/** 우리 저장소에 올린 작업 사진이면 저장 위치, 영상이나 바깥 링크면 null */
export function workPhotoPath(url: string | null | undefined): string | null {
  const f = workFile(url);
  return f && !f.video ? f.path : null;
}
