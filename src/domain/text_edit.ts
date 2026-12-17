/**
 * Plans the smallest replacements that turn one text into another.
 *
 * Canva's `RichtextRange.replaceText` gives replaced characters the
 * formatting of the text they replace, and leaves every other character
 * alone. Replacing only what changed (e.g. "4" → "5" and "99" → "49" in
 * "$4.99", rather than the whole text) keeps fonts, sizes, colours and the
 * mixed formatting of prices exactly as designed.
 *
 * Offsets are UTF-16 code units, like JavaScript string indexes and Canva's
 * text bounds.
 */

export type TextEdit = {
  /** Start in the ORIGINAL text. */
  index: number;
  /** Characters of the original text to replace. */
  length: number;
  /** Replacement characters. */
  text: string;
};

/**
 * Splits text into words, numbers, single CJK characters, runs of spaces
 * and single other characters, so diffs line up with what people edit.
 */
export function tokenize(text: string): string[] {
  return (
    text.match(
      /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\d+|[^\P{L}\p{Script=Han}]+|\s+|./gsu,
    ) ?? []
  );
}

/** Token-level LCS table is quadratic; above this, diff by characters. */
const MAX_TOKENS = 400;

type Hunk = {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
};

/** Hunks of change between two token lists, as character ranges. */
function tokenHunks(a: string[], b: string[]): Hunk[] {
  const n = a.length;
  const m = b.length;
  // lcs[i][j] = LCS length of a[i..] and b[j..]
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--) {
    const row = lcs[i] as number[];
    const next = lcs[i + 1] as number[];
    for (let j = m - 1; j >= 0; j--) {
      row[j] =
        a[i] === b[j]
          ? (next[j + 1] as number) + 1
          : Math.max(next[j] as number, row[j + 1] as number);
    }
  }

  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  let oldPos = 0;
  let newPos = 0;
  let open: Hunk | undefined;
  const close = () => {
    if (open) hunks.push(open);
    open = undefined;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      close();
      oldPos += (a[i] as string).length;
      newPos += (b[j] as string).length;
      i++;
      j++;
      continue;
    }
    open ??= {
      oldStart: oldPos,
      oldEnd: oldPos,
      newStart: newPos,
      newEnd: newPos,
    };
    const down = i < n ? (lcs[i + 1]?.[j] ?? 0) : -1;
    const right = j < m ? (lcs[i]?.[j + 1] ?? 0) : -1;
    if (i < n && down >= right) {
      oldPos += (a[i] as string).length;
      open.oldEnd = oldPos;
      i++;
    } else {
      newPos += (b[j] as string).length;
      open.newEnd = newPos;
      j++;
    }
  }
  close();
  return hunks;
}

/** One hunk from the common prefix and suffix, for very long texts. */
function charHunk(a: string, b: string): Hunk[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return start === endA && start === endB
    ? []
    : [{ oldStart: start, oldEnd: endA, newStart: start, newEnd: endB }];
}

/** Token boundaries (character offsets) of a text. */
function boundaries(tokens: string[]): number[] {
  const out = [0];
  for (const t of tokens) out.push((out[out.length - 1] as number) + t.length);
  return out;
}

/**
 * Pure insertions and deletions are widened by one neighbouring unchanged
 * token, so every replacement both covers existing characters (whose
 * formatting the new text takes) and writes at least one character.
 */
function widen(h: Hunk, oldBounds: number[], oldLength: number): Hunk {
  const insertion = h.oldStart === h.oldEnd;
  const deletion = h.newStart === h.newEnd;
  if (!insertion && !deletion) return h;
  const prev = [...oldBounds].reverse().find((p) => p < h.oldStart);
  const next = oldBounds.find((p) => p > h.oldEnd);
  // Insertions take the formatting of the text before them (like typing);
  // deletions merge with the text after them.
  const preferPrev = insertion;
  if ((preferPrev && prev != null) || next == null) {
    if (prev == null) return h;
    const d = h.oldStart - prev;
    return { ...h, oldStart: prev, newStart: h.newStart - d };
  }
  const d = Math.min(next, oldLength) - h.oldEnd;
  return { ...h, oldEnd: h.oldEnd + d, newEnd: h.newEnd + d };
}

/** Merges hunks that touch or overlap after widening. */
function mergeHunks(hunks: Hunk[]): Hunk[] {
  const sorted = [...hunks].sort((x, y) => x.oldStart - y.oldStart);
  const out: Hunk[] = [];
  for (const h of sorted) {
    const last = out[out.length - 1];
    if (last && h.oldStart <= last.oldEnd) {
      last.oldEnd = Math.max(last.oldEnd, h.oldEnd);
      last.newEnd = Math.max(last.newEnd, h.newEnd);
    } else {
      out.push({ ...h });
    }
  }
  return out;
}

/**
 * The replacements that turn `before` into `after`, in ascending order of
 * index. Indexes refer to `before`; apply them from the last to the first
 * (see `orderForApply`) so earlier indexes stay valid.
 */
export function planTextEdits(before: string, after: string): TextEdit[] {
  if (before === after) return [];
  if (before === "") return [{ index: 0, length: 0, text: after }];
  const a = tokenize(before);
  const b = tokenize(after);
  const raw =
    a.length > MAX_TOKENS || b.length > MAX_TOKENS
      ? charHunk(before, after)
      : tokenHunks(a, b);
  const bounds = boundaries(a);
  const hunks = mergeHunks(raw.map((h) => widen(h, bounds, before.length)));
  return hunks.map((h) => ({
    index: h.oldStart,
    length: h.oldEnd - h.oldStart,
    text: after.slice(h.newStart, h.newEnd),
  }));
}

/**
 * Splits same-length replacements at formatting boundaries, so that e.g.
 * "3.99" written over a big "3" and small ".99" keeps both sizes.
 * `regionLengths` are the lengths of the text's formatting regions in order.
 */
export function splitAtRegions(
  edits: readonly TextEdit[],
  regionLengths: readonly number[],
): TextEdit[] {
  const starts = boundaries(regionLengths.map((n) => "x".repeat(n)));
  return edits.flatMap((e) => {
    if (e.length !== e.text.length || e.length === 0) return [e];
    const cuts = starts.filter((p) => p > e.index && p < e.index + e.length);
    if (cuts.length === 0) return [e];
    const points = [e.index, ...cuts, e.index + e.length];
    return points.slice(0, -1).map((p, k) => ({
      index: p,
      length: (points[k + 1] as number) - p,
      text: e.text.slice(p - e.index, (points[k + 1] as number) - e.index),
    }));
  });
}

/** Edits sorted for applying one by one: last index first. */
export function orderForApply(edits: readonly TextEdit[]): TextEdit[] {
  return [...edits].sort((x, y) => y.index - x.index);
}

/** Applies edits to a plain string (used to check a plan). */
export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  return orderForApply(edits).reduce(
    (t, e) => t.slice(0, e.index) + e.text + t.slice(e.index + e.length),
    text,
  );
}

/**
 * Where each edit's replacement text ends up once all edits are applied:
 * its index shifted by the length changes of the edits before it.
 */
export function finalBounds(
  edits: readonly TextEdit[],
): { index: number; length: number }[] {
  return edits.map((e) => {
    const shift = edits
      .filter((o) => o.index < e.index)
      .reduce((s, o) => s + o.text.length - o.length, 0);
    return { index: e.index + shift, length: e.text.length };
  });
}
