// All catalog data is generated from the locally selected archive, never fetched.
export const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s，。！？、：；,.!?:;“”‘’'"《》〈〉（）()【】\[\]—–_-]/g, '');
export const stripPrefix = value => value.replace(/^\s*\d+\s*[.、_-]?\s*/, '').trim();
export function collection(book) {
  const b = normalize(book);
  if (/efc|新音频/.test(b)) return 'efc';
  if (/练习部分|练习册|workbook|practicebook|exercisebook/.test(b)) return 'practice';
  if (/课本|教材|教科书|textbook/.test(b)) return 'textbook';
  return b;
}
export function bookLabel(book) {
  return { efc: '4A EFC 新音频', practice: '英语练习部分', textbook: '英语课本配套音频' }[collection(book)] || book;
}
export const translations = {
  'topic words': ['主题词汇', '主题单词', '单元词汇'],
  'chant time': ['歌谣时间', '歌谣'], 'fun time': ['趣味时间', '趣味活动'],
  'talking time': ['口语时间', '对话时间', '口语'], 'reading time': ['阅读时间', '阅读'],
  'story time': ['故事时间', '故事'], 'rhyme time': ['韵律时间', '韵律'],
  'song time': ['歌曲时间', '歌曲'], 'study skills': ['学习技巧', '学习方法'],
  'big task': ['大任务', '综合任务'], sound: ['语音', '发音'], stress: ['重音', '单词重音'],
  numbers: ['数字'], 'days of the week': ['星期', '一周七天'], 'at school': ['在学校', '校园'],
  'words to use': ['词汇运用', '单词运用'], '完整版': ['完整播放', '完整音频', 'full version', 'complete version']
};
export const englishNumbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const ordinals = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
export const chineseNumbers = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export function numberValue(token) {
  if (/^\d+$/.test(token)) return Number(token);
  for (const list of [englishNumbers, ordinals, chineseNumbers]) if (list.includes(token)) return list.indexOf(token);
  if (token === '两') return 2;
  if (token === '〇') return 0;
  if (/^[一二两三四五六七八九]?十[一二三四五六七八九]?$/.test(token)) {
    const [a, b] = token.split('十');
    return (a ? numberValue(a) : 1) * 10 + (b ? numberValue(b) : 0);
  }
  return NaN;
}
export function buildTrack(path, size = 0) {
  const parts = path.split('/');
  const book = parts.length > 1 ? parts[0] : '本地音频';
  const name = parts.at(-1).replace(/\.[^.]+$/, '');
  const title = stripPrefix(name);
  const parent = parts.length > 2 ? stripPrefix(parts.at(-2)) : '';
  const unitMatch = (parent + ' ' + title).match(/\bunit\s*(\d+)\b/i);
  const reading = title.match(/^Reading\s*(\d+)$/i);
  const unit = unitMatch ? Number(unitMatch[1]) : /starter/i.test(parent + title) ? 0 : null;
  let section = parent || (reading ? 'Reading' : unit != null ? `Unit ${unit}` : '其他音频');
  // Words to use remains in its uploaded folder, not regrouped under each Unit.
  if (!parent && unit != null) section = `Unit ${unit}`;
  const aliases = new Set([title, title.replace(/-/g, ' '), title.replace(/^(?:Unit\s*\d+|Starter)[\s-]*/i, '')]);
  for (const [en, cn] of Object.entries(translations)) {
    if (!title.toLowerCase().includes(en.toLowerCase())) continue;
    aliases.add(en); cn.forEach(x => aliases.add(x));
    const match = title.toLowerCase().match(new RegExp(en + '\\s*(\\d+)'));
    if (match) {
      const n = Number(match[1]);
      if (englishNumbers[n]) aliases.add(`${en} ${englishNumbers[n]}`);
      for (const v of cn) { aliases.add(v + n); if (chineseNumbers[n]) aliases.add(v + chineseNumbers[n]); }
    }
  }
  if (/words to use/i.test(title) && title.includes('完整版')) {
    for (const prefix of ['Words to use', '词汇运用', '单词运用']) {
      for (const suffix of ['完整版', '完整播放', '完整音频', 'full version', 'complete version']) aliases.add(prefix + ' ' + suffix);
    }
  }
  if (reading) {
    const n = Number(reading[1]);
    for (const prefix of ['Reading', 'Practice', 'Exercise', '练习']) {
      aliases.add(`${prefix} ${n}`);
      if (englishNumbers[n]) aliases.add(`${prefix} ${englishNumbers[n]}`);
      if (chineseNumbers[n]) aliases.add(`${prefix}${chineseNumbers[n]}`);
    }
  }
  return { id: path, path, book, section, title, unit, lesson: reading ? Number(reading[1]) : null,
    sequence: Number(name.match(/^\s*(\d+)/)?.[1] || reading?.[1] || 999),
    aliases: [...aliases].filter(Boolean), size };
}
export const compareTracks = (a, b) => a.book.localeCompare(b.book, 'zh-CN') ||
  (a.unit ?? 999) - (b.unit ?? 999) || a.sequence - b.sequence || a.path.localeCompare(b.path, 'zh-CN', { numeric: true });
