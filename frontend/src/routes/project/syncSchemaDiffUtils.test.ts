import { describe, expect, test } from "vitest";
import {
  applySchemaDiffFilter,
  DEFAULT_SCHEMA_DIFF_FILTER_CONFIG,
  filterGeneratedDDL,
  getRevertedHunkLines,
  patchFilteredDDLEdit,
  patchFilteredSchemaEdit,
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

describe("schema diff filters", () => {
  test("applySchemaDiffFilter returns modified schema unchanged when ignoreOwner is false", () => {
    const original =
      'CREATE TABLE "public"."orders" (\n  "id" bigint NOT NULL\n);';
    const modified = [
      'SET default_tablespace = "";',
      "",
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
    ].join("\n");

    expect(
      applySchemaDiffFilter(
        original,
        modified,
        DEFAULT_SCHEMA_DIFF_FILTER_CONFIG
      )
    ).toBe(modified);
  });

  test("applySchemaDiffFilter aligns modified OWNER TO changes to original while preserving ADD CONSTRAINT and column changes", () => {
    const original = [
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "app_owner";',
      "",
      'COMMENT ON TABLE "public"."orders" IS \'Order records; active\';',
    ].join("\n");

    const modified = [
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL,',
      '  "status" text NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
      "",
      'ALTER TABLE ONLY "public"."orders" ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");',
      "",
      'COMMENT ON TABLE "public"."orders" IS \'Order records; active\';',
    ].join("\n");

    const aligned = applySchemaDiffFilter(original, modified, {
      ignoreOwner: true,
    });

    expect(aligned).toBe(
      [
        'CREATE TABLE "public"."orders" (',
        '  "id" bigint NOT NULL,',
        '  "status" text NOT NULL',
        ");",
        "",
        'ALTER TABLE "public"."orders" OWNER TO "app_owner";',
        "",
        'ALTER TABLE ONLY "public"."orders" ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");',
        "",
        'COMMENT ON TABLE "public"."orders" IS \'Order records; active\';',
      ].join("\n")
    );
  });

  test("applySchemaDiffFilter ignores added and deleted OWNER TO statements and handles dollar quotes", () => {
    const original = [
      "SET statement_timeout = 0;",
      "",
      'CREATE SEQUENCE "public"."orders_id_seq" START WITH 1;',
      'ALTER SEQUENCE "public"."orders_id_seq" OWNER TO "app_owner";',
      "",
      'CREATE FUNCTION "public"."fn_ok"() RETURNS void LANGUAGE plpgsql AS $$',
      "BEGIN",
      "  -- semicolon inside dollar quote should not break scanning;",
      "  PERFORM 1;",
      "END;",
      "$$;",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "app_owner";',
      'ALTER TABLE ONLY "public"."orders" ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");',
      'COMMENT ON TABLE "public"."orders" IS \'old; comment\';',
    ].join("\n");

    // Modified removed SET, SEQUENCE, and OWNER TO, modified COMMENT ON, and added GRANT and a new OWNER TO.
    const modified = [
      'CREATE FUNCTION "public"."fn_ok"() RETURNS void LANGUAGE plpgsql AS $$',
      "BEGIN",
      "  -- semicolon inside dollar quote should not break scanning;",
      "  PERFORM 1;",
      "END;",
      "$$;",
      "",
      'ALTER TABLE ONLY "public"."orders" ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");',
      'COMMENT ON TABLE "public"."orders" IS \'new; comment\';',
      'GRANT SELECT ON TABLE "public"."orders" TO "app_reader";',
      'ALTER TABLE "public"."audit" OWNER TO "prod_owner";',
    ].join("\n");

    const aligned = applySchemaDiffFilter(original, modified, {
      ignoreOwner: true,
    });
    // Deleted OWNER TO from original is carried into aligned modified so no deletion diff shows,
    // added OWNER TO in modified is omitted, and non-OWNER diffs remain visible.
    expect(aligned).toContain(
      'ALTER SEQUENCE "public"."orders_id_seq" OWNER TO "app_owner";'
    );
    expect(aligned).toContain(
      'ALTER TABLE "public"."orders" OWNER TO "app_owner";'
    );
    expect(aligned).not.toContain('ALTER TABLE "public"."audit" OWNER TO');
    expect(aligned).not.toContain("SET statement_timeout");
    expect(aligned).toContain("GRANT SELECT");
  });

  test("patchFilteredSchemaEdit preserves modified OWNER TO when reverting visible CREATE TABLE column", () => {
    const original = [
      'CREATE TABLE "public"."users" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."users" OWNER TO "app_owner";',
      "",
      'COMMENT ON TABLE "public"."users" IS \'User table\';',
    ].join("\n");
    const fullModified = [
      'CREATE TABLE "public"."users" (',
      '  "id" bigint NOT NULL,',
      '  "nickname" text',
      ");",
      "",
      'ALTER TABLE "public"."users" OWNER TO "prod_owner";',
      "",
      'COMMENT ON TABLE "public"."users" IS \'User table\';',
    ].join("\n");
    const config = { ignoreOwner: true };

    const visibleBefore = applySchemaDiffFilter(original, fullModified, config);
    const visibleAfterRevert = visibleBefore.replace(
      ',\n  "nickname" text',
      ""
    );
    const patched = patchFilteredSchemaEdit(
      original,
      fullModified,
      visibleAfterRevert,
      config
    );

    expect(patched).toBe(
      [
        'CREATE TABLE "public"."users" (',
        '  "id" bigint NOT NULL',
        ");",
        "",
        'ALTER TABLE "public"."users" OWNER TO "prod_owner";',
        "",
        'COMMENT ON TABLE "public"."users" IS \'User table\';',
      ].join("\n")
    );
  });

  test("patchFilteredSchemaEdit supports restoring a deleted table while keeping ignored OWNER TO", () => {
    const original = [
      'CREATE TABLE "public"."users" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."users" OWNER TO "app_owner";',
      "",
      'CREATE TABLE "public"."audit" (',
      '  "id" bigint NOT NULL',
      ");",
    ].join("\n");
    const fullModified = [
      'CREATE TABLE "public"."users" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."users" OWNER TO "prod_owner";',
    ].join("\n");
    const config = { ignoreOwner: true };

    const visibleBefore = applySchemaDiffFilter(original, fullModified, config);
    expect(visibleBefore).toBe(
      [
        'CREATE TABLE "public"."users" (',
        '  "id" bigint NOT NULL',
        ");",
        "",
        'ALTER TABLE "public"."users" OWNER TO "app_owner";',
      ].join("\n")
    );

    const visibleAfterRestore = [
      visibleBefore,
      "",
      'CREATE TABLE "public"."audit" (',
      '  "id" bigint NOT NULL',
      ");",
    ].join("\n");
    const patched = patchFilteredSchemaEdit(
      original,
      fullModified,
      visibleAfterRestore,
      config
    );

    expect(patched).toBe(
      [
        'CREATE TABLE "public"."users" (',
        '  "id" bigint NOT NULL',
        ");",
        "",
        'ALTER TABLE "public"."users" OWNER TO "prod_owner";',
        "",
        'CREATE TABLE "public"."audit" (',
        '  "id" bigint NOT NULL',
        ");",
      ].join("\n")
    );
  });

  test("filterGeneratedDDL hides OWNER TO statements while preserving DROP CONSTRAINT, column migrations, and COMMENT ON", () => {
    const ddl = [
      'ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_ref_fkey";',
      'ALTER TABLE "public"."orders" ADD COLUMN "status" text NOT NULL;',
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
      'ALTER SEQUENCE "public"."orders_seq" OWNER TO "prod_owner";',
      'COMMENT ON TABLE "public"."orders" IS \'Orders\';',
    ].join("\n");

    const filtered = filterGeneratedDDL(ddl, { ignoreOwner: true });
    expect(filtered).toBe(
      [
        'ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_ref_fkey";',
        'ALTER TABLE "public"."orders" ADD COLUMN "status" text NOT NULL;',
        'COMMENT ON TABLE "public"."orders" IS \'Orders\';',
      ].join("\n")
    );
  });

  test("patchFilteredDDLEdit preserves hidden OWNER TO DDL when editing visible DDL", () => {
    const fullDDL = [
      'ALTER TABLE "public"."orders" ADD COLUMN "note" text;',
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
    ].join("\n");
    const config = { ignoreOwner: true };

    const nextFull = patchFilteredDDLEdit(
      fullDDL,
      'ALTER TABLE "public"."orders" ADD COLUMN "note" varchar(255);',
      config
    );

    expect(nextFull).toBe(
      [
        'ALTER TABLE "public"."orders" ADD COLUMN "note" varchar(255);',
        'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
      ].join("\n")
    );
  });

  test("applySchemaDiffFilter preserves leading and trailing blank lines identically to original", () => {
    const original = [
      "",
      "SET statement_timeout = 0;",
      "SET lock_timeout = 0;",
      "",
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "app_owner";',
      "",
      "",
    ].join("\n");

    const modified = [
      "",
      "SET statement_timeout = 0;",
      "SET lock_timeout = 0;",
      "",
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
      "",
      'ALTER TABLE "public"."orders" OWNER TO "prod_owner";',
      "",
      "",
    ].join("\n");

    expect(
      applySchemaDiffFilter(original, modified, {
        ignoreOwner: true,
      })
    ).toBe(original);
  });

  test("applySchemaDiffFilter preserves original leading blank line even when modified omits it", () => {
    const original = [
      "",
      "SET statement_timeout = 0;",
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
    ].join("\n");

    const modified = [
      "SET statement_timeout = 0;",
      'CREATE TABLE "public"."orders" (',
      '  "id" bigint NOT NULL',
      ");",
    ].join("\n");

    expect(
      applySchemaDiffFilter(original, modified, {
        ignoreOwner: true,
      })
    ).toBe(original);
  });
});
