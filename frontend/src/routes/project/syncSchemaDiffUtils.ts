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

export type SchemaDiffFilterOption = "ignoreOwner";

export type SchemaDiffFilterConfig = Record<SchemaDiffFilterOption, boolean>;

export const DEFAULT_SCHEMA_DIFF_FILTER_CONFIG: SchemaDiffFilterConfig = {
  ignoreOwner: false,
};

export function countActiveSchemaDiffFilters(
  config: SchemaDiffFilterConfig
): number {
  return Object.values(config).filter(Boolean).length;
}

export function hasActiveSchemaDiffFilters(
  config: SchemaDiffFilterConfig
): boolean {
  return countActiveSchemaDiffFilters(config) > 0;
}

const ownerStmtPattern = new RegExp(
  `^alter\\s+(?:table|sequence|view|materialized\\s+view|function|procedure|routine|type|domain|schema|database|foreign\\s+table|aggregate|publication|subscription|event\\s+trigger|server|tablespace)\\b[\\s\\S]*\\bowner\\s+to\\s+${identifier}\\s*;?$`,
  "i"
);

export function matchesSchemaDiffFilter(
  statement: string,
  config: SchemaDiffFilterConfig
): boolean {
  const trimmed = statement.trim();
  if (!trimmed) return false;
  return config.ignoreOwner && ownerStmtPattern.test(trimmed);
}

interface ScannedSqlStatement {
  text: string;
  startLine: number;
  endLine: number;
}

const dollarTagPattern = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/;

function scanSqlStatements(sql: string): ScannedSqlStatement[] {
  const normalized = sql.replace(/\r\n?/g, "\n");
  const statements: ScannedSqlStatement[] = [];
  let line = 0;
  let stmtStartOffset = -1;
  let stmtStartLine = -1;
  let lastTokenEnd = -1;
  let lastTokenLine = -1;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (ch === "\n") {
      line += 1;
      continue;
    }

    if (ch === " " || ch === "\t" || ch === "\r") {
      continue;
    }

    // Line comment: `-- ...`
    if (ch === "-" && next === "-") {
      while (i + 1 < normalized.length && normalized[i + 1] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Block comment: `/* ... */`
    if (ch === "/" && next === "*") {
      i += 2;
      while (
        i < normalized.length &&
        !(normalized[i] === "*" && normalized[i + 1] === "/")
      ) {
        if (normalized[i] === "\n") {
          line += 1;
        }
        i += 1;
      }
      if (i < normalized.length) {
        i += 1;
      }
      continue;
    }

    if (stmtStartOffset === -1) {
      stmtStartOffset = i;
      stmtStartLine = line;
    }

    // Single-quoted string literal
    if (ch === "'") {
      i += 1;
      while (i < normalized.length) {
        if (normalized[i] === "\n") {
          line += 1;
        } else if (normalized[i] === "\\" && i + 1 < normalized.length) {
          i += 1;
          if (normalized[i] === "\n") {
            line += 1;
          }
        } else if (normalized[i] === "'") {
          if (normalized[i + 1] === "'") {
            i += 1;
          } else {
            break;
          }
        }
        i += 1;
      }
      lastTokenEnd = Math.min(i + 1, normalized.length);
      lastTokenLine = line;
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i += 1;
      while (i < normalized.length) {
        if (normalized[i] === "\n") {
          line += 1;
        } else if (normalized[i] === '"') {
          if (normalized[i + 1] === '"') {
            i += 1;
          } else {
            break;
          }
        }
        i += 1;
      }
      lastTokenEnd = Math.min(i + 1, normalized.length);
      lastTokenLine = line;
      continue;
    }

    // Backtick-quoted identifier
    if (ch === "`") {
      i += 1;
      while (i < normalized.length) {
        if (normalized[i] === "\n") {
          line += 1;
        } else if (normalized[i] === "`") {
          if (normalized[i + 1] === "`") {
            i += 1;
          } else {
            break;
          }
        }
        i += 1;
      }
      lastTokenEnd = Math.min(i + 1, normalized.length);
      lastTokenLine = line;
      continue;
    }

    // PostgreSQL dollar-quoted string `$tag$...$tag$`
    if (ch === "$") {
      const tagMatch = normalized.slice(i, i + 64).match(dollarTagPattern);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = normalized.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          const spanEnd = endIdx + tag.length;
          for (let k = i; k < spanEnd; k += 1) {
            if (normalized[k] === "\n") {
              line += 1;
            }
          }
          i = spanEnd - 1;
          lastTokenEnd = spanEnd;
          lastTokenLine = line;
          continue;
        }
      }
    }

    if (ch === ";") {
      const text = normalized.slice(stmtStartOffset, i + 1).trim();
      if (text) {
        statements.push({
          text,
          startLine: stmtStartLine,
          endLine: line,
        });
      }
      stmtStartOffset = -1;
      stmtStartLine = -1;
      lastTokenEnd = -1;
      lastTokenLine = -1;
      continue;
    }

    lastTokenEnd = i + 1;
    lastTokenLine = line;
  }

  if (stmtStartOffset !== -1 && lastTokenEnd > stmtStartOffset) {
    const text = normalized.slice(stmtStartOffset, lastTokenEnd).trim();
    if (text) {
      statements.push({
        text,
        startLine: stmtStartLine,
        endLine: lastTokenLine,
      });
    }
  }

  return statements;
}

