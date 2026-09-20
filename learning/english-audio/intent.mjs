import { normalize, numberValue, englishNumbers, ordinals, collection } from './catalog.mjs';

const num = `(?:[零〇一二两三四五六七八九十百0-9]+|${[...englishNumbers, ...ordinals].sort((a,b)=>b.length-a.length).join('|')})`;
const controls = {
  pause: ['暂停音频播放', '暂停播放', '暂停', '先别播', '先别放', '先停一下', '停一下', 'pauseplayback', 'pause'],
  resume: ['继续播放', '恢复播放', '接着播放', '接着听', '继续', 'resumetheplayback', 'resumeplayback', 'continueplayback', 'continueplaying', 'continue', 'resume'],
  replay: ['重复播放', '重新播放', '从头播放', '再听一遍', '再放一遍', '重播', '从头开始', 'playagain', 'startover', 'repeat', 'replay'],
  stop: ['停止播放', '停止', '别放了', '关掉播放', 'stopplayback', 'stop']
};
const rejected = message => ({ action: 'unknown', message });
function values(text, patterns) {
  return [...new Set(patterns.flatMap(p => [...text.matchAll(new RegExp(p, 'g'))].map(m=>numberValue(m[1]))))];
}
export function parseIntent(raw) {
  let text = normalize(raw);
  if (!text) return rejected('请输入一个播放或控制要求。');
  const safe = text.replace(/先别播|先别放|别放了/g, '');
  if (/不要|别播|别听|不想|不播放|请勿|不是|不对|改成|换成|donot|dont|never|cannot|not|^no(?=unit|reading|practice|exercise)|不继续|别暂停/.test(safe))
    return rejected('指令包含否定或纠正，未执行。请重新说一个明确要求。');
  if (/语文|中文课|数学|科学|chinese|mandarin|math|science/.test(text)) return rejected('这里只点播已导入的英语音频。');
  if (/然后|接着再|并且|之后|then|andthen/.test(text)) return rejected('请一次只说一个要求。');
  const actionKinds = [];
  let remaining = text;
  for (const [action, phrases] of Object.entries(controls)) {
    if (phrases.some(p=>text.includes(p))) {
      actionKinds.push(action);
      for (const phrase of [...phrases].sort((a,b)=>b.length-a.length)) remaining = remaining.replaceAll(phrase, '');
    }
  }
  if (actionKinds.length > 1 || (actionKinds.length && /播放|play/.test(remaining))) return rejected('检测到多个操作，请一次只说一个。');
  if (text === '停') return { action: 'stop' };
  if (actionKinds.length === 1 && !remaining.replace(/please|请|一下|一遍/g, '')) return { action: actionKinds[0] };
  // Never interpret unsupported numeric/grade/edition constraints as a nearby title.
  if (/人教|部编|外研|苏教|北师大|沪教|牛津|oxford|pep|六[·.]?三学制|63学制|edition/.test(text)) return rejected('教材版本不符，未播放。');
  const grades = values(text, [`(${num})年级`, `(?:grade|year)(${num})`, `^g(\\d+)`, `^([0-9]+)[ab]`]);
  if (grades.some(n=>n!==4)) return rejected('当前音频库是四年级上册英语。');
  if (/下册|年级下|下学期|第二册|第2册|第二学期|semester(?:two|2)|term(?:two|2)|book(?:two|2)|volume(?:two|2)|(?:grade4|g4|^4)b/.test(text)) return rejected('册别不符，未播放。');
  const books = [];
  if (/efc|新音频/.test(text)) books.push('efc');
  if (/练习册|练习部分|workbook|exercisebook|practicebook/.test(text)) books.push('practice');
  if (/课本|教材|textbook/.test(text)) books.push('textbook');
  if (books.length>1) return rejected('指定了多个音频来源，请只选一个。');
  const units = values(text, [`第?(${num})(?:个)?单元`, `单元(${num})`, `unit(${num})`, `(${num})unit`]);
  const lessons = values(text, [`第?(${num})(?:课|篇)`, `第?(${num})(?:个)?练习`, `练习第?(${num})`, `(?:reading|practice|exercise|lesson)(${num})`]);
  if (units.length>1 || lessons.length>1) return rejected('指定了多个编号，请一次只选一个。');
  if (units.some(n=>!Number.isFinite(n)||n<1||n>10) || lessons.some(n=>!Number.isFinite(n)||n<1||n>10)) return rejected('此曲库只支持 Unit 1–10 和 Reading / 练习 1–10。');
  const english = [...englishNumbers, ...ordinals].sort((a,b)=>b.length-a.length).join('|');
  if (new RegExp(`(?:unit|reading|practice|exercise|lesson)(?:${english})(?:${english}|hundred|thousand)`).test(text)) return rejected('编号超出范围，未播放。');
  if ((/unit/.test(text)&&!units.length) || (/(?:reading(?!time)|practice(?!book)|exercise(?!book)|lesson)/.test(text)&&!lessons.length)) return rejected('没有识别出有效编号。');
  if (actionKinds.length && actionKinds[0] !== 'replay' && actionKinds[0] !== 'resume') return rejected('控制指令不应同时指定其他内容。');
  let query = text;
  const patterns = [
    `第?${num}年级(?:上|下)?`, `(?:grade|year)${num}[ab]?`, '^g?4a',
    '上册|上学期|第一册|第一学期|semester(?:one|1)|term(?:one|1)',
    `第?${num}(?:个)?单元|单元${num}|unit${num}|${num}unit`, 'starter',
    `第?${num}(?:课|篇)|第?${num}(?:个)?练习|练习第?${num}|(?:reading|practice|exercise|lesson)${num}`,
    '五[·.]?四学制|54学制', '练习册|练习部分|课本|教材|新音频|efc|textbook|workbook|exercisebook|practicebook',
    '英语|英文|english',
    '重新播放|重复播放|从头播放|再听一遍|再放一遍|从头开始|重播|继续播放|恢复播放|继续|resume|continue|playagain|startover|replay|repeat',
    '我想听|我要听|听一下|放一下|播放|朗读|课文|listento|iwanttohear|please|play|请|帮我|给我|一下'
  ];
  for (const pattern of patterns) query = query.replace(new RegExp(pattern,'g'), '');
  if (lessons.length && /^(?:练习|reading|practice|exercise)$/.test(query)) query='';
  const unit = units[0] ?? (text.includes('starter') ? 0 : null);
  if (!query && unit==null && !lessons.length && !books.length) return rejected('请说明要听的单元和栏目，或练习编号。');
  return { action: 'play', unit, lesson: lessons[0]??null, book: books[0]??null, query };
}

export function resolveIntent(intent, tracks) {
  if(intent.action !== 'play') return { tracks: [], exact: false };
  const candidates = tracks.filter(t => (intent.book==null || collection(t.book)===intent.book) &&
    (intent.unit==null || t.unit===intent.unit) && (intent.lesson==null || t.lesson===intent.lesson));
  if(!intent.query) return { tracks:candidates, exact:true };
  const query=normalize(intent.query);
  const exact=candidates.filter(t=>[t.title,...t.aliases].some(a=>normalize(a)===query));
  if(exact.length) return { tracks:exact, exact:true };
  // Only offer substring suggestions. Never silently autoplay fuzzy matches.
  return { tracks:candidates.filter(t=>[t.title,...t.aliases].some(a=>normalize(a).includes(query))), exact:false };
}
