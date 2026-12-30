// The two cement makers Ёрдамчи knows by name in every language, script and with typos.
// In working text a maker becomes a marker («ъмохир»): no word starts with «ъ», so a marker
// is never taken for a buyer such as «Тоҳир» or for «моҳи» (month).

const makers = [
  { mark: 'ъхуаксин', name: 'Хуаксин', first: /^[хгк]/, last: 'н', spellings: [['хуаксин', 2], ['хуахин', 1]] },
  { mark: 'ъмохир', name: 'Мохир', first: /^м/, last: 'р', spellings: [['мохир', 1]] },
] as const;

export const makerMarks: readonly string[] = makers.map((maker) => maker.mark);
export const makerName = (mark: string) => makers.find((maker) => maker.mark === mark)?.name ?? mark;
export const makersIn = (text: string) => makerMarks.filter((mark) => text.includes(mark));

/** Edits between two words; swapped neighbours count as one. */
function typos(a: string, b: string) {
  const grid = Array.from({ length: a.length + 1 }, (_row, i) => Array.from({ length: b.length + 1 }, (_col, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) grid[i][j] = Math.min(grid[i][j], grid[i - 2][j - 2] + 1);
    }
  }
  return grid[a.length][b.length];
}

const plain = (word: string) => word.replace(/ҳ/g, 'х').replace(/қ/g, 'к').replace(/ғ/g, 'г').replace(/[ўӯ]/g, 'у').replace(/ӣ/g, 'и');

// Case endings of a thing. «-га» and «-у» are left out: «Мохирга», «Мохиру» is a person.
const endings = ['', 'а', 'ом', 'и', 'ро', 'ни', 'дан', 'да', 'нинг'];

/** Marker of the maker written in one normalised word. */
export function makerOf(word: string): string | undefined {
  const base = plain(word);
  for (const ending of endings) {
    if (!base.endsWith(ending)) continue;
    const root = base.slice(0, base.length - ending.length).replace(/кх/g, 'х').replace(/(.)\1+/g, '$1').replace(/нг$/, 'н');
    for (const maker of makers) {
      if (maker.first.test(root) && root.endsWith(maker.last) && maker.spellings.some(([spelling, limit]) => typos(root, spelling) <= limit)) return maker.mark;
    }
  }
  return undefined;
}

// «Мохир М400» is a grade, «Мохир 100 халта» a quantity.
const gradeAfter = /^[\s-]*(?:м[\s-]?\d{3}|\d{3}(?!\d|\s*(?:халт|меш|қоп|коп|тон|т\s)))/;

const letters = 'а-яўқғҳӣӯҷ';

/** Replaces makers in normalised text. `isParty` tells a known client or supplier, `otherBrand` a different brand in the text. */
export function markMakers(text: string, isParty: (word: string) => boolean = () => false, otherBrand: (rest: string) => boolean = () => false) {
  const joined = text.replace(new RegExp(`(^|[^${letters}])([хҳ]уа)[\\s-]+(ксин|син|хин|шин)`, 'g'), '$1$2$3');
  return joined.replace(new RegExp(`[${letters}]+`, 'g'), (word, at: number) => {
    const mark = makerOf(word);
    if (!mark) return word;
    const before = joined.slice(0, at);
    const after = joined.slice(at + word.length);
    if (/(^|\s)(ба|барои|для)\s+$/.test(before)) return word;
    if (!/^(мохир|хуаксин|хуахин)$/.test(plain(word)) && isParty(word)) return word;
    // «аз Хуаксин 100 халта М400 омад»: here the maker is the supplier and М400 the brand.
    const source = /(^|\s)(аз|от|из|завод\S*|корхона\S*)\s+$/.test(before) || /дан$/.test(word) || /^\s+(завод|корхона)/.test(after);
    if (source && !gradeAfter.test(after) && otherBrand(`${before} ${after}`)) return word;
    return mark;
  });
}
