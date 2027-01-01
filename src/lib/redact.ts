// Finds private text in a screenshot so it can be blacked out: account name, clan name, player and clan tags.
// Text recognition runs in the browser (the picture is not sent anywhere); it can miss things, so a person always checks.
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Word = { text: string; bbox: Box };

const clean = (s: string) => s.toLowerCase().replace(/o/g, '0').replace(/[il|]/g, '1').replace(/[^\p{L}\p{N}]/gu, '');

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const isTag = (text: string) =>
  /#\s*[0-9a-z]{3,}/i.test(text) || /^[0289PYLQGRJCUVO]{7,}$/.test(text.replace(/[^0-9A-Z]/g, ''));

// `lines` are the recognised lines of words; `names` are the account and clan names to hide.
export function findPrivate(lines: Word[][], names: string[]): Box[] {
  const wanted = names.map(clean).filter((n) => n.length >= 2);
  const boxes: Box[] = [];
  for (const words of lines) {
    words.forEach((word, i) => {
      if (isTag(word.text)) boxes.push(word.bbox);
      if (word.text.trim() === '#' && words[i + 1]) boxes.push(word.bbox, words[i + 1].bbox);
    });
    // names may be several words, so try every short run of words
    for (let from = 0; from < words.length; from++)
      for (let to = from + 1; to <= Math.min(words.length, from + 5); to++) {
        const run = words.slice(from, to);
        const seen = clean(run.map((w) => w.text).join(''));
        const hit = wanted.some((n) => distance(seen, n) <= Math.floor(n.length / 5) || (to === from + 1 && n.length >= 4 && seen.includes(n)));
        if (hit) boxes.push(...run.map((w) => w.bbox));
      }
  }
  return boxes;
}

// The game writes in white with a dark outline; keeping only near-white pixels helps recognition a lot.
function prepared(image: ImageBitmap, scale: number, whiteText: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (whiteText) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const p = data.data;
    for (let i = 0; i < p.length; i += 4) {
      const v = Math.min(p[i], p[i + 1], p[i + 2]) > 200 ? 0 : 255;
      p[i] = p[i + 1] = p[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
  }
  return canvas;
}

export async function detectPrivate(source: Blob, names: string[]): Promise<Box[]> {
  const { createWorker, PSM } = await import('tesseract.js');
  const image = await createImageBitmap(source);
  const scale = image.width < 1800 ? 2 : 1;
  const worker = await createWorker('eng');
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const boxes: Box[] = [];
    for (const whiteText of [false, true]) {
      const { data } = await worker.recognize(prepared(image, scale, whiteText), {}, { blocks: true });
      const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words)));
      boxes.push(...findPrivate(lines, names));
    }
    // back to the picture's own size, with a margin for outlines
    return boxes.map((b) => {
      const pad = (b.y1 - b.y0) * 0.25;
      return { x0: (b.x0 - pad) / scale, y0: (b.y0 - pad) / scale, x1: (b.x1 + pad) / scale, y1: (b.y1 + pad) / scale };
    });
  } finally {
    await worker.terminate();
  }
}
