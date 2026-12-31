/** 공개 사진 저장소(Supabase Storage) 공통 규칙 */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** 저장 위치(사용자id/파일명) → 공개 주소. 없으면 null */
export function publicImageUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

const PHOTO_BUCKET = "product-photos";

/** 메이트가 올린 작업 사진의 저장용 주소. DB는 https 주소만 받는다 */
export function workPhotoUrl(path: string): string | null {
  return publicImageUrl(PHOTO_BUCKET, path)?.replace(/^http:/, "https:") ?? null;
}

/** 우리 저장소에 올린 작업 사진이면 저장 위치, 바깥 링크면 null */
export function workPhotoPath(url: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !base) return null;
  try {
    const at = new URL(url), prefix = `/storage/v1/object/public/${PHOTO_BUCKET}/`;
    return at.host === new URL(base).host && at.pathname.startsWith(prefix) ? decodeURIComponent(at.pathname.slice(prefix.length)) || null : null;
  } catch {
    return null;
  }
}
