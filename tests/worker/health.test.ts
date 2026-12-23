import { exports } from "cloudflare:workers";
import { expect, test } from "vitest";

test("el Worker responde", async () => {
  const worker = (exports as unknown as { default: Fetcher }).default;
  const res = await worker.fetch("https://juego.test/api/health");
  expect(res.status).toBe(200);
});
