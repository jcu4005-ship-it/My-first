/** 영상 안에 적힌 촬영 위치(예: +37.5665+126.9780/). 숫자만 0으로 바꿔 길이를 지킨다 */
const PLACE = /[+-]\d{2,6}(?:\.\d+)?[+-]\d{3,7}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?\//g;

/**
 * 개인정보 보호: 휴대폰 영상(mp4, mov)의 정보 칸(moov)에서 촬영 위치를 지운다. 화면과 소리는 건드리지 않는다.
 * 영상 파일이 아니거나 끝까지 읽지 못하면 올리지 않도록 오류를 낸다.
 */
export async function stripVideoPlace(file: Blob): Promise<Blob> {
  const parts: BlobPart[] = [];
  let at = 0, found = false;
  while (at < file.size) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    if (head.byteLength < 8) throw new Error("video");
    const kind = String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(i)));
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8));
    if (size === 0) size = file.size - at;
    if (size < 8 || at + size > file.size) throw new Error("video");
    const box = file.slice(at, at + size);
    if (kind === "moov") {
      found = true;
      const bytes = new Uint8Array(await box.arrayBuffer());
      const text = new TextDecoder("latin1").decode(bytes);
      for (const m of text.matchAll(PLACE)) for (let i = m.index; i < m.index + m[0].length; i++) if (bytes[i] >= 48 && bytes[i] <= 57) bytes[i] = 48;
      parts.push(bytes);
    } else parts.push(box);
    at += size;
  }
  if (!found) throw new Error("video");
  return new Blob(parts, { type: file.type });
}
