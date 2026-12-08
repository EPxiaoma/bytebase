import { expect, type Page } from "@playwright/test";

export class SchemaSyncPage {
  constructor(readonly page: Page) {}

  async compare(baseURL: string, project: string, database: string) {
    await this.page.goto(`${baseURL}/${project}/sync-schema`);
    await this.page.getByText("粘贴 Schema 文本", { exact: true }).click();
    await this.page.getByText("MySQL", { exact: true }).click();
    await this.page.getByRole("option", { name: "PostgreSQL", exact: true }).click();
    await expect(this.page.locator(".monaco-editor").first()).toBeVisible();

    const picker = this.page.waitForEvent("filechooser");
    await this.page.getByRole("button", { name: "上传 SQL", exact: true }).click();
    await (await picker).setFiles({
      name: "source.sql",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "CREATE TABLE public.inventory (\n  id int PRIMARY KEY,\n  description text\n);",
      ),
    });
    await this.page.getByRole("button", { name: "下一步", exact: true }).click();
    await this.page.getByRole("button", { name: "请选择", exact: true }).click();
    const dialog = this.page.getByRole("dialog", { name: "目标数据库" });
    await dialog.getByRole("row", { name: new RegExp(database) }).click();
    await dialog.getByRole("button", { name: "请选择", exact: true }).click();
    await this.page.getByText(database, { exact: true }).click();
  }

  async showDDL() {
    await this.page.getByRole("button", { name: "生成的 DDL 语句", exact: true }).click();
    return this.page.locator(".monaco-editor .view-lines").last();
  }

  async showDiff() {
    await this.page.getByRole("button", { name: "Schema 变化", exact: true }).click();
  }
}
