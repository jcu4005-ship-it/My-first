import base from "./playwright.config";

/** 배포된 미리보기를 고객·메이트·관리자로 직접 써 보는 점검. 일반 E2E는 DB에 직접 접속하므로 미리보기에서는 쓸 수 없다 */
const config = { ...base, testDir: "tests/preview", timeout: 240_000 };
export default config;
