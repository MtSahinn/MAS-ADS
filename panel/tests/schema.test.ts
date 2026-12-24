import { expect, test } from "vitest";
import { freshDb, makeCustomer } from "./helpers/db";
test("migrasyonlar boş veritabanına uygulanır", async () => {
  const c = await makeCustomer(await freshDb());
  expect(c.canManage).toBe(false);
  expect(c.maxDailyBudgetMicros).toBeNull();
});
