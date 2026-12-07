import { describe, expect, test } from "vitest";
import { stripRevertedDiffFromDDL } from "./syncSchemaDiffUtils";

describe("stripRevertedDiffFromDDL", () => {
  test("removes OWNER TO statement regardless of identifier quotes", () => {
    const ddl = [
      "ALTER TABLE public._department OWNER TO darklight_admin;",
      "ALTER TABLE public._department ADD COLUMN status text;",
    ].join("\n\n");

    const next = stripRevertedDiffFromDDL(ddl, {
      removedLines: [
        'ALTER TABLE "public"."_department" OWNER TO "darklight_admin";',
      ],
      restoredLines: [
        'ALTER TABLE "public"."_department" OWNER TO "darklight_prod";',
      ],
    });

    expect(next).toBe("ALTER TABLE public._department ADD COLUMN status text;");
  });

  test("removes ADD COLUMN when reverting an added column", () => {
    const ddl = [
      'ALTER TABLE "public"."users" ADD COLUMN "nickname" text NOT NULL;',
      'ALTER TABLE "public"."users" ADD COLUMN "age" integer;',
    ].join("\n\n");

    const next = stripRevertedDiffFromDDL(ddl, {
      removedLines: ['    "nickname" text NOT NULL,'],
      restoredLines: [],
    });

    expect(next).toBe('ALTER TABLE "public"."users" ADD COLUMN "age" integer;');
  });

  test("removes DROP COLUMN when reverting a deleted column", () => {
    const ddl = [
      'ALTER TABLE "public"."users" DROP COLUMN "legacy_code";',
      'ALTER TABLE "public"."users" ADD COLUMN "age" integer;',
    ].join("\n\n");

    const next = stripRevertedDiffFromDDL(ddl, {
      removedLines: [],
      restoredLines: ['    "legacy_code" character varying(64),'],
    });

    expect(next).toBe('ALTER TABLE "public"."users" ADD COLUMN "age" integer;');
  });

  test("removes COMMENT ON when reverting a comment change", () => {
    const ddl = [
      `COMMENT ON TABLE public._department IS 'new comment';`,
      `ALTER TABLE public._department ADD COLUMN note text;`,
    ].join("\n\n");

    const next = stripRevertedDiffFromDDL(ddl, {
      removedLines: [
        `COMMENT ON TABLE "public"."_department" IS 'new comment';`,
      ],
      restoredLines: [
        `COMMENT ON TABLE "public"."_department" IS 'old comment';`,
      ],
    });

    expect(next).toBe("ALTER TABLE public._department ADD COLUMN note text;");
  });

  test("removes DROP TABLE when reverting a table deletion", () => {
    const ddl = [
      'DROP TABLE "public"."old_audit";',
      'CREATE TABLE "public"."new_table" (id bigint);',
    ].join("\n\n");

    const next = stripRevertedDiffFromDDL(ddl, {
      removedLines: [],
      restoredLines: ['CREATE TABLE "public"."old_audit" ('],
    });

    expect(next).toBe('CREATE TABLE "public"."new_table" (id bigint);');
  });
});
