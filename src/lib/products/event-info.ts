import { formValue } from "@/lib/forms";

/** 시간·지역·장소 칸을 DB로 보낼 값으로. 비어 있거나 모양이 다르면 "아직 미정"(null), 지역이 목록에 있는지는 DB가 다시 확인한다 */
export function eventInfo(formData: FormData): { p_start: string | null; p_region: string | null; p_venue: string | null } {
  const start = formValue(formData, "start");
  return { p_start: /^([01]\d|2[0-3]):[0-5]\d$/.test(start) ? start : null, p_region: formValue(formData, "region") || null, p_venue: formValue(formData, "venue").trim().slice(0, 200) || null };
}
