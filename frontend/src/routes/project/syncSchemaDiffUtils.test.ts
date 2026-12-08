import { describe, expect, test } from "vitest";
import {
  getRevertedHunkLines,
  stripRevertedDiffFromDDL,
} from "./syncSchemaDiffUtils";

describe("stripRevertedDiffFromDDL", () => {
  test("removes OWNER TO statement regardless of identifier quotes", () => {
    const ddl = [
      "ALTER TABLE public._department OWNER TO darklight_admin;",
      "ALTER TABLE public._department ADD COLUMN status text;",
    ].join("\n\n");

    const reverted = getRevertedHunkLines(
      'ALTER TABLE "public"."_department" OWNER TO "darklight_admin";',
      'ALTER TABLE "public"."_department" OWNER TO "darklight_prod";'
    );
    const next = stripRevertedDiffFromDDL(ddl, reverted);

    expect(next).toBe("ALTER TABLE public._department ADD COLUMN status text;");
  });

  test("removes ADD COLUMN when reverting an added column", () => {
    const ddl = [
      'ALTER TABLE "public"."users" ADD COLUMN "nickname" text NOT NULL;',
      'ALTER TABLE "public"."users" ADD COLUMN "age" integer;',
    ].join("\n\n");

    const reverted = getRevertedHunkLines(
      'CREATE TABLE public.users (\n  "nickname" text NOT NULL,\n  age integer\n);',
      "CREATE TABLE public.users (\n  age integer\n);"
    );
    const next = stripRevertedDiffFromDDL(ddl, reverted);

    expect(next).toBe('ALTER TABLE "public"."users" ADD COLUMN "age" integer;');
  });

  test("removes DROP COLUMN when reverting a deleted column", () => {
    const ddl = [
      'ALTER TABLE "public"."users" DROP COLUMN "legacy_code";',
      'ALTER TABLE "public"."users" ADD COLUMN "age" integer;',
    ].join("\n\n");

    const reverted = getRevertedHunkLines(
      "CREATE TABLE public.users (\n  age integer\n);",
      'CREATE TABLE public.users (\n  "legacy_code" character varying(64),\n  age integer\n);'
    );
    const next = stripRevertedDiffFromDDL(ddl, reverted);

    expect(next).toBe('ALTER TABLE "public"."users" ADD COLUMN "age" integer;');
  });

  test("removes COMMENT ON when reverting a comment change", () => {
    const ddl = [
      `COMMENT ON TABLE public._department IS 'new comment';`,
      `ALTER TABLE public._department ADD COLUMN note text;`,
    ].join("\n\n");

    const reverted = getRevertedHunkLines(
      `COMMENT ON TABLE "public"."_department" IS 'new comment';`,
      `COMMENT ON TABLE "public"."_department" IS 'old comment';`
    );
    const next = stripRevertedDiffFromDDL(ddl, reverted);

    expect(next).toBe("ALTER TABLE public._department ADD COLUMN note text;");
  });

  test("removes DROP TABLE when reverting a table deletion", () => {
    const ddl = [
      'DROP TABLE "public"."old_audit";',
      'CREATE TABLE "public"."new_table" (id bigint);',
    ].join("\n\n");

    const reverted = getRevertedHunkLines(
      "",
      'CREATE TABLE "public"."old_audit" (\n  id bigint\n);'
    );
    const next = stripRevertedDiffFromDDL(ddl, reverted);

    expect(next).toBe('CREATE TABLE "public"."new_table" (id bigint);');
  });

  test("reverting a column preserves the same column change in another table", () => {
    const kept = [
      'ALTER TABLE "archive"."inventory" ADD COLUMN "status" text;',
      'ALTER TABLE "warehouse"."inventory" ALTER COLUMN "id" TYPE bigint;',
    ].join("\n");
    const ddl = `ALTER TABLE "warehouse"."inventory" ADD COLUMN "status" text;\n${kept}`;

    const inventory =
      'CREATE TABLE "warehouse"."inventory" (\n  "id" integer,\n  "status" text\n);';
    const archive =
      'CREATE TABLE "archive"."inventory" (\n  "id" integer,\n  "status" text\n);';
    const withStatus = `${inventory}\n${archive}`;
    const reverted = `${inventory.replace(',\n  "status" text', "")}\n${archive}`;
    expect(
      stripRevertedDiffFromDDL(ddl, getRevertedHunkLines(withStatus, reverted))
    ).toBe(kept);
  });
});