interface FilteredTextResult {
  text: string;
  hiddenLines: Set<number>;
  visibleLineIndices: number[];
}

function filterTextWithLineMap(
  fullText: string,
  shouldHide: (statement: string) => boolean
): FilteredTextResult {
  const normalized = fullText.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const statements = scanSqlStatements(normalized);

  const hasHidden = new Array<boolean>(lines.length).fill(false);
  const hasKept = new Array<boolean>(lines.length).fill(false);

  for (const stmt of statements) {
    const hide = shouldHide(stmt.text);
    for (let l = stmt.startLine; l <= stmt.endLine; l += 1) {
      if (hide) {
        hasHidden[l] = true;
      } else {
        hasKept[l] = true;
      }
    }
  }

  const hiddenLines = new Set<number>();
  for (let l = 0; l < lines.length; l += 1) {
    if (hasHidden[l] && !hasKept[l]) {
      hiddenLines.add(l);
    }
  }

  if (hiddenLines.size === 0) {
    return {
      text: fullText,
      hiddenLines,
      visibleLineIndices: lines.map((_, idx) => idx),
    };
  }

  // Mark blank lines adjacent to hidden statements across blank/hidden gaps
  // so removing statements collapses leading, trailing, and duplicate gaps.
  const nearHidden = new Array<boolean>(lines.length).fill(false);
  let seenHidden = false;
  for (let l = 0; l < lines.length; l += 1) {
    if (hiddenLines.has(l)) {
      seenHidden = true;
    } else if (lines[l].trim() === "") {
      if (seenHidden) nearHidden[l] = true;
    } else {
      seenHidden = false;
    }
  }
  seenHidden = false;
  for (let l = lines.length - 1; l >= 0; l -= 1) {
    if (hiddenLines.has(l)) {
      seenHidden = true;
    } else if (lines[l].trim() === "") {
      if (seenHidden) nearHidden[l] = true;
    } else {
      seenHidden = false;
    }
  }

  const visibleLineIndices: number[] = [];
  for (let l = 0; l < lines.length; l += 1) {
    if (hiddenLines.has(l)) {
      continue;
    }
    if (lines[l].trim() === "" && nearHidden[l]) {
      const prevIdx = visibleLineIndices[visibleLineIndices.length - 1];
      if (prevIdx === undefined || lines[prevIdx].trim() === "") {
        hiddenLines.add(l);
        continue;
      }
    }
    visibleLineIndices.push(l);
  }

  while (visibleLineIndices.length > 0) {
    const lastIdx = visibleLineIndices[visibleLineIndices.length - 1];
    if (lines[lastIdx].trim() === "" && nearHidden[lastIdx]) {
      visibleLineIndices.pop();
      hiddenLines.add(lastIdx);
    } else {
      break;
    }
  }

  return {
    text: visibleLineIndices.map((idx) => lines[idx]).join("\n"),
    hiddenLines,
    visibleLineIndices,
  };
}

