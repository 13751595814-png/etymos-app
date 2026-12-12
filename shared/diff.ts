import type { DiffSegment } from './types.js';

function markPair(left: string[], right: string[], leftDiff: boolean[], rightDiff: boolean[]) {
  if (left.length === right.length) {
    // Positional alignment keeps a substitution or a shifted run visible.
    left.forEach((char, index) => {
      if (char !== right[index]) leftDiff[index] = rightDiff[index] = true;
    });
    return;
  }

  // Match the longest common subsequence when a letter has been inserted or deleted.
  const lcs = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      lcs[i][j] = left[i] === right[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      i++;
      j++;
    } else if (j === right.length || (i < left.length && lcs[i + 1][j] > lcs[i][j + 1])) {
      leftDiff[i++] = true;
    } else {
      rightDiff[j++] = true;
    }
  }
}

export function computeConfusableDiffs(words: string[]): Record<string, DiffSegment[]> {
  const unique = [...new Set(words)];
  const letters = unique.map(word => Array.from(word));
  const differences = letters.map(word => word.map(() => false));
  for (let i = 0; i < letters.length; i++) {
    for (let j = i + 1; j < letters.length; j++) {
      markPair(letters[i], letters[j], differences[i], differences[j]);
    }
  }
  return Object.fromEntries(unique.map((word, index) => {
    const segments: DiffSegment[] = [];
    letters[index].forEach((char, position) => {
      const isDiff = differences[index][position];
      const previous = segments.at(-1);
      if (previous?.isDiff === isDiff) previous.text += char;
      else segments.push({ text: char, isDiff });
    });
    return [word, segments];
  }));
}
