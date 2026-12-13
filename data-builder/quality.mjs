import { sourceLines } from './content.mjs';

export const hanLength = value => typeof value === 'string' ? (value.match(/\p{Script=Han}/gu)?.length ?? 0) : 0;
export const isTemplatedExam = value => /the short passage gives a specific example/iu.test(value ?? '');
export const maxOpeningShare = 0.05;
export const attestedGaokaoWords = new Set(sourceLines('gaokao-attestation.txt').map(line => line.split('|')[0]));

export function topStoryOpening(words) {
  const counts = new Map();
  for (const { memoryStory } of words) {
    const opening = [...(typeof memoryStory === 'string' ? memoryStory.trim() : '')].slice(0, 4).join('');
    counts.set(opening, (counts.get(opening) ?? 0) + 1);
  }
  const [opening, count] = [...counts].sort(([, a], [, b]) => b - a)[0] ?? ['', 0];
  return { opening, count, share: words.length ? count / words.length : 0 };
}
