import { describe, expect, it } from "vitest";

import { stripVideoPlace } from "@/lib/storage/video";

const box = (kind: string, body: string) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length, 0); b.write(kind + body, 4, "latin1"); return b; };
const clean = async (...boxes: Buffer[]) => Buffer.from(await (await stripVideoPlace(new Blob([new Uint8Array(Buffer.concat(boxes))], { type: "video/mp4" }))).arrayBuffer());

describe("영상의 촬영 위치 지우기", () => {
  it("정보 칸의 위치만 0으로 바꾸고 길이와 나머지는 그대로 둔다", async () => {
    const video = box("mdat", "+37.5665+126.9780/화면".slice(0, 20)), file = [box("ftyp", "isom"), video, box("moov", "\xa9xyz+37.5665+126.9780+035.2/ 2027-01-02")];
    const out = await clean(...file);
    expect(out.length).toBe(Buffer.concat(file).length);
    expect(out.subarray(12, 12 + video.length).equals(video)).toBe(true); // 화면과 소리는 건드리지 않는다
    expect(out.toString("latin1")).toContain("\xa9xyz+00.0000+000.0000+000.0/ 2027-01-02");
  });
  it("남쪽과 서쪽, 높이 없는 위치도 지운다", async () => {
    expect((await clean(box("moov", "a-33.86+151.20/b+40.71-074.00/"))).toString("latin1")).toContain("a-00.00+000.00/b+00.00-000.00/");
  });
  it("영상이 아니거나 잘린 파일은 올리지 않는다", async () => {
    await expect(clean(Buffer.from("그냥 글자입니다"))).rejects.toThrow();
    await expect(clean(box("ftyp", "isom"))).rejects.toThrow();
    await expect(clean(box("ftyp", "isom"), box("moov", "abcdef").subarray(0, 10))).rejects.toThrow();
  });
});
