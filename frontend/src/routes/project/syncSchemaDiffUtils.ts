// Normalize SQL for quote-insensitive, whitespace-insensitive matching between
// pg_dump-formatted schema views and generated migration DDL statements.
function normalizeSql(sql: string): string {
  return sql.replace(/["`]/g, "").replace(/\s+/g, " ").trim();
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

const identifier = String.raw`(?:"(?:[^"]|"")*"|\x60(?:[^\x60]|\x60\x60)*\x60|[\w$]+)`;
const qualifiedName = String.raw`(${identifier}(?:\s*\.\s*${identifier})*)`;
const objectTypes = "(?:table|index|sequence|view|materialized view)";
const createObject = new RegExp(
  `^create\\s+(?:unique\\s+)?${objectTypes}\\s+(?:if not exists\\s+)?${qualifiedName}`,
  "i"
);
const dropObject = new RegExp(
  `^drop\\s+${objectTypes}\\s+(?:if exists\\s+)?${qualifiedName}`,
  "i"
);
const createTable = new RegExp(
  `^create\\s+table\\s+(?:if not exists\\s+)?${qualifiedName}`,
  "i"
);
const alterColumn = new RegExp(
  `^alter\\s+table\\s+(?:only\\s+)?${qualifiedName}\\s+(add|drop|alter)\\s+(?:column\\s+)?(${identifier})`,
  "i"
);
const owner = new RegExp(
  `^alter\\s+(?:table|sequence|view|materialized view|function|type)\\s+(?:only\\s+|if exists\\s+)?${qualifiedName}\\s+owner\\s+to\\b`,
  "i"
);
const comment = new RegExp(
  `^comment\\s+on\\s+(?:table|column|sequence|view|index|function|schema)\\s+${qualifiedName}`,
  "i"
);

function identifierKey(name: string): string {
  return Array.from(name.matchAll(new RegExp(identifier, "g")), ([part]) => {
    const quote = part[0];
    return quote === '"' || quote === "`"
      ? part.slice(1, -1).replaceAll(quote + quote, quote)
      : part;
  }).join("\0");
}

function objectName(sql: string, pattern: RegExp): string | undefined {
  const name = sql.match(pattern)?.[1];
  return name ? identifierKey(name) : undefined;
}

function basename(name: string): string {
  return name.slice(name.lastIndexOf("\0") + 1);
}

interface SchemaLine {
  text: string;
  table?: string;
}

export interface RevertedHunkLines {
  removedLines: SchemaLine[];
  restoredLines: SchemaLine[];
}

function schemaLines(schema: string): SchemaLine[] {
  return splitSqlStatements(schema).flatMap((statement) => {
    const lines = statement
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("--"));
    const table = objectName(lines[0] ?? "", createTable);
    return lines.map((text) => ({ text, table }));
  });
}

export function getRevertedHunkLines(
  before: string,
  after: string
): RevertedHunkLines {
  const key = ({ text, table }: SchemaLine) =>
    JSON.stringify([table, table ? text.replace(/,$/, "") : text]);
  const beforeLines = schemaLines(before);
  const afterLines = schemaLines(after);
  const beforeKeys = new Set(beforeLines.map(key));
  const afterKeys = new Set(afterLines.map(key));
  return {
    removedLines: beforeLines.filter((line) => !afterKeys.has(key(line))),
    restoredLines: afterLines.filter((line) => !beforeKeys.has(key(line))),
  };
}

function columnName(line: SchemaLine): string | undefined {
  if (
    !line.table ||
    /^(create|alter|drop|comment|set|select|constraint|primary|unique|foreign|check|index|key)\b/i.test(
      line.text
    )
  ) {
    return undefined;
  }
  const name = line.text.match(new RegExp(`^(${identifier})\\s+\\w`))?.[1];
  return name ? identifierKey(name) : undefined;
}

export function compactDDL(ddl: string): string {
  return splitSqlStatements(ddl).join("\n");
}

// Match column changes within their owning table. An unqualified name can
// match a qualified name only when the generated DDL has a unique candidate.
export function stripRevertedDiffFromDDL(
  ddl: string,
  { removedLines, restoredLines }: RevertedHunkLines
): string {
  const statements = splitSqlStatements(ddl);
  const names = new Set(
    statements.flatMap((statement) =>
      [alterColumn, createObject, dropObject, owner, comment].flatMap(
        (pattern) => objectName(statement, pattern) ?? []
      )
    )
  );
  const matches = (expected?: string, actual?: string) => {
    if (!expected || !actual) return false;
    if (expected === actual) return true;
    if (expected.includes("\0") && actual.includes("\0")) return false;
    if (basename(expected) !== basename(actual)) return false;
    return !Array.from(names).some(
      (name) => name !== actual && basename(name) === basename(actual)
    );
  };

  const remaining = statements.filter((statement) => {
    const alteration = statement.match(alterColumn);
    const table = alteration?.[1] ? identifierKey(alteration[1]) : undefined;
    const operation = alteration?.[2]?.toLowerCase();
    const column = alteration?.[3] ? identifierKey(alteration[3]) : undefined;
    for (const line of removedLines) {
      const removedColumn = columnName(line);
      if (removedColumn) {
        if (
          (operation === "add" || operation === "alter") &&
          removedColumn === column &&
          matches(line.table, table)
        ) {
          return false;
        }
        continue;
      }
      if (normalizeSql(statement) === normalizeSql(line.text)) return false;
      for (const pattern of [createObject, owner, comment]) {
        if (
          matches(
            objectName(line.text, pattern),
            objectName(statement, pattern)
          )
        ) {
          return false;
        }
      }
    }
    for (const line of restoredLines) {
      if (
        (operation === "drop" || operation === "alter") &&
        column &&
        columnName(line) === column &&
        matches(line.table, table)
      ) {
        return false;
      }
      if (
        matches(
          objectName(line.text, createObject),
          objectName(statement, dropObject)
        )
      ) {
        return false;
      }
    }
    return true;
  });
  return remaining.length === statements.length ? ddl : remaining.join("\n");
}
