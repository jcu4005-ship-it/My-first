import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("운영 배포 승인", () => {
  it("main 에 합쳐도 자동으로 배포되지 않는다 (승인받는 Production Vercel connect 작업으로만 배포)", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { git?: { deploymentEnabled?: { main?: boolean } } };
    expect(config.git?.deploymentEnabled?.main).toBe(false);
    const workflow = readFileSync(".github/workflows/production-vercel.yml", "utf8");
    expect(workflow).toContain("environment: production"); // 사람이 승인해야 시작된다
    expect(workflow).toContain("REDEPLOY: ${{ github.event.inputs.redeploy == 'yes'");
  });
});
