import { selectedGroups, sourceLines } from './content.mjs';
import { hanLength } from './quality.mjs';

const linesByWord = file => new Map(sourceLines(file).map(line => line.split('|')));
const scenes = linesByWord('memory-cues.txt');
const polysemy = linesByWord('memory-polysemy.txt');
const contrastGroups = new Map(selectedGroups.flatMap(group => group.members.map(member => [member.spelling, group])));
const fits = story => hanLength(story) >= 50 && [...story].length <= 80;
const finish = text => /[。？！]$/.test(text) ? text : text + '。';
// Reject instructional wrappers and retain complete sentences in their original order.
const wrapper = /^(?:我们在课堂上讨论了这个例句|这篇文章较为详细地讨论了|这段描述很)|文章举例说明/u;

function anchors(texts) {
  const candidates = texts.filter(Boolean).flatMap(text => {
    const clean = text.trim().replace(/^[“"']|[”"']$/g, '');
    if (wrapper.test(clean)) return [];
    return [clean, ...(clean.match(/[^。！？]+[。！？]/gu) ?? [])].map(finish);
  });
  return [...new Set(candidates)].filter(text => hanLength(text) >= 2 && text.length <= 64);
}

// The situation comes from the headword's own bilingual examples. The
// questions ask the learner to recover its meaning from something in the scene.
const recall = [
  meaning => `讲给没见过这一幕的人听时，先把事情说清，再想想用“${meaning}”概括的是其中哪一处。`,
  meaning => `如果要把这件事画下来，哪一个细节最值得留下？那一笔应该让旁人也能猜出“${meaning}”的意思。`,
  meaning => `第二天有人问起，只需把当时最要紧的一点说出来。“${meaning}”正好让人听懂发生了什么。`,
  meaning => `想起当时的细节时，能不能换一句话说清“${meaning}”？试着把人物、事物或动作说得再明确一点。`,
  meaning => `假设有人只听见了后半句话，你会补上什么细节，才能让对方也弄明白这里的“${meaning}”？`,
  meaning => `把这句话用自己的话复述一遍。只要关键细节还在，就能从这件事里听出“${meaning}”。`,
  meaning => `回忆一下，眼前什么细节最能说明“${meaning}”？下次听见这个词，可以先从那一点想起。`,
  meaning => `一个在场的人记下了这件事，过些日子再读，凭那几个具体细节还会想起“${meaning}”。`,
  meaning => `如果这是语音留言，你会在哪一个词上停顿？那个停顿会让别人留意“${meaning}”所指的事情。`,
  meaning => `换一种语气再讲一遍这件事，看看哪些细节必须说出来，听的人才能明白什么叫“${meaning}”。`,
  meaning => `在日记里写到这里时，留一个当时看得见或听得见的细节，让读的人自己体会“${meaning}”。`,
  meaning => `这里的“${meaning}”有了具体的来由。把那一刻再说一遍，让听的人也能想见事情经过。`,
  meaning => `这就让“${meaning}”有了一个能复述的场景。以后再遇到这一用法，可以回想这件事。`,
  meaning => `可以把当时的细节连起来说，等讲完这件事，再用“${meaning}”说出句中的意思。`,
  meaning => `眼前这段情景，让人很自然地体会到“${meaning}”。`,
  meaning => `如果这是对话中的一句，想想前面可能问了什么，下一句又会怎样接下去。把答案连起来讲一遍，就能从整段话里听出“${meaning}”的意思。`,
  meaning => `同一句话听过一次不容易忘的时候，往往是因为想得起它在什么地方说、当时有谁在场。给这句话补上那个场合，再找出“${meaning}”指的是什么。`,
];

function firstStory(openings, endings, seed) {
  for (const opening of openings) {
    for (let index = 0; index < endings.length; index++) {
      const story = opening + endings[(seed + index) % endings.length];
      if (fits(story)) return story;
    }
  }
}

export function memoryStory({ word, meaning, examples, root, supplied, collocation, seed, distance }) {
  if (supplied && fits(supplied)) return supplied;
  const senses = polysemy.get(word);
  if (senses && fits(senses)) return senses;
  const situations = anchors([scenes.get(word), examples.examZh, examples.clozeZh, examples.dailyZh]);

  const group = contrastGroups.get(word);
  const member = group?.members.find(item => item.spelling === word);
  const similar = group?.members.find(item => item !== member &&
    (distance(item.spelling, word) <= 2 || item.spelling.startsWith(word) || word.startsWith(item.spelling)));
  if (similar) {
    const story = firstStory(anchors([member.translationZh, ...situations]), [
      `这里的 ${word} 指“${member.shortContrast}”。换成形近的 ${similar.spelling} 就成了“${similar.shortContrast}”，与句中的事物对不上。`,
      `拼写相近的两词可用词义分开：${word} 对应“${member.shortContrast}”，${similar.spelling} 对应“${similar.shortContrast}”。想想现场是哪一种情况。`,
      `再碰到这两个拼写时，先问句中需要“${member.shortContrast}”还是“${similar.shortContrast}”。读清动作和对象，就知道此处该选前一个词。`,
    ], seed);
    if (story) return story;
  }

  if (collocation && (!root || seed % 2 === 0)) {
    const { phrase, translation, gloss } = collocation;
    const story = firstStory(anchors([translation]), [
      `这一处用到 ${phrase}，意思是“${gloss}”。顺着句中的人和事来理解，整组词可以作为一句话的一部分一起说出来。`,
      `换一个人来转述，也可以把“${gloss}”整个意思用同一组词说出来。留意原句中哪几处词要连在一起。`,
      `这时说“${gloss}”离不开几个常连用的词。试把句子换个说法，保留这组搭配，看看它所指的事会不会变。`,
    ], seed);
    if (story) return story;
  }

  if (root) {
    const story = firstStory(situations, [
      `把 ${root.text} 的“${root.meaning}”和句中的“${meaning}”放在一起看。前者指出老词的来路，后者说明到了这个场合用法怎样落地。`,
      `词里还能看见表示“${root.meaning}”的 ${root.text}。从老词到这里的“${meaning}”，可以借句中给出的具体情形连起来理解。`,
      `读完再回头看拼写，${root.text} 是词族里表示“${root.meaning}”的部分。它提供词源线索，眼前这一幕则告诉人此处怎样理解。`,
      `词形中还留着“${root.meaning}”的旧线索，如今到了这个场景，句中所说的事情可以用“${meaning}”来概括。`,
    ], seed);
    if (story) return story;
  }

  const sameSense = situations.filter(scene => scene.includes(meaning));
  if (sameSense.length > 1) {
    const story = firstStory([sameSense[0]], [`另一种情形也用到这层意思。${sameSense[1]}`], seed);
    if (story) return story;
  }
  const story = firstStory(situations, recall.map(ending => ending(meaning)), seed);
  if (story) return story;
  throw new Error(`No complete 50–80-character memory story for ${word}`);
}