function patchFilteredTextEdit(
  fullText: string,
  nextFilteredText: string,
  shouldHide: (statement: string) => boolean
): string {
  const { hiddenLines, visibleLineIndices } = filterTextWithLineMap(
    fullText,
    shouldHide
  );
  if (hiddenLines.size === 0) {
    return nextFilteredText;
  }

  const fullLines = fullText.replace(/\r\n?/g, "\n").split("\n");
  const prevFilteredLines = visibleLineIndices.map((idx) => fullLines[idx]);
  const normalizedNext = nextFilteredText.replace(/\r\n?/g, "\n");
  const nextFilteredLines =
    normalizedNext === "" ? [] : normalizedNext.split("\n");

  const minLen = Math.min(prevFilteredLines.length, nextFilteredLines.length);
  let prefixLen = 0;
  while (
    prefixLen < minLen &&
    prevFilteredLines[prefixLen] === nextFilteredLines[prefixLen]
  ) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    prevFilteredLines[prevFilteredLines.length - 1 - suffixLen] ===
      nextFilteredLines[nextFilteredLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const startV = prefixLen;
  const endV = prevFilteredLines.length - suffixLen;
  const replacement = nextFilteredLines.slice(
    prefixLen,
    nextFilteredLines.length - suffixLen
  );

  let startFull: number;
  let endFull: number;
  if (startV < endV) {
    startFull = visibleLineIndices[startV];
    endFull = visibleLineIndices[endV - 1] + 1;
  } else {
    startFull =
      startV < visibleLineIndices.length
        ? visibleLineIndices[startV]
        : fullLines.length;
    endFull = startFull;
  }

  const preservedHidden: string[] = [];
  for (let k = startFull; k < endFull; k += 1) {
    if (hiddenLines.has(k)) {
      preservedHidden.push(fullLines[k]);
    }
  }

  const nextFullLines = [
    ...fullLines.slice(0, startFull),
    ...replacement,
    ...preservedHidden,
    ...fullLines.slice(endFull),
  ];
  return nextFullLines.join("\n");
}

interface SchemaItem {
  lines: string[];
  lineIndices: number[];
  leadingBlankIndices: number[];
  ignored: boolean;
  anchorKey: string;
}

const anchorCreateTablePattern = new RegExp(
  `^create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${qualifiedName}`,
  "i"
);
const anchorCreateIndexPattern = new RegExp(
  `^create\\s+(?:unique\\s+)?index\\s+(?:concurrently\\s+)?(?:if\\s+not\\s+exists\\s+)?${qualifiedName}`,
  "i"
);
const anchorCreateViewPattern = new RegExp(
  `^create\\s+(?:or\\s+replace\\s+)?(?:(?:temp|temporary|materialized)\\s+)?view\\s+(?:if\\s+not\\s+exists\\s+)?${qualifiedName}`,
  "i"
);
const anchorCreateSequencePattern = new RegExp(
  `^create\\s+(?:(?:temp|temporary|unlogged)\\s+)?sequence\\s+(?:if\\s+not\\s+exists\\s+)?${qualifiedName}`,
  "i"
);
const anchorCreateRoutinePattern = new RegExp(
  `^create\\s+(?:or\\s+replace\\s+)?(?:function|procedure)\\s+${qualifiedName}`,
  "i"
);
const anchorCreateTriggerPattern = new RegExp(
  `^create\\s+(?:or\\s+replace\\s+)?trigger\\s+(${identifier})`,
  "i"
);
const anchorCreateTypePattern = new RegExp(
  `^create\\s+type\\s+${qualifiedName}`,
  "i"
);
const anchorCreateSchemaPattern = new RegExp(
  `^create\\s+schema\\s+(?:if\\s+not\\s+exists\\s+)?(${identifier})`,
  "i"
);
const anchorCommentPattern = new RegExp(
  `^comment\\s+on\\s+(table|column|sequence|view|materialized\\s+view|index|function|procedure|type|schema)\\s+${qualifiedName}`,
  "i"
);
const anchorOwnerPattern = new RegExp(
  `^alter\\s+(table|sequence|view|materialized\\s+view|function|procedure|routine|type|domain|schema|database|foreign\\s+table|aggregate|publication|subscription|event\\s+trigger|server|tablespace)\\s+(?:only\\s+|if\\s+exists\\s+)?${qualifiedName}[\\s\\S]*\\bowner\\s+to\\s+${identifier}\\s*;?$`,
  "i"
);

function getStatementAnchorKey(statement: string): string {
  const trimmed = statement.trim();
  const tableMatch = trimmed.match(anchorCreateTablePattern);
  if (tableMatch?.[1]) return `create_table:${identifierKey(tableMatch[1])}`;

  const indexMatch = trimmed.match(anchorCreateIndexPattern);
  if (indexMatch?.[1]) return `create_index:${identifierKey(indexMatch[1])}`;

  const viewMatch = trimmed.match(anchorCreateViewPattern);
  if (viewMatch?.[1]) return `create_view:${identifierKey(viewMatch[1])}`;

  const seqMatch = trimmed.match(anchorCreateSequencePattern);
  if (seqMatch?.[1]) return `create_sequence:${identifierKey(seqMatch[1])}`;

  const routineMatch = trimmed.match(anchorCreateRoutinePattern);
  if (routineMatch?.[1]) {
    return `create_routine:${identifierKey(routineMatch[1])}`;
  }

  const triggerMatch = trimmed.match(anchorCreateTriggerPattern);
  if (triggerMatch?.[1]) {
    return `create_trigger:${identifierKey(triggerMatch[1])}`;
  }

  const typeMatch = trimmed.match(anchorCreateTypePattern);
  if (typeMatch?.[1]) return `create_type:${identifierKey(typeMatch[1])}`;

  const schemaMatch = trimmed.match(anchorCreateSchemaPattern);
  if (schemaMatch?.[1]) return `create_schema:${identifierKey(schemaMatch[1])}`;

  const commentMatch = trimmed.match(anchorCommentPattern);
  if (commentMatch?.[1] && commentMatch[2]) {
    return `comment:${commentMatch[1].replace(/\s+/g, " ").toLowerCase()}:${identifierKey(commentMatch[2])}`;
  }

  const ownerMatch = trimmed.match(anchorOwnerPattern);
  if (ownerMatch?.[1] && ownerMatch[2]) {
    return `owner:${ownerMatch[1].replace(/\s+/g, " ").toLowerCase()}:${identifierKey(ownerMatch[2])}`;
  }

  return `raw:${normalizeSql(trimmed).toLowerCase()}`;
}

function parseSchemaItems(
  schema: string,
  config: SchemaDiffFilterConfig
): SchemaItem[] {
  const normalized = schema.replace(/\r\n?/g, "\n");
  if (!normalized) return [];

  const lines = normalized.split("\n");
  const statements = scanSqlStatements(normalized);

  const rawBlocks: Array<{
    startLine: number;
    endLine: number;
    ignored: boolean;
    anchorKey: string;
  }> = [];

  let cursorLine = 0;
  const pushCommentBlocks = (endExclusive: number) => {
    let blockStart = -1;
    for (let l = cursorLine; l < endExclusive; l += 1) {
      if (lines[l].trim() !== "") {
        if (blockStart === -1) blockStart = l;
      } else if (blockStart !== -1) {
        const text = lines.slice(blockStart, l).join("\n");
        rawBlocks.push({
          startLine: blockStart,
          endLine: l - 1,
          ignored: false,
          anchorKey: `comment_block:${normalizeSql(text).toLowerCase()}`,
        });
        blockStart = -1;
      }
    }
    if (blockStart !== -1) {
      const text = lines.slice(blockStart, endExclusive).join("\n");
      rawBlocks.push({
        startLine: blockStart,
        endLine: endExclusive - 1,
        ignored: false,
        anchorKey: `comment_block:${normalizeSql(text).toLowerCase()}`,
      });
    }
  };

  for (const stmt of statements) {
    if (stmt.startLine > cursorLine) {
      pushCommentBlocks(stmt.startLine);
    }
    rawBlocks.push({
      startLine: stmt.startLine,
      endLine: stmt.endLine,
      ignored: matchesSchemaDiffFilter(stmt.text, config),
      anchorKey: getStatementAnchorKey(stmt.text),
    });
    cursorLine = Math.max(cursorLine, stmt.endLine + 1);
  }
  if (cursorLine < lines.length) {
    pushCommentBlocks(lines.length);
  }

  const items: SchemaItem[] = [];
  let prevEndLine = -1;
  for (const block of rawBlocks) {
    const leadingBlankIndices: number[] = [];
    for (let l = prevEndLine + 1; l < block.startLine; l += 1) {
      if (lines[l].trim() === "") {
        leadingBlankIndices.push(l);
      }
    }
    const lineIndices: number[] = [];
    for (let l = block.startLine; l <= block.endLine; l += 1) {
      lineIndices.push(l);
    }
    items.push({
      lines: lineIndices.map((idx) => lines[idx]),
      lineIndices,
      leadingBlankIndices,
      ignored: block.ignored,
      anchorKey: block.anchorKey,
    });
    prevEndLine = block.endLine;
  }

  return items;
}

function matchAnchorItems(
  origItems: SchemaItem[],
  modItems: SchemaItem[]
): Array<[number, number]> {
  const modByKey = new Map<string, number[]>();
  for (let m = 0; m < modItems.length; m += 1) {
    const item = modItems[m];
    if (item.ignored) continue;
    const list = modByKey.get(item.anchorKey);
    if (list) {
      list.push(m);
    } else {
      modByKey.set(item.anchorKey, [m]);
    }
  }

  const nodes: Array<{ origIdx: number; modIdx: number; prev: number }> = [];
  const tails: number[] = [];

  for (let o = 0; o < origItems.length; o += 1) {
    const item = origItems[o];
    if (item.ignored) continue;
    const matches = modByKey.get(item.anchorKey);
    if (!matches) continue;

    for (let k = matches.length - 1; k >= 0; k -= 1) {
      const m = matches[k];
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (nodes[tails[mid]].modIdx < m) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      const prev = lo > 0 ? tails[lo - 1] : -1;
      const nodeIdx = nodes.length;
      nodes.push({ origIdx: o, modIdx: m, prev });
      tails[lo] = nodeIdx;
    }
  }

  if (tails.length === 0) return [];
  const result: Array<[number, number]> = [];
  let cur = tails[tails.length - 1];
  while (cur !== -1) {
    result.push([nodes[cur].origIdx, nodes[cur].modIdx]);
    cur = nodes[cur].prev;
  }
  result.reverse();
  return result;
}

type LineOrigin =
  | { source: "original" }
  | { source: "modified"; fullLineIndex: number };

interface AlignedSchemaResult {
  text: string;
  lines: string[];
  origins: LineOrigin[];
}

function alignModifiedToOriginal(
  originalSchema: string,
  modifiedSchema: string,
  config: SchemaDiffFilterConfig
): AlignedSchemaResult {
  const modNormalized = modifiedSchema.replace(/\r\n?/g, "\n");
  if (!hasActiveSchemaDiffFilters(config)) {
    const lines = modNormalized === "" ? [] : modNormalized.split("\n");
    return {
      text: modifiedSchema,
      lines,
      origins: lines.map((_, idx) => ({
        source: "modified",
        fullLineIndex: idx,
      })),
    };
  }

  const origNormalized = originalSchema.replace(/\r\n?/g, "\n");
  const origItems = parseSchemaItems(origNormalized, config);
  const modItems = parseSchemaItems(modNormalized, config);
  const origUsesBlankLines = origItems.some(
    (item) => item.leadingBlankIndices.length > 0
  );

  const pairs = matchAnchorItems(origItems, modItems);
  const sentinels: Array<[number, number]> = [
    [-1, -1],
    ...pairs,
    [origItems.length, modItems.length],
  ];

  const outLines: string[] = [];
  const outOrigins: LineOrigin[] = [];
  let lastSource: "original" | "modified" | undefined;

  const pushOriginalBlanks = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      outLines.push("");
      outOrigins.push({ source: "original" });
    }
  };

  const pushItem = (
    item: SchemaItem,
    source: "original" | "modified",
    blankCountOverride?: number,
    preserveTopBlanks = false
  ) => {
    const targetBlanks =
      blankCountOverride !== undefined
        ? blankCountOverride
        : item.leadingBlankIndices.length;

    if (outLines.length > 0 || preserveTopBlanks) {
      if (source === "original") {
        pushOriginalBlanks(targetBlanks);
      } else if (
        item.leadingBlankIndices.length === targetBlanks &&
        targetBlanks > 0
      ) {
        for (const blankIdx of item.leadingBlankIndices) {
          outLines.push("");
          outOrigins.push({ source: "modified", fullLineIndex: blankIdx });
        }
      } else if (targetBlanks > 0) {
        pushOriginalBlanks(targetBlanks);
      } else if (
        outLines.length > 0 &&
        blankCountOverride === undefined &&
        lastSource === "original" &&
        origUsesBlankLines
      ) {
        pushOriginalBlanks(1);
      }
    }

    for (let k = 0; k < item.lines.length; k += 1) {
      outLines.push(item.lines[k]);
      outOrigins.push(
        source === "original"
          ? { source: "original" }
          : { source: "modified", fullLineIndex: item.lineIndices[k] }
      );
    }
    lastSource = source;
  };

  for (let p = 0; p < sentinels.length - 1; p += 1) {
    const [oStart, mStart] = sentinels[p];
    const [oEnd, mEnd] = sentinels[p + 1];

    // Keep ignored statements from the original schema so no deletion diff appears.
    for (let o = oStart + 1; o < oEnd; o += 1) {
      if (origItems[o].ignored) {
        pushItem(origItems[o], "original", undefined, o === 0);
      }
    }

    // Keep non-ignored statements added in the modified schema.
    for (let m = mStart + 1; m < mEnd; m += 1) {
      if (!modItems[m].ignored) {
        pushItem(modItems[m], "modified", undefined, m === 0);
      }
    }

    // Emit the matched anchor from modified, preserving original's leading spacing.
    if (oEnd < origItems.length && mEnd < modItems.length) {
      pushItem(
        modItems[mEnd],
        "modified",
        origItems[oEnd].leadingBlankIndices.length,
        oEnd === 0
      );
    }
  }

  if (outLines.length > 0 && origItems.length > 0) {
    const origLines = origNormalized.split("\n");
    const lastOrigLineIndices = origItems[origItems.length - 1].lineIndices;
    const lastOrigEndLine = lastOrigLineIndices[lastOrigLineIndices.length - 1];
    const origTrailingBlanks = origLines.length - 1 - lastOrigEndLine;

    const modLines = modNormalized.split("\n");
    const lastModEndLine =
      modItems.length > 0
        ? modItems[modItems.length - 1].lineIndices[
            modItems[modItems.length - 1].lineIndices.length - 1
          ]
        : -1;
    const modTrailingBlanks =
      modItems.length > 0 ? modLines.length - 1 - lastModEndLine : 0;

    for (let i = 0; i < origTrailingBlanks; i += 1) {
      outLines.push("");
      outOrigins.push(
        i < modTrailingBlanks
          ? { source: "modified", fullLineIndex: lastModEndLine + 1 + i }
          : { source: "original" }
      );
    }
  }

  return {
    text: outLines.join("\n"),
    lines: outLines,
    origins: outOrigins,
  };
}

