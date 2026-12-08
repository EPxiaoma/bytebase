import { expect, test } from "@playwright/test";
import { loadTestEnv } from "../framework/env";
import { execSql, getInstancePgPort } from "../framework/psql";
import { SchemaSyncPage } from "./schema-sync.page";

const target = "schema_sync_e2e";

test.describe("PostgreSQL schema sync", () => {
  let port: string;
  let created = false;
  let previousDatabases: string[];

  test.beforeAll(async () => {
    const env = loadTestEnv();
    await env.api.login(env.adminEmail, env.adminPassword);
    const instance = await env.api.getInstance(env.instance);
    previousDatabases = instance.syncDatabases?.databases ?? [];
    port = await getInstancePgPort(env);
    execSql(env.databaseId, port, `CREATE DATABASE ${target}`);
    created = true;
    execSql(target, port, "CREATE TABLE public.inventory (id int PRIMARY KEY)");
    await env.api.updateInstanceSyncDatabases(env.instance, [...previousDatabases, target]);
    await env.api.syncInstance(env.instance);
    await expect.poll(async () => {
      const { databases } = await env.api.listDatabases(env.instance);
      return databases.some(({ name }) => name.endsWith(`/databases/${target}`));
    }).toBe(true);
  });

  test.afterAll(async () => {
    if (!created) return;
    const env = loadTestEnv();
    await env.api.login(env.adminEmail, env.adminPassword);
    try {
      await env.api.updateInstanceSyncDatabases(env.instance, previousDatabases);
      await env.api.syncInstance(env.instance);
    } finally {
      execSql(env.databaseId, port, `DROP DATABASE ${target} WITH (FORCE)`);
    }
  });

  for (const width of [1440, 2160]) {
    test(`reverts a schema difference and restores its DDL at ${width}px`, async ({ page }) => {
      const env = loadTestEnv();
      const sync = new SchemaSyncPage(page);
      await page.setViewportSize({ width, height: 960 });
      await sync.compare(env.baseURL, env.project, target);
      await expect(await sync.showDDL()).toContainText(/ADD\s+COLUMN\s+description/i);

      const ddlEditor = page.locator(".monaco-editor").last();
      await ddlEditor.click();
      await page.keyboard.press("End");
      await page.keyboard.insertText("\nCREATE INDEX inventory_id_idx ON inventory (id);");
      await expect(ddlEditor).toContainText("inventory_id_idx");

      await sync.showDiff();
      await page.getByTitle("撤回此变更", { exact: true }).last().click({ timeout: 6000 });
      const reverted = await sync.showDDL();
      await expect(reverted).not.toContainText(/ADD\s+COLUMN\s+description/i);
      await expect(reverted).toContainText("inventory_id_idx");
      await sync.showDiff();
      await page.getByRole("button", { name: "撤回", exact: true }).click();
      await expect(await sync.showDDL()).toContainText(/ADD\s+COLUMN\s+description/i);
    });
  }

  test("opens the plan preview with its DDL and keeps the guard for unrelated navigation", async ({ page }) => {
    const env = loadTestEnv();
    const sync = new SchemaSyncPage(page);
    await sync.compare(env.baseURL, env.project, target);
    await expect(await sync.showDDL()).toContainText(/ADD\s+COLUMN\s+description/i);

    await page.getByRole("link", { name: "数据库", exact: true }).click();
    const leave = page.getByRole("alertdialog", { name: "不保存变动？" });
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "取消", exact: true }).click();
    await expect(page).toHaveURL(/\/sync-schema$/);

    await page.getByRole("button", { name: "预览工单", exact: true }).click();
    await expect(page).toHaveURL(/\/plans\/create\?/);
    await expect(leave).toBeHidden();
    await expect(page.locator(".monaco-editor .view-lines").first()).toContainText(/ADD\s+COLUMN\s+description/i);
  });
});
