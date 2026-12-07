// Normalize SQL for quote-insensitive, whitespace-insensitive matching between
// pg_dump-formatted schema views and generated migration DDL statements.
function normalizeSql(sql: string): string {
  return sql.replace(/["`]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function splitSqlStatements(ddl: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingleQuote = false;
  for (let i = 0; i < ddl.length; i += 1) {
    const ch = ddl[i];
    current += ch;
    if (ch === "'" && ddl[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
    } else if (ch === ";" && !inSingleQuote) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
    }
  }
  const rest = current.trim();
  if (rest) statements.push(rest);
  return statements;
}

function extractObjectName(
  normalizedLine: string,
  pattern: RegExp
): string | null {
  const match = normalizedLine.match(pattern);
  if (!match?.[1]) return null;
  // Strip optional schema prefix (e.g. `public._department` -> `_department`)
  // so both schema-qualified and unqualified DDL statements match.
  return match[1].split(".").at(-1) ?? match[1];
}

function extractColumnName(normalizedLine: string): string | null {
  if (
    /^(create|alter|drop|comment|set|select|constraint|primary|unique|foreign|check|index|key|\)|--)\b/.test(
      normalizedLine
    )
  ) {
    return null;
  }
  const match = normalizedLine.match(/^([a-z_][a-z0-9_$]*)\s+[a-z]/);
  return match?.[1] ?? null;
}

export interface RevertedHunkLines {
  removedLines: string[];
  restoredLines: string[];
}

export function compactDDL(ddl: string): string {
  if (!ddl.trim()) return "";
  return splitSqlStatements(ddl).join("\n");
}

// Remove statements from generated migration DDL that correspond to hunks the
// user reverted in the Schema Diff viewer. Handles additions, deletions, and
// modifications (OWNER TO, COMMENT ON, CREATE/DROP TABLE/INDEX/SEQUENCE/VIEW,
// and ADD/DROP/ALTER COLUMN) regardless of identifier quoting.
export function stripRevertedDiffFromDDL(
  ddl: string,
  { removedLines, restoredLines }: RevertedHunkLines
): string {
  const normRemoved = removedLines
    .map(normalizeSql)
    .filter((l) => l.length > 0 && !l.startsWith("--"));
  const normRestored = restoredLines
    .map(normalizeSql)
    .filter((l) => l.length > 0 && !l.startsWith("--"));

  if ((normRemoved.length === 0 && normRestored.length === 0) || !ddl.trim()) {
    return ddl;
  }

  const statements = splitSqlStatements(ddl);
  const kept = statements.filter((stmt) => {
    const normStmt = normalizeSql(stmt);

    // 1. Reverted additions / modifications (lines removed from right pane)
    for (const line of normRemoved) {
      if (normStmt === line || normStmt.includes(line)) return false;

      // OWNER TO: match by object name + "owner to"
      if (line.includes(" owner to ")) {
        const obj = extractObjectName(
          line,
          /^alter\s+(?:table|sequence|view|materialized\s+view|function|type)\s+(?:if\s+exists\s+)?([^\s]+)/
        );
        if (obj && normStmt.includes(" owner to ") && normStmt.includes(obj)) {
          return false;
        }
      }

      // COMMENT ON: match by target name + "comment on"
      if (line.startsWith("comment on ")) {
        const obj = extractObjectName(
          line,
          /^comment\s+on\s+(?:table|column|sequence|view|index|function|schema)\s+([^\s]+)/
        );
        if (
          obj &&
          normStmt.startsWith("comment on ") &&
          normStmt.includes(obj)
        ) {
          return false;
        }
      }

      // CREATE TABLE / INDEX / SEQUENCE / VIEW
      const createdObj = extractObjectName(
        line,
        /^create\s+(?:unique\s+)?(?:table|index|sequence|view|materialized\s+view)\s+(?:if\s+not\s+exists\s+)?([^\s(]+)/
      );
      if (
        createdObj &&
        normStmt.startsWith("create ") &&
        normStmt.includes(createdObj)
      ) {
        return false;
      }

      // Column line inside CREATE TABLE -> ADD COLUMN or ALTER COLUMN
      const col = extractColumnName(line);
      if (col) {
        const colRe = new RegExp(
          `(?:add|alter)\\s+(?:column\\s+)?${col}\\b`,
          "i"
        );
        if (colRe.test(normStmt)) return false;
      }
    }

    // 2. Reverted deletions (original lines restored into right pane)
    for (const line of normRestored) {
      // Restored CREATE TABLE / INDEX / SEQUENCE / VIEW -> cancel DROP ...
      const restoredObj = extractObjectName(
        line,
        /^create\s+(?:unique\s+)?(?:table|index|sequence|view|materialized\s+view)\s+(?:if\s+not\s+exists\s+)?([^\s(]+)/
      );
      if (
        restoredObj &&
        normStmt.startsWith("drop ") &&
        normStmt.includes(restoredObj)
      ) {
        return false;
      }

      // Restored column line -> cancel DROP COLUMN or ALTER COLUMN
      const col = extractColumnName(line);
      if (col) {
        const dropOrAlterColRe = new RegExp(
          `(?:drop|alter)\\s+(?:column\\s+)?${col}\\b`,
          "i"
        );
        if (dropOrAlterColRe.test(normStmt)) return false;
      }
    }

    return true;
  });

  return kept.join("\n");
}
