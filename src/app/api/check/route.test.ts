import { expect, test } from "vitest";
import { POST } from "./route";

test("仅同主机来源通过来源校验，异常 JSON 返回 400", async () => {
  const request = (origin: string) => new Request("http://localhost:3000/api/check", {
    method: "POST", headers: { host: "localhost:3000", origin }, body: "{",
  });
  expect((await POST(request("https://other.vercel.app"))).status).toBe(403);
  expect((await POST(request("http://localhost:3000"))).status).toBe(400);
});
