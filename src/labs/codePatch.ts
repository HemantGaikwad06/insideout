/**
 * Safe recursive-descent expression evaluator for Break & Fix inline code editing.
 * Never calls `eval` or `new Function` — only reads explicitly whitelisted scope keys.
 */

export type EvalValue = number | boolean | string | null | undefined | EvalObject;
export interface EvalObject {
  [key: string]: EvalValue;
}

type Token =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "id"; value: string }
  | { kind: "op"; value: string }
  | { kind: "punc"; value: string };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(expr[i + 1] ?? ""))) {
      let end = i;
      while (end < expr.length && /[0-9._]/.test(expr[end])) end++;
      const num = Number(expr.slice(i, end).replace(/_/g, ""));
      if (Number.isNaN(num)) throw new Error(`Invalid number near '${expr.slice(i, end)}'`);
      tokens.push({ kind: "num", value: num });
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let end = i + 1;
      while (end < expr.length && expr[end] !== quote) end++;
      if (end >= expr.length) throw new Error("Unterminated string literal");
      tokens.push({ kind: "str", value: expr.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i;
      while (end < expr.length && /[A-Za-z0-9_$]/.test(expr[end])) end++;
      tokens.push({ kind: "id", value: expr.slice(i, end) });
      i = end;
      continue;
    }
    const three = expr.slice(i, i + 3);
    if (three === "===" || three === "!==") {
      tokens.push({ kind: "op", value: three });
      i += 3;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (["==", "!=", ">=", "<=", "&&", "||", "**"].includes(two)) {
      tokens.push({ kind: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/%><!".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i++;
      continue;
    }
    if ("().,?:".includes(ch)) {
      tokens.push({ kind: "punc", value: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported character '${ch}'`);
  }
  return tokens;
}

const MATH_WHITELIST: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
};

export function evalSafeExpr(rawCode: string, scope: EvalObject): EvalValue {
  // Strip trailing comments, optional assignment LHS (`const x = ...;` or `return ...;`)
  const stripped = rawCode
    .replace(/\/\/.*$/, "")
    .trim()
    .replace(/;$/, "")
    .trim();
  const rhs = stripped.replace(/^(const|let|var)\s+[A-Za-z0-9_$]+\s*=\s*/, "").replace(/^return\s+/, "");
  const tokens = tokenize(rhs);
  if (tokens.length === 0) throw new Error("Empty expression");

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseTernary(): EvalValue {
    const cond = parseOr();
    if (peek()?.kind === "punc" && peek()?.value === "?") {
      next();
      const tVal = parseTernary();
      const colon = next();
      if (!colon || colon.kind !== "punc" || colon.value !== ":") {
        throw new Error("Expected ':' in ternary");
      }
      const fVal = parseTernary();
      return cond ? tVal : fVal;
    }
    return cond;
  }

  function parseOr(): EvalValue {
    let left = parseAnd();
    while (peek()?.kind === "op" && peek()?.value === "||") {
      next();
      const right = parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  function parseAnd(): EvalValue {
    let left = parseEq();
    while (peek()?.kind === "op" && peek()?.value === "&&") {
      next();
      const right = parseEq();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  function parseEq(): EvalValue {
    let left = parseCmp();
    while (peek()?.kind === "op" && ["===", "!==", "==", "!="].includes(peek()!.value as string)) {
      const op = next().value;
      const right = parseCmp();
      if (op === "===" || op === "==") left = left === right;
      else left = left !== right;
    }
    return left;
  }

  function parseCmp(): EvalValue {
    let left = parseAdd();
    while (peek()?.kind === "op" && [">", "<", ">=", "<="].includes(peek()!.value as string)) {
      const op = next().value;
      const right = parseAdd();
      const l = Number(left);
      const r = Number(right);
      if (op === ">") left = l > r;
      else if (op === "<") left = l < r;
      else if (op === ">=") left = l >= r;
      else left = l <= r;
    }
    return left;
  }

  function parseAdd(): EvalValue {
    let left = parseMul();
    while (peek()?.kind === "op" && ["+", "-"].includes(peek()!.value as string)) {
      const op = next().value;
      const right = parseMul();
      if (op === "+" && (typeof left === "string" || typeof right === "string")) {
        left = String(left ?? "") + String(right ?? "");
      } else {
        left = op === "+" ? Number(left) + Number(right) : Number(left) - Number(right);
      }
    }
    return left;
  }

  function parseMul(): EvalValue {
    let left = parsePow();
    while (peek()?.kind === "op" && ["*", "/", "%"].includes(peek()!.value as string)) {
      const op = next().value;
      const right = parsePow();
      if (op === "*") left = Number(left) * Number(right);
      else if (op === "/") left = Number(left) / Number(right);
      else left = Number(left) % Number(right);
    }
    return left;
  }

  function parsePow(): EvalValue {
    const base = parseUnary();
    if (peek()?.kind === "op" && peek()?.value === "**") {
      next();
      const exp = parsePow();
      return Number(base) ** Number(exp);
    }
    return base;
  }

  function parseUnary(): EvalValue {
    if (peek()?.kind === "op" && peek()?.value === "-") {
      next();
      return -Number(parseUnary());
    }
    if (peek()?.kind === "op" && peek()?.value === "!") {
      next();
      return !parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix(): EvalValue {
    let val = parsePrimary();
    while (peek()?.kind === "punc" && (peek()?.value === "." || peek()?.value === "(")) {
      const p = next();
      if (p.value === ".") {
        const prop = next();
        if (!prop || prop.kind !== "id") throw new Error("Expected property name");
        if (val && typeof val === "object") {
          val = (val as EvalObject)[prop.value];
        } else {
          val = undefined;
        }
      } else if (p.value === "(") {
        const args: EvalValue[] = [];
        if (!(peek()?.kind === "punc" && peek()?.value === ")")) {
          while (true) {
            args.push(parseTernary());
            if (peek()?.kind === "punc" && peek()?.value === ",") {
              next();
            } else {
              break;
            }
          }
        }
        const close = next();
        if (!close || close.kind !== "punc" || close.value !== ")") {
          throw new Error("Expected ')'");
        }
        if (typeof val === "function") {
          val = (val as (...a: number[]) => number)(...args.map(Number));
        } else {
          throw new Error("Attempted to call non-whitelisted function");
        }
      }
    }
    return val;
  }

  function parsePrimary(): EvalValue {
    const t = next();
    if (!t) throw new Error("Unexpected end of expression");
    if (t.kind === "num") return t.value;
    if (t.kind === "str") return t.value;
    if (t.kind === "punc" && t.value === "(") {
      const inner = parseTernary();
      const close = next();
      if (!close || close.kind !== "punc" || close.value !== ")") {
        throw new Error("Missing ')'");
      }
      return inner;
    }
    if (t.kind === "id") {
      if (t.value === "true") return true;
      if (t.value === "false") return false;
      if (t.value === "null") return null;
      if (t.value === "undefined") return undefined;
      if (t.value === "Math") return MATH_WHITELIST as unknown as EvalObject;
      if (t.value === "String") return ((x: unknown) => String(x)) as unknown as EvalValue;
      if (t.value === "Number") return ((x: unknown) => Number(x)) as unknown as EvalValue;
      if (Object.prototype.hasOwnProperty.call(scope, t.value)) {
        return scope[t.value];
      }
      throw new Error(`Unknown identifier '${t.value}'`);
    }
    throw new Error(`Unexpected token '${String(t.value)}'`);
  }

  const out = parseTernary();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token '${String(tokens[pos].value)}'`);
  }
  return out;
}
