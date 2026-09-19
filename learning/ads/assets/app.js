/* EditorClaw NCA-ADS: static study workspace. No account or telemetry. */
(() => {
  'use strict';
  const D = window.ADS;
  const main = document.getElementById('main');
  if (!D) { main.innerHTML = '<div class="panel"><h1>学习资料暂未载入</h1><p>请刷新页面，或直接打开 <a href="materials/study-guide.html">完整学习手册</a>。</p></div>'; return; }
  const KEY = 'editorclaw-nca-ads-v1';
  const byId = Object.fromEntries(D.questions.map(q => [q.id,q]));
  const modById = Object.fromEntries(D.modules.map(m => [m.id,m]));
  const sourceById = Object.fromEntries(D.sources.map(s => [s.id,s]));
  const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const list = a => '<ul>'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  const blank = () => ({version:1,doneDays:[],doneModules:[],doneLabs:[],knownCards:[],answers:{},mistakes:{},history:[],session:null});
  const arraysEqual = (a,b) => a.length===b.length && [...a].sort().every((v,i)=>v===[...b].sort()[i]);
  const validSelection = a => Array.isArray(a) ? [...new Set(a.filter(n=>Number.isInteger(n)&&n>=0&&n<4))] : [];
  function cleanSession(s) {
    if (!s || !['practice','exam','diagnostic','wrong'].includes(s.mode) || !Array.isArray(s.order)) return null;
    const order = [...new Set(s.order.filter(id=>byId[id]))].slice(0,110);
    if (!order.length) return null;
    if (s.mode==='exam' && (!Number.isFinite(s.endsAt)||!Number.isFinite(s.startedAt))) return null;
    const selected={}, checked={};
    order.forEach(id=>{selected[id]=validSelection(s.selected?.[id]);if(s.mode!=='exam'&&s.checked?.[id]===true)checked[id]=true;});
    return {mode:s.mode,title:String(s.title||'练习').slice(0,80),order,selected,checked,flags:Array.isArray(s.flags)?s.flags.filter(id=>order.includes(id)):[],index:Math.min(order.length-1,Math.max(0,Number(s.index)||0)),startedAt:Number(s.startedAt)||Date.now(),endsAt:s.mode==='exam'?s.endsAt:null};
  }
  function cleanState(raw) {
    if (!raw || raw.version!==1) throw new Error('不支持的进度文件版本。');
    const out=blank();
    const allowed={doneDays:D.plan.map(d=>d.id),doneModules:D.modules.map(m=>m.id),doneLabs:D.labs.map(l=>l.id),knownCards:D.cards.map(c=>c.id)};
    Object.keys(allowed).forEach(k=>out[k]=Array.isArray(raw[k])?[...new Set(raw[k].filter(x=>allowed[k].includes(x)))]:[]);
    D.questions.forEach(q=>{
      const a=raw.answers?.[q.id];
      if (a && typeof a.correct==='boolean') out.answers[q.id]={correct:a.correct,count:Math.max(1,Math.min(100000,Number(a.count)||1)),lastAt:Number(a.lastAt)||0};
      const m=raw.mistakes?.[q.id];
      if (m) out.mistakes[q.id]={selected:validSelection(m.selected),at:Number(m.at)||0};
    });
    if (Array.isArray(raw.history)) out.history=raw.history.filter(h=>h && Array.isArray(h.order)).slice(-40).map(h=>{
      const order=[...new Set(h.order.filter(id=>byId[id]))].slice(0,110),selected={};
      order.forEach(id=>selected[id]=validSelection(h.selected?.[id]));
      return {id:String(h.id||Date.now()).replace(/[^a-zA-Z0-9-]/g,'').slice(0,60),title:String(h.title||'练习').slice(0,80),mode:['exam','practice','diagnostic','wrong'].includes(h.mode)?h.mode:'practice',at:Number(h.at)||0,seconds:Math.max(0,Number(h.seconds)||0),order,selected,score:order.filter(id=>arraysEqual(selected[id],byId[id].answer)).length};
    }).filter(h=>h.order.length);
    out.session=cleanSession(raw.session);return out;
  }
  let storageOK=true, state=blank();
  try { const raw=localStorage.getItem(KEY); if(raw)state=cleanState(JSON.parse(raw)); } catch(e){storageOK=false;}
  function storageWarning(){document.getElementById('storage-warning').hidden=storageOK;}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;}catch(e){storageOK=false;}storageWarning();}
  let toastTimer;
  function toast(message){const el=document.getElementById('toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),2600);}
  function confirmAction(title,message,label='确认'){
    return new Promise(resolve=>{const dlg=document.getElementById('confirm-dialog');document.getElementById('dialog-title').textContent=title;document.getElementById('dialog-message').textContent=message;document.getElementById('dialog-confirm').textContent=label;dlg.returnValue='cancel';dlg.addEventListener('close',()=>resolve(dlg.returnValue==='confirm'),{once:true});dlg.showModal();});
  }
  function todayISO(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
  const dateNum=d=>Date.parse(d+'T00:00:00+08:00');
  const countdown=()=>Math.max(0,Math.round((dateNum(D.examDate)-dateNum(todayISO()))/86400000));
  const route=()=>location.hash.slice(1).split('/');
  const go=(hash)=>{if(location.hash==='#'+hash)render();else location.hash=hash;};
  const moduleName=id=>modById[id]?.title||'综合复盘';
  function head(title,desc,tag='STUDY WORKSPACE'){return `<div class="page-head"><div><div class="eyebrow">${esc(tag)}</div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div><span class="date-chip">目标日期 · 2026.10.15</span></div>`;}
  const btn=(label,action,extra='',secondary=false)=>`<button class="button ${secondary?'secondary':''}" data-action="${action}" ${extra}>${label}</button>`;
  function sources(ids){return `<div class="source-links">${[...new Set(ids)].map(id=>sourceById[id]?`<a href="${esc(sourceById[id].url)}" target="_blank" rel="noopener">${esc(sourceById[id].title)} ↗</a>`:'').join('')}</div>`;}
  function activeSessionNote(){return state.session?`<div class="notice">有一份进行中的${state.session.mode==='exam'?'限时模拟（倒计时继续）':'练习'}：${esc(state.session.title)}。 <a href="#session">继续作答 →</a></div>`:'';}
  function overallStats(){const arr=Object.values(state.answers),correct=arr.filter(a=>a.correct).length;return {answered:arr.length,correct,pct:arr.length?Math.round(100*correct/arr.length):null};}
  function stats(){const a=overallStats();return `<div class="stats-row"><div class="stat"><span>计划完成</span><strong>${state.doneDays.length}<small> / 26 天</small></strong></div><div class="stat"><span>已读模块</span><strong>${state.doneModules.length}<small> / 8</small></strong></div><div class="stat"><span>已练题目</span><strong>${a.answered}<small> / 110</small></strong></div><div class="stat"><span>待复习错题</span><strong>${Object.keys(state.mistakes).length}<small> 题</small></strong></div></div>`;}
  function currentDay(){const iso=todayISO();return D.plan.find(d=>d.date===iso)||D.plan.find(d=>!state.doneDays.includes(d.id))||D.plan[D.plan.length-1];}
  function dayStart(d){return ['mockA','mockB'].includes(d.module)?'mock':d.module==='review'?'review':'learn/'+d.module;}
  function dashboard(){
    const d=currentDay(), left=countdown(), past=todayISO()>D.examDate;
    const weights=[...D.modules].sort((a,b)=>b.weight-a.weight);
    main.innerHTML=head('今天学什么','把一个知识点讲清楚，再用一道题和一段代码确认。','YOUR NEXT STEP')+activeSessionNote()+
    `<div class="grid two"><section class="task-card"><div class="eyebrow">DAY ${String(d.day).padStart(2,'0')} · ${d.date.slice(5).replace('-',' / ')} · ${d.minutes} 分钟</div><h2>${esc(d.title)}</h2><p>${esc(d.task)}</p><div class="task-outcome"><strong>今天的完成标准</strong><br>${esc(d.outcome)}</div><div class="actions"><a href="#${dayStart(d)}" class="button">开始学习 →</a>${d.day===1?btn('16 题基线诊断','diagnostic','',true):btn(state.doneDays.includes(d.id)?'已完成 ✓':'标记今日完成','day',`data-id="${d.id}"`,true)}</div></section>
    <section class="panel"><div class="panel-head"><h2>距离考试</h2><span class="badge">NCA–ADS</span></div><div class="big-number">${left}<small>${past?'目标日期已过':'天'}</small></div><div class="exam-stats"><div><strong>50–60 题</strong><span>单选 / 多选</span></div><div><strong>60 分钟</strong><span>现场考试以通知为准</span></div></div><p class="hint">计划：9.19 — 10.14<br>通常每天 90 分钟，综合练习日 120 分钟。</p><a href="#plan">查看完整安排 →</a></section></div>`+stats()+
    `<div class="grid two"><section class="panel"><div class="panel-head"><h2>按考纲权重，把时间用在重点上</h2><a href="#learn">全部讲解 ↗</a></div>${weights.map(m=>`<a class="module-row" href="#learn/${m.id}"><span>${esc(m.title)} ${state.doneModules.includes(m.id)?'<small>✓ 已读</small>':''}</span><strong>${m.weight}%</strong><div class="bar" style="grid-column:1/-1"><i style="width:${m.weight/23*100}%"></i></div></a>`).join('')}</section>
    <section class="panel"><h2>一轮学习，三个动作</h2><ol class="checklist"><li><strong>读懂 · 35 分钟</strong><br><span class="muted">抓住概念、适用条件和容易混淆的边界。</span></li><li><strong>动手 · 35 分钟</strong><br><span class="muted">运行小例子，先预测结果再看输出。</span></li><li><strong>练习 · 20 分钟</strong><br><span class="muted">解释每个错误选项，第二天再做错题。</span></li></ol><div class="shortcut-list section-gap"><a href="#learn/cards">48 张中英术语卡 <span>→</span></a><a href="#labs">6 个 Python 实操 <span>→</span></a><a href="#mock">2 套 55 题限时模拟 <span>→</span></a></div></section></div><div class="notice section-gap">练习题为原创教学题，不是真题。模拟目标 80% 仅是本计划的自定复习目标，不是 NVIDIA 官方通过分数线。<a href="${sourceById.blueprint.url}" target="_blank" rel="noopener">考试信息来源</a></div>`;
  }
  function planPage(){main.innerHTML=head('26 天备考计划','9 月 19 日起步，10 月 14 日轻量复习；10 月 15 日参加考试。','THE ROAD TO OCTOBER 15')+
    `<div class="plan-summary"><span><strong>${state.doneDays.length} / 26</strong> 天已完成</span><span>每天完成标准比阅读时长更重要</span><a href="materials/study-guide.html#plan" target="_blank" rel="noopener">打印计划 ↗</a></div><div class="notice">如某天只有 30 分钟：读重点 15 分钟 + 练习 10 分钟 + 错因记录 5 分钟。未完成的实操放到下一个综合练习日；保留两次完整限时模拟。</div><div class="day-list">${D.plan.map(d=>`<article class="day-row ${state.doneDays.includes(d.id)?'done':''} ${d.date===todayISO()?'today':''}"><div class="day-date">DAY ${String(d.day).padStart(2,'0')}<strong>${d.date.slice(5).replace('-',' / ')}</strong></div><details ${d.date===todayISO()?'open':''}><summary>${esc(d.title)} <span class="badge gray">${d.minutes} 分钟</span></summary><p>${esc(d.task)}</p><p class="outcome"><strong>完成标准：</strong>${esc(d.outcome)}</p><p><a href="#${dayStart(d)}">打开对应学习内容 →</a></p></details><label class="day-check"><input type="checkbox" data-change="day" value="${d.id}" ${state.doneDays.includes(d.id)?'checked':''}> 已完成</label></article>`).join('')}</div>`;}
  let cardModule='all',cardIndex=0,cardBack=false;
  function learnPage(which){
    const cards=which==='cards'; const id=modById[which]?which:'foundations';
    main.innerHTML=head('知识与速记','围绕考纲学习概念、选择依据和常见错误。','LEARN & EXPLAIN')+`<div class="subtabs"><button class="${!cards?'active':''}" data-action="route" data-to="learn/${id}">8 模块讲解</button><button class="${cards?'active':''}" data-action="route" data-to="learn/cards">48 张术语卡</button></div><div id="learn-body"></div>`;
    if(cards){renderCards();return;}
    const m=modById[id];
    document.getElementById('learn-body').innerHTML=`<div class="reader-layout"><nav class="module-menu" aria-label="知识模块">${D.modules.map(x=>`<a href="#learn/${x.id}" class="${x.id===id?'active':''}">${state.doneModules.includes(x.id)?'✓ ':''}${esc(x.title)} · ${x.weight}%<small>${esc(x.en)}</small></a>`).join('')}</nav><article class="panel reader"><div class="module-en">${esc(m.en)} · ${m.weight}%</div><h2>${esc(m.title)}</h2><div class="goal"><strong>学完要能做到</strong><br>${esc(m.goal)}</div>${m.sections.map((s,i)=>`<section id="section-${i}"><h3>${i+1}. ${esc(s.title)}</h3>${s.html}</section>`).join('')}<div class="reader-checks"><h4>容易失分的地方</h4>${list(m.traps)}</div><h3>合上资料，自测两问</h3>${list(m.check)}<h3>对应文档</h3>${sources(m.refs)}<div class="actions reader-actions">${btn(state.doneModules.includes(id)?'已读完本模块 ✓':'标记本模块已读','module',`data-id="${id}"`)}${btn('练本模块题目','practice-module',`data-id="${id}"`,true)}</div></article></div>`;
  }
  function moduleOptions(all=true,selected='all'){return (all?'<option value="all">全部模块</option>':'')+D.modules.map(m=>`<option value="${m.id}" ${selected===m.id?'selected':''}>${esc(m.title)} · ${m.weight}%</option>`).join('');}
  function renderCards(){
    const pool=D.cards.filter(c=>cardModule==='all'||c.module===cardModule);cardIndex=(cardIndex+pool.length)%pool.length;const c=pool[cardIndex];
    document.getElementById('learn-body').innerHTML=`<div class="panel"><div class="filterbar" style="margin-top:0"><label>复习范围<select data-change="card-module">${moduleOptions(true,cardModule)}</select></label><span class="muted">已掌握 ${state.knownCards.length} / 48</span></div><button class="flashcard" data-action="flip" aria-label="${cardBack?'显示术语':'显示解释'}"><span class="badge">${esc(moduleName(c.module))}</span><p class="${cardBack?'back':'front'} section-gap">${esc(cardBack?c.back:c.front)}</p><small>点击卡片翻面 · ${cardIndex+1} / ${pool.length}</small></button><div class="card-controls">${btn('← 上一张','card-prev','',true)}${btn(state.knownCards.includes(c.id)?'已掌握 ✓':'标记已掌握','card-known',`data-id="${c.id}"`)}${btn('下一张 →','card-next','',true)}</div><p class="hint">先自己解释，再翻面核对。术语卡用于回忆关键概念；完整边界请回到模块讲解。</p></div>`;
  }
  function labsPage(){main.innerHTML=head('动手实操','用合成数据走完一条完整流程，把概念变成可验证的输出。','RUN, CHECK, EXPLAIN')+
    `<div class="panel"><div class="actions"><a href="materials/NCA_ADS_Practice.ipynb" class="button" download>下载 Jupyter Notebook</a><a href="materials/ads_labs.py" class="button secondary" download>下载 Python 脚本</a></div><p class="hint">默认 CPU 路径已验证。GPU 路径需要在兼容 RAPIDS 环境中运行；未在你的 DGX Spark 上执行。网页不提供远程 GPU 运行。</p><pre><code>python ads_labs.py --backend cpu
# 已有兼容 cuDF / cuML / CuPy 环境时
python ads_labs.py --backend gpu</code></pre><p class="hint">CPU 依赖：NumPy、pandas、scikit-learn、joblib。Notebook 包含完整函数，无需另外导入脚本。输出写到当前目录的 ads_lab_output；全部样本为合成数据。</p><a href="${sourceById.install.url}" target="_blank" rel="noopener">GPU 安装：先检查官方兼容组合 ↗</a></div><div class="grid equal section-gap">${D.labs.map(l=>`<section class="panel lab-card"><div class="lab-number">LAB ${String(l.id).padStart(2,'0')} · ${l.time}</div><h2>${esc(l.title)}</h2><p>${esc(l.goal)}</p><ol>${l.steps.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol><p class="expected"><strong>核验输出：</strong>${esc(l.expected)}</p><label class="lab-check"><input type="checkbox" data-change="lab" value="${l.id}" ${state.doneLabs.includes(l.id)?'checked':''}> 已运行并解释结果</label></section>`).join('')}</div><div class="notice section-gap">实操 3 的 CPU 验证：200 名合成受试者分为 150 名训练、50 名验证，交集为 0；本次环境得到 F1≈0.722。该数值不是你的必达目标，也不代表任何真实神经科学预测性能。</div>`;}
  let practiceModule='all',practiceSet='all';
  function practicePage(){main.innerHTML=head('专项练习','先作答再看解析；每道题都要能说出选择依据。','PRACTICE WITH PURPOSE')+activeSessionNote()+
    `<section class="panel"><h2>组织本次练习</h2><div class="filterbar"><label>知识模块<select id="practice-module">${moduleOptions(true,practiceModule)}</select></label><label>题目来源<select id="practice-set"><option value="all">完整题库 · 110 题</option><option value="A" ${practiceSet==='A'?'selected':''}>A 卷题目 · 55 题</option><option value="B" ${practiceSet==='B'?'selected':''}>B 卷题目 · 55 题</option></select></label><label>题量<select id="practice-count"><option value="10">10 题</option><option value="20">20 题</option><option value="110">当前范围全部</option></select></label>${btn('开始练习 →','start-practice')}</div><p class="hint">若该范围不足指定题量，会使用全部可用题目。多选题须全部选对，不多选、不漏选。本地练习评分规则不代表官方评分规则。</p><div class="notice">希望保留一套未见过的模拟卷？专项练习先选择 A 卷，考前再完成 B 卷。基线诊断也仅使用 A 卷题目。</div></section><div class="grid equal section-gap"><section class="panel"><h2>16 题基线诊断</h2><p class="muted">每模块 2 题，不限时。先找到概念盲点，再决定哪些内容需要多花时间。</p>${btn('开始诊断','diagnostic','',true)}</section><section class="panel"><h2>只做错题</h2><p class="muted">目前 ${Object.keys(state.mistakes).length} 道待复习题。重新独立答对后，会从待复习列表移除。</p>${btn('复习错题','start-wrong','',true)}</section></div>`;}
  function mockPage(){main.innerHTML=head('60 分钟，完整走一遍','练习时间分配、识别多选题，并在交卷后分析失分模块。','EXAM REHEARSAL')+activeSessionNote()+
    `<div class="notice">每套 55 题。模块题量：数据 13、机器学习 9、工作流 7、描述分析 7、基础 7、MLOps 5、高级结构 4、环境 3。按考纲权重近似取整，并非真实试卷分布。</div><div class="grid equal">${['A','B'].map((set,i)=>`<section class="panel"><div class="eyebrow">MOCK EXAM ${set}</div><h2>模拟 ${set} · ${i?'考前复检':'首次完整演练'}</h2><div class="exam-stats"><div><strong>55 题</strong><span>单选与多选</span></div><div><strong>60 分钟</strong><span>到时自动交卷</span></div></div><p class="muted">${i?'与 A 卷不重复的 55 题。建议留到第二次闭卷模拟。':'先完成全部知识模块，再做闭卷模拟，记录真实薄弱点。'}</p>${btn('开始模拟 '+set,'start-exam',`data-set="${set}"`)}</section>`).join('')}</div><section class="panel section-gap"><h2>本地模拟规则</h2><ul class="checklist"><li>开始后立即计时；切换页面、刷新或关闭页面都不会暂停。</li><li>可跳题、返回和标记疑问。交卷前不展示答案。</li><li>每题 1 分，多选全对才得分；未作答记 0 分。此为本站练习规则。</li><li>计时基于设备时钟，请不要调整系统时间；浏览器下次恢复时也会检查到期。</li><li>建议前 45 分钟完成首轮，最后 15 分钟检查疑问题与漏题。</li></ul><p class="hint">自定目标：未见题闭卷 ≥80% 且能解释错因。已重复练过的题目分数不能替代真实准备度评估。</p></section>`;}
  const shuffled=arr=>{const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  async function startSession(mode,title,pool){
    if(!pool.length){toast('当前没有可练习题目。');return;}
    if(state.session && !await confirmAction('已有进行中的练习','开始新练习会结束并丢弃当前未完成会话，已保存的学习进度和已判分记录仍保留。','开始新练习'))return;
    const now=Date.now();state.session={mode,title,order:shuffled(pool).map(q=>q.id),selected:{},checked:{},flags:[],index:0,startedAt:now,endsAt:mode==='exam'?now+3600000:null};save();go('session');
  }
  function remainingText(s){const sec=Math.max(0,Math.ceil((s.endsAt-Date.now())/1000));return `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;}
  function sessionPage(){
    const s=state.session;if(!s){go('practice');return;}
    if(s.mode==='exam' && Date.now()>=s.endsAt){finishSession(true);return;}
    const q=byId[s.order[s.index]],selected=s.selected[q.id]||[],checked=s.mode!=='exam'&&s.checked[q.id],right=arraysEqual(selected,q.answer),answered=s.order.filter(id=>(s.selected[id]||[]).length).length;
    main.innerHTML=head(s.title,s.mode==='exam'?'答案已在本机自动保存。标记疑问后，可通过题号导航返回。':'选出答案，再查看解析。未判分的题目在结束时统一计入结果。',s.mode==='exam'?'TIMED SESSION':'PRACTICE SESSION')+
    `<div class="quiz-layout"><section class="panel quiz-card"><div class="quiz-meta"><span>${esc(moduleName(q.module))}</span><span>${q.type==='multi'?'多选 · 选 '+q.answer.length+' 项':'单选'} · ${s.index+1} / ${s.order.length}</span></div><div class="question-stem" id="question-stem">${esc(q.stem)}</div><fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">${esc(q.stem)}</legend><div class="option-list">${q.options.map((o,i)=>`<label class="option ${checked&&q.answer.includes(i)?'correct':''} ${checked&&selected.includes(i)&&!q.answer.includes(i)?'incorrect':''}"><input type="${q.type==='multi'?'checkbox':'radio'}" name="answer" value="${i}" data-change="answer" ${selected.includes(i)?'checked':''} ${checked?'disabled':''}><span class="letter">${'ABCD'[i]}</span><span>${esc(o)}</span></label>`).join('')}</div></fieldset>${checked?`<div class="explanation ${right?'':'wrong'}"><strong>${right?'回答正确':'需要再想一想'} · 正确答案 ${q.answer.map(i=>'ABCD'[i]).join('、')}</strong><p>${esc(q.explanation)}</p><a href="#learn/${q.module}">回到相关知识 →</a></div>`:''}<div class="question-actions"><div class="actions">${btn('← 上一题','prev-question',s.index===0?'disabled':'',true)}${btn(s.flags.includes(q.id)?'已标记疑问':'标记疑问','flag','',true)}</div><div class="actions">${s.mode!=='exam'&&!checked?btn('提交本题','check-answer'):''}${s.index<s.order.length-1?btn('下一题 →','next-question','',true):btn('结束并查看结果','finish')}</div></div><p class="hint">${s.mode==='exam'?'限时模拟：交卷后显示答案与解析。':'多选题按全对计分。灰色题号表示尚未选择答案。'}</p></section>
    <aside class="panel quiz-side">${s.mode==='exam'?`<div class="timer-label">剩余时间 · 持续计时</div><div class="timer" id="timer" role="timer">${remainingText(s)}</div>`:'<h3>答题导航</h3>'}<p class="hint" id="answer-count">已作答 ${answered} / ${s.order.length}</p><div class="question-grid">${s.order.map((id,i)=>`<button class="${i===s.index?'current':''} ${(s.selected[id]||[]).length?'answered':''} ${s.flags.includes(id)?'flagged':''}" data-action="jump-question" data-index="${i}" aria-label="第 ${i+1} 题${s.flags.includes(id)?'，已标记疑问':''}${(s.selected[id]||[]).length?'，已作答':''}" ${i===s.index?'aria-current="true"':''}>${i+1}</button>`).join('')}</div><p class="hint">绿色：已答 · 橙点：疑问</p>${btn('交卷并查看结果','finish')}<p class="hint">${s.mode==='exam'?'可先选题再提交。到时自动交卷，关闭页面也不停表。':'可先完成全部题目，再一次性复盘。'}</p></aside></div>`;
  }
  function recordAnswer(id,selected){const correct=arraysEqual(selected,byId[id].answer);state.answers[id]={correct,count:(state.answers[id]?.count||0)+1,lastAt:Date.now()};if(correct)delete state.mistakes[id];else state.mistakes[id]={selected:[...selected],at:Date.now()};}
  async function requestFinish(){const s=state.session;if(!s)return;const un=s.order.filter(id=>!(s.selected[id]||[]).length).length;if(await confirmAction('提交本次作答',un?`还有 ${un} 道题未作答，将按 0 分计算。提交后可查看全部答案和解析。`:'提交后将显示得分、模块分析与全部答案解析。','确认交卷'))finishSession(false);}
  function finishSession(expired){
    const s=state.session;if(!s)return;
    s.order.forEach(id=>{if(!s.checked[id])recordAnswer(id,s.selected[id]||[]);});
    const result={id:'r'+Date.now(),title:s.title,mode:s.mode,at:Date.now(),seconds:Math.min(s.mode==='exam'?3600:864000,Math.round((Date.now()-s.startedAt)/1000)),order:s.order,selected:s.selected,score:s.order.filter(id=>arraysEqual(s.selected[id]||[],byId[id].answer)).length};
    state.history.push(result);state.history=state.history.slice(-40);state.session=null;save();go('result/'+result.id);if(expired)toast('时间已到，已自动交卷。');
  }
  function breakdown(result){return `<div class="breakdown">${D.modules.map(m=>{const all=result?result.order.filter(id=>byId[id].module===m.id):D.questions.filter(q=>q.module===m.id&&state.answers[q.id]).map(q=>q.id);const ok=all.filter(id=>result?arraysEqual(result.selected[id]||[],byId[id].answer):state.answers[id]?.correct).length;const pct=all.length?Math.round(ok/all.length*100):0;return `<div class="breakdown-row"><div><span>${esc(m.title)}</span><strong>${all.length?`${ok} / ${all.length} · ${pct}%`:'未练习'}</strong></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;}).join('')}</div>`;}
  function questionReview(q,selected){const correct=arraysEqual(selected||[],q.answer);return `<article class="wrong-card"><span class="badge ${correct?'':'red'}">${correct?'正确':'错误 / 未答'}</span> <span class="hint">${q.id} · ${esc(moduleName(q.module))}</span><h3>${esc(q.stem)}</h3><details><summary>查看选项与解析</summary><ol type="A">${q.options.map((o,i)=>`<li>${esc(o)}${q.answer.includes(i)?' <strong>✓ 正确</strong>':''}</li>`).join('')}</ol><p><strong>你的选择：</strong>${selected?.length?selected.map(i=>'ABCD'[i]).join('、'):'未作答'}<br><strong>正确答案：</strong>${q.answer.map(i=>'ABCD'[i]).join('、')}</p><p>${esc(q.explanation)}</p><a href="#learn/${q.module}">复习相关知识 →</a></details></article>`;}
  function resultPage(id){const r=state.history.find(x=>x.id===id);if(!r){go('review');return;}const pct=Math.round(r.score/r.order.length*100);main.innerHTML=head(r.title+' · 结果','把失分转化成下一次明确的学习任务。','REVIEW & IMPROVE')+`<div class="grid equal"><section class="panel"><div class="result-score">${pct}%</div><h2 class="section-gap">${r.score} / ${r.order.length} 题正确</h2><p class="muted">用时 ${Math.floor(r.seconds/60)} 分 ${r.seconds%60} 秒。多选题按全对计分，未答记 0 分。</p><p>${pct>=80?'达到本站自定的 80% 复习目标；继续解释错因，避免只记忆答案。':'先修复高权重模块的概念错误，再做未见过的题检验。'}</p><p class="hint">此成绩不代表 NVIDIA 官方考试分数或通过保证。</p><div class="actions"><a class="button" href="#review">打开错题本</a><a class="button secondary" href="#mock">模拟考试</a></div></section><section class="panel"><h2>本次模块表现</h2>${breakdown(r)}</section></div><section class="panel section-gap"><h2>逐题复盘 · ${r.order.length} 题</h2>${[...r.order].sort((a,b)=>Number(arraysEqual(r.selected[a]||[],byId[a].answer))-Number(arraysEqual(r.selected[b]||[],byId[b].answer))).map(id=>questionReview(byId[id],r.selected[id]||[])).join('')}</section>`;}
  function reviewPage(){const wrong=Object.keys(state.mistakes),a=overallStats();main.innerHTML=head('错题与学习进度','先解释为什么错，再用独立作答确认是否掌握。','YOUR LEARNING RECORD')+stats()+`<div class="grid equal"><section class="panel"><h2>各模块最近一次作答表现</h2>${breakdown()}<p class="hint">同一题重复练习只取最近一次结果。已练 ${a.answered} 题，最近正确率 ${a.pct===null?'—':a.pct+'%'}；未练题不计入。</p></section><section class="panel"><h2>最近练习记录</h2>${state.history.length?[...state.history].reverse().slice(0,8).map(h=>`<div class="history-row"><a href="#result/${esc(h.id)}">${esc(h.title)}<small class="muted" style="display:block">${new Date(h.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}</small></a><strong>${h.score}/${h.order.length}</strong></div>`).join(''):'<div class="empty"><h3>还没有已结束的练习</h3><p>完成一次诊断或模拟后，会在这里显示结果。</p><a href="#practice">开始第一次练习 →</a></div>'}</section></div><section class="panel section-gap"><div class="panel-head"><h2>待复习错题 · ${wrong.length}</h2>${btn('只练错题','start-wrong','',true)}</div>${wrong.length?wrong.map(id=>questionReview(byId[id],state.mistakes[id].selected)).join(''):'<div class="empty"><h3>目前没有待复习错题</h3><p>未作答的题目不等于已掌握。可以选择新题继续检验。</p></div>'}</section><section class="panel section-gap"><h2>备份与恢复进度</h2><p class="muted">进度仅存在当前浏览器，不自动跨设备同步。换到 DGX Spark 或手机前，可以导出 JSON 备份并在另一设备导入。导入将替换本机学习记录。</p><div class="actions">${btn('导出进度','export','',true)}${btn('导入进度','import','',true)}<button class="button danger" data-action="reset">清空本机进度</button><input type="file" id="progress-file" class="file-input" accept="application/json,.json"></div></section>`;}
  function resourcesPage(){main.innerHTML=head('资料与来源','官方考纲确定范围，技术文档核对行为；按需下载后离线复习。','REFERENCE DESK')+`<section class="panel"><h2>学习材料下载</h2><div class="actions"><a href="materials/study-guide.html" class="button" target="_blank" rel="noopener">完整学习手册 / 打印</a><a href="materials/study-guide.md" class="button secondary" download>手册 Markdown</a><a href="materials/NCA_ADS_Practice.ipynb" class="button secondary" download>6 个实操 Notebook</a><a href="materials/question-bank.md" class="button secondary" download>110 题及解析</a></div><p class="hint">完整手册包含 26 天计划、8 模块讲解和术语。浏览器打印可保存为 PDF；题库下载包含答案，建议完成模拟后再查看。</p></section><div class="notice section-gap">公开考试资料核对于 2026 年 9 月 19 日。中国区页面提供中文 / 英文选项；全球页面的语言和考试形式可能不同。10 月 15 日的具体时间、城市和入场要求，以你的报名通知为准。</div><section class="panel"><h2>官方与一手技术文档</h2><div class="source-list">${D.sources.map(s=>`<div class="source-item"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a><p>${esc(s.note)}</p></div>`).join('')}</div></section><section class="panel section-gap"><h2>你提供的其他入口</h2><p><a href="https://nvdam.widen.net/s/wnsxjfkjdz/nvt-studyguide-accelerated-data-science-associate-exam" target="_blank" rel="noopener">原学习指南短链接 ↗</a></p><p class="muted">本次未能直接取得该旧入口的内容；已通过 NVIDIA 当前认证页找到并核对上方 Associate 学习指南。</p><p><a href="https://www.gpusolution.com/detail?id=121" target="_blank" rel="noopener">知识点与考点整理（第三方）↗</a></p><p class="muted">本次未取得第三方页面正文，保留为补充入口；本站考纲与技术结论以官方和项目文档为依据。</p></section><p class="hint section-gap">本站为独立、非官方备考资料，未获 NVIDIA 授权或背书。所有练习题为原创教学题，不包含真实考试泄题。API 和兼容组合可能随版本变化，运行时请以实际安装版本文档为准。</p>`;}
  function toggle(arr,value){const idx=arr.indexOf(value);if(idx>=0)arr.splice(idx,1);else arr.push(value);}
  function downloadJSON(){const blob=new Blob([JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='NCA_ADS_Progress_'+todayISO()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已导出进度文件。');}
  document.addEventListener('click',async e=>{
    const el=e.target.closest('[data-action]');if(!el||el.disabled)return;const a=el.dataset.action,id=el.dataset.id;
    if(a==='route')go(el.dataset.to);
    else if(a==='day'){toggle(state.doneDays,id);save();render();toast('计划进度已更新。');}
    else if(a==='module'){toggle(state.doneModules,id);save();const y=window.scrollY;render();window.scrollTo(0,y);toast('阅读进度已更新。');}
    else if(a==='practice-module'){practiceModule=id;go('practice');}
    else if(a==='flip'){cardBack=!cardBack;renderCards();}
    else if(a==='card-prev'||a==='card-next'){cardIndex+=a==='card-next'?1:-1;cardBack=false;renderCards();}
    else if(a==='card-known'){toggle(state.knownCards,id);save();renderCards();}
    else if(a==='start-practice'){practiceModule=document.getElementById('practice-module').value;practiceSet=document.getElementById('practice-set').value;const num=Number(document.getElementById('practice-count').value);const pool=shuffled(D.questions.filter(q=>(practiceModule==='all'||q.module===practiceModule)&&(practiceSet==='all'||q.set===practiceSet))).slice(0,num);await startSession('practice',practiceModule==='all'?'综合专项练习':moduleName(practiceModule)+' · 专项练习',pool);}
    else if(a==='diagnostic'){const pool=D.modules.flatMap(m=>shuffled(D.questions.filter(q=>q.module===m.id&&q.set==='A')).slice(0,2));await startSession('diagnostic','16 题基线诊断',pool);}
    else if(a==='start-exam')await startSession('exam','模拟 '+el.dataset.set+' · 55 题',D.questions.filter(q=>q.set===el.dataset.set));
    else if(a==='start-wrong')await startSession('wrong','错题复习',Object.keys(state.mistakes).map(id=>byId[id]));
    else if(a==='prev-question'||a==='next-question'||a==='jump-question'){if(!state.session)return;const s=state.session;s.index=a==='jump-question'?Number(el.dataset.index):Math.min(s.order.length-1,Math.max(0,s.index+(a==='next-question'?1:-1)));save();sessionPage();main.scrollIntoView({block:'start'});}
    else if(a==='flag'){const s=state.session;if(!s)return;toggle(s.flags,s.order[s.index]);save();sessionPage();}
    else if(a==='check-answer'){const s=state.session;if(!s||s.mode==='exam')return;const qid=s.order[s.index],sel=s.selected[qid]||[];if(!sel.length){toast('请先选择答案。');return;}if(!s.checked[qid]){recordAnswer(qid,sel);s.checked[qid]=true;save();sessionPage();}}
    else if(a==='finish')await requestFinish();
    else if(a==='export')downloadJSON();
    else if(a==='import')document.getElementById('progress-file').click();
    else if(a==='reset'){if(await confirmAction('清空本机学习记录','这会删除当前浏览器的计划、题目记录、错题和进行中的会话。建议先导出备份。','清空记录')){state=blank();save();render();toast('本机进度已清空。');}}
  });
  document.addEventListener('change',async e=>{
    const el=e.target,a=el.dataset.change;
    if(a==='day'){toggle(state.doneDays,el.value);save();const y=window.scrollY;planPage();window.scrollTo(0,y);}
    else if(a==='lab'){toggle(state.doneLabs,Number(el.value));save();toast('实操进度已更新。');}
    else if(a==='card-module'){cardModule=el.value;cardIndex=0;cardBack=false;renderCards();}
    else if(a==='answer'){
      const s=state.session;if(!s)return;if(s.mode==='exam'&&Date.now()>=s.endsAt){finishSession(true);return;}
      const qid=s.order[s.index];if(s.checked[qid])return;
      s.selected[qid]=[...document.querySelectorAll('input[name="answer"]:checked')].map(x=>Number(x.value));save();
      document.getElementById('answer-count').textContent=`已作答 ${s.order.filter(id=>(s.selected[id]||[]).length).length} / ${s.order.length}`;
      document.querySelector(`.question-grid button[data-index="${s.index}"]`)?.classList.toggle('answered',s.selected[qid].length>0);
    } else if(el.id==='progress-file'&&el.files?.length){
      try{const f=el.files[0];if(f.size>2000000)throw new Error('文件过大，请选择本站导出的 JSON 进度文件。');const incoming=cleanState(JSON.parse(await f.text()));if(await confirmAction('替换本机学习记录','已识别有效进度文件。导入会替换当前记录，并丢弃本机进行中的会话。','导入并替换')){incoming.session=null;state=incoming;save();render();toast('进度已导入。');}}catch(err){toast('导入失败：'+err.message);}finally{el.value='';}
    }
  });
  function render(){const [p='today',sub]=route();const page=p||'today';document.querySelectorAll('#nav a').forEach(a=>{const current=page==='session'?(state.session?.mode==='exam'?'mock':'practice'):page==='result'?'review':page;a.classList.toggle('active',a.dataset.page===current);if(a.dataset.page===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});({today:dashboard,plan:planPage,learn:()=>learnPage(sub),labs:labsPage,practice:practicePage,mock:mockPage,session:sessionPage,result:()=>resultPage(sub),review:reviewPage,resources:resourcesPage}[page]||dashboard)();storageWarning();document.title=(page==='session'?'作答中 · ':'')+'NCA-ADS 备考工作台 · EditorClaw';}
  window.addEventListener('hashchange',()=>{render();window.scrollTo({top:0});main.focus({preventScroll:true});});
  function tick(){const s=state.session;if(!s||s.mode!=='exam')return;if(Date.now()>=s.endsAt){finishSession(true);return;}const t=document.getElementById('timer');if(t){t.textContent=remainingText(s);t.classList.toggle('urgent',s.endsAt-Date.now()<300000);}}
  setInterval(tick,1000);document.addEventListener('visibilitychange',tick);window.addEventListener('focus',tick);
  render();tick();
})();