export function applySchemaDiffFilter(
  originalSchema: string,
  modifiedSchema: string,
  config: SchemaDiffFilterConfig
): string {
  if (!hasActiveSchemaDiffFilters(config)) {
    return modifiedSchema;
  }
  return alignModifiedToOriginal(originalSchema, modifiedSchema, config).text;
}

export function patchFilteredSchemaEdit(
  originalSchema: string,
  fullModifiedSchema: string,
  nextFilteredModifiedSchema: string,
  config: SchemaDiffFilterConfig
): string {
  if (!hasActiveSchemaDiffFilters(config)) {
    return nextFilteredModifiedSchema;
  }

  const { lines: prevFilteredLines, origins } = alignModifiedToOriginal(
    originalSchema,
    fullModifiedSchema,
    config
  );
  const fullLines = fullModifiedSchema.replace(/\r\n?/g, "\n").split("\n");
  const usedModLines = new Set<number>();
  for (const origin of origins) {
    if (origin.source === "modified") {
      usedModLines.add(origin.fullLineIndex);
    }
  }

  const normalizedNext = nextFilteredModifiedSchema.replace(/\r\n?/g, "\n");
  const nextFilteredLines =
    normalizedNext === "" ? [] : normalizedNext.split("\n");

  const minLen = Math.min(prevFilteredLines.length, nextFilteredLines.length);
  let prefixLen = 0;
  while (
    prefixLen < minLen &&
    prevFilteredLines[prefixLen] === nextFilteredLines[prefixLen]
  ) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    prevFilteredLines[prevFilteredLines.length - 1 - suffixLen] ===
      nextFilteredLines[nextFilteredLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const startV = prefixLen;
  const endV = prevFilteredLines.length - suffixLen;
  const replacement = nextFilteredLines.slice(
    prefixLen,
    nextFilteredLines.length - suffixLen
  );

  const modOriginsInRange = origins
    .slice(startV, endV)
    .filter(
      (origin): origin is { source: "modified"; fullLineIndex: number } =>
        origin.source === "modified"
    );

  if (modOriginsInRange.length > 0) {
    const startFull = modOriginsInRange[0].fullLineIndex;
    const endFull =
      modOriginsInRange[modOriginsInRange.length - 1].fullLineIndex + 1;
    const preservedHidden: string[] = [];
    for (let k = startFull; k < endFull; k += 1) {
      if (!usedModLines.has(k)) {
        preservedHidden.push(fullLines[k]);
      }
    }
    return [
      ...fullLines.slice(0, startFull),
      ...replacement,
      ...preservedHidden,
      ...fullLines.slice(endFull),
    ].join("\n");
  }

  let prevModIdx: number | undefined;
  for (let i = startV - 1; i >= 0; i -= 1) {
    if (origins[i].source === "modified") {
      prevModIdx = i;
      break;
    }
  }
  let nextModIdx: number | undefined;
  for (let i = startV; i < origins.length; i += 1) {
    if (origins[i].source === "modified") {
      nextModIdx = i;
      break;
    }
  }

  const prevModOrigin =
    prevModIdx !== undefined ? origins[prevModIdx] : undefined;
  const nextModOrigin =
    nextModIdx !== undefined ? origins[nextModIdx] : undefined;
  const lowerBound =
    prevModOrigin?.source === "modified" ? prevModOrigin.fullLineIndex + 1 : 0;
  const upperBound =
    nextModOrigin?.source === "modified"
      ? nextModOrigin.fullLineIndex
      : fullLines.length;

  const origLinesBefore =
    startV - (prevModIdx !== undefined ? prevModIdx + 1 : 0);
  const origLinesAfter = (nextModIdx ?? origins.length) - startV;
  const targetIndex =
    origLinesBefore > 0 && origLinesAfter === 0 ? upperBound : lowerBound;

  return [
    ...fullLines.slice(0, targetIndex),
    ...replacement,
    ...fullLines.slice(targetIndex),
  ].join("\n");
}

export function filterGeneratedDDL(
  ddl: string,
  config: SchemaDiffFilterConfig
): string {
  if (!ddl || !hasActiveSchemaDiffFilters(config)) {
    return ddl;
  }
  return filterTextWithLineMap(ddl, (stmt) =>
    matchesSchemaDiffFilter(stmt, config)
  ).text;
}

export function patchFilteredDDLEdit(
  fullDDL: string,
  nextFilteredDDL: string,
  config: SchemaDiffFilterConfig
): string {
  if (!hasActiveSchemaDiffFilters(config)) {
    return nextFilteredDDL;
  }
  return patchFilteredTextEdit(fullDDL, nextFilteredDDL, (stmt) =>
    matchesSchemaDiffFilter(stmt, config)
  );
}
