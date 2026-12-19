
(function(){
  try {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('./sw.js').catch(function(){});
    }
  } catch (e) {}
})();

;

(()=>{'use strict';
/* ================= 基础工具 ================= */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RAW_OK=(()=>{try{return typeof JSON.rawJSON==='function'&&JSON.parse('1',(k,v,c)=>c&&c.source)==='1'}catch(e){return false}})();
const rev=(k,v,c)=>(RAW_OK&&typeof v==='number'&&c&&c.source&&c.source!==String(v)&&/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(c.source))?JSON.rawJSON(c.source):v;
const parseX=t=>JSON.parse(t,rev);
const isRaw=v=>v!=null&&typeof v==='object'&&typeof JSON.isRawJSON==='function'&&JSON.isRawJSON(v);
const N=v=>isRaw(v)?Number(v.rawJSON):(v==null||v===''?NaN:Number(v));
const K=v=>isRaw(v)?v.rawJSON:String(v);
const big=v=>{try{return BigInt(isRaw(v)?v.rawJSON:String(Math.trunc(Number(v))))}catch(e){return 0n}};
const nf=(v,d=0)=>{const n=N(v);return Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:d}):'—'};
const r1=v=>Math.round(v*10)/10;
/* 金额：自动换算成 万 / 亿 / 万亿，超大数用 BigInt 保证不丢位 */
function cnUnit(eurBig){const b=typeof eurBig==='bigint'?eurBig:BigInt(Math.round(Number(eurBig)||0));const neg=b<0n,a=neg?-b:b;
  const units=[[10n**16n,'京'],[10n**12n,'万亿'],[10n**8n,'亿'],[10n**4n,'万']];for(const [u,n] of units)if(a>=u){const x=Number(a*100n/u)/100;return (neg?'-':'')+x.toLocaleString('zh-CN',{maximumFractionDigits:2})+' '+n}
  return (neg?'-':'')+a.toLocaleString()}
const clampInt=(v,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(Number(v)||0)));
async function gunzip(buf){const u=new Uint8Array(buf);if(u[0]===0x1f&&u[1]===0x8b){const ds=new DecompressionStream('gzip');const w=ds.writable.getWriter();w.write(u);w.close();return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer())}return new TextDecoder().decode(u)}
async function gzip(text){const cs=new CompressionStream('gzip');const w=cs.writable.getWriter();w.write(new TextEncoder().encode(text));w.close();return new Uint8Array(await new Response(cs.readable).arrayBuffer())}

/* ================= 游戏常量（由存档数值反推/沿用原修改器的实测映射） ================= */
const POS=['GK','CB','LB','RB','DMF','CMF','LMF','RMF','AMF','LWF','RWF','SS','CF'];
const POSZ={GK:'门将',CB:'中后卫',LB:'左后卫',RB:'右后卫',DMF:'后腰',CMF:'中前卫',LMF:'左前卫',RMF:'右前卫',AMF:'前腰',LWF:'左边锋',RWF:'右边锋',SS:'影锋',CF:'中锋'};
const PFI={CF:1,SS:2,LWF:3,RWF:4,AMF:5,DMF:6,CMF:7,LMF:8,RMF:9,CB:10,LB:11,RB:12,GK:13}; /* parameters[1..13] 位置熟练度 0/1/2 */
const PGRP=p=>p==='GK'?'G':['CB','LB','RB'].includes(p)?'D':['DMF','CMF','LMF','RMF','AMF'].includes(p)?'M':'F';
const GCOL={G:'#f2c94c',D:'#5aa2ff',M:'#3ecf8e',F:'#ff7a8a'};
const posChip=p=>p?`<span class="pos" style="background:${GCOL[PGRP(p)]}" title="${esc(POSZ[p]||p)}">${esc(p)}</span>`:'<span class="pos" style="background:#556">?</span>';
const ATTR_GROUPS=[
 ['进攻',[[14,'进攻意识'],[17,'盘带'],[18,'控球'],[19,'紧密控球'],[20,'射门'],[21,'低空传球'],[22,'高空传球'],[27,'定位球'],[28,'弧线球']]],
 ['防守',[[15,'防守意识'],[24,'抢断'],[25,'积极性'],[26,'防守参与度'],[23,'头球']]],
 ['身体',[[34,'速度'],[38,'加速'],[36,'平衡'],[35,'身体接触'],[37,'脚下力量'],[39,'弹跳'],[40,'体力']]],
 ['门将',[[16,'门将意识'],[29,'门将接球'],[30,'门将扑救'],[31,'门将反应'],[32,'门将覆盖范围']]]];
const ATTRS=ATTR_GROUPS.flatMap(g=>g[1]),ATTR_NAME=Object.fromEntries(ATTRS);
const LEAGUES={113:'英超',900308:'英冠',119:'西甲',900309:'西乙',116:'意甲',900310:'意乙',900307:'德甲',122:'法甲',343:'法乙'};
const AGE_TESTED={15:16,17:16,18:17,19:18,20:19,21:20,23:21,24:22,25:22,28:24,29:25,30:26,32:27,33:28,35:30,39:34,40:35,42:37,45:40};
const baseAgeFrom46=v=>{v=Math.round(+v)||0;if(v in AGE_TESTED)return AGE_TESTED[v];if(v>45)return 24;if(v>=32)return v-5;if(v>28)return v-4;if(v>24)return v-3;return Math.max(16,v-Math.floor((v-10)/6))};
const FORMV={A:1.8,B:0.9,C:0,D:-0.9,E:-1.8},FORMC={A:'#2ec4b6',B:'#7bd23c',C:'#e0a21b',D:'#e8741f',E:'#e04848'};
const formGrade=x=>{if(!Number.isFinite(x))return null;let b='C',d=1e9;for(const k in FORMV){const e=Math.abs(FORMV[k]-x);if(e<d){d=e;b=k}}return b};
const INT64_MAX=9223372036854775807n,SAFE_MAX=9007199254740991;
/* 能力上限开关：默认不限制（255 不是游戏上限）；需要时可在体检页手动打开。 */
/* ===== 数值限制：全部来自你发来的存档与游戏内实测 ===== */
const LIM={
 overall:[1,999,'OVR（_overall）','测试5：OVR 500 显示 514、999 显示 991；曼联档 28 人 OVR 255 显示正常'],
 attr1:[1,255,'26 项能力（等级 1 的球员）','曼联档：28 名 1 级球员 26 项能力全 255，显示正常；1 级球员的显示不受能力影响'],
 attrN:[1,120,'26 项能力（等级 ≥2 的球员）','巴萨测试：能力 120 显示正常（OVR 79→87）；150 时显示降 20~36；170 降 58；200 以上显示个位数或 1'],
 ca:[1,300,'CA','巴萨测试：CA 300 显示正常；存档实测 128–180'],
 pa:[1,300,'PA（不低于 CA）','巴萨档有 PA 300 的球员；世界数据实测 78–300'],
 form33:[1,3,'状态等级 parameters[33]','两份存档实测 1–3'],
 height:[150,210,'身高 cm','两份存档实测 168–200'],
 weight:[50,100,'体重 kg','两份存档实测 62–96'],
 wage:[1,350,'周薪（千欧）','两份存档实测 1–318'],
 until:[0,7,'合同剩余（年）','两份存档与世界数据实测 1–7；0 表示本季到期'],
 level:[1,100,'等级 / 等级上限','原修改器实测上限 100；存档实测 1–43'],
 cp:[0,198,'剩余成长点（且 ≤ 2×等级−2）','两份存档全为 0；成长点预算为 2×等级−2，100 级时正好 198'],
 age:[16,40,'年龄','#46 编码实测换算范围；存档实测 #46 为 15–36'],
 sat:[0,100,'满意度 / 信任','存档实测 0–100'],
 fatigue:[0,100,'疲劳','存档实测 0–15'],
 wca:[1,300,'世界数据 CA / PA','世界数据实测 CA 42–194、PA 78–300'],
 wvalue:[0,300,'世界数据 身价（百万欧）','世界数据实测 0.1–250'],
 wwage:[1,350,'世界数据 周薪','世界数据实测 1–278'],
 wuntil:[0,7,'世界数据 合同（年）','世界数据实测 1–7'],
};
let limOn=true;try{limOn=localStorage.getItem('xray_lim_v3')!=='0'}catch(e){}
const LV=(k,v)=>{v=Math.round(Number(v)||0);return limOn?Math.max(LIM[k][0],Math.min(LIM[k][1],v)):v};
const attrMax=p=>N((p.level_info||{}).level)<=1?LIM.attr1[1]:LIM.attrN[1];
const LA=(p,v)=>{v=Math.round(Number(v)||0);return limOn?Math.max(1,Math.min(attrMax(p),v)):Math.max(0,v)};
const cpMax=p=>Math.min(LIM.cp[1],Math.max(0,2*N((p.level_info||{}).level)-2));
const LCP=(p,v)=>{v=Math.round(Number(v)||0);return limOn?Math.max(0,Math.min(cpMax(p),v)):Math.max(0,v)};

const SPT_LABEL=['主罚人 1','主罚人 2','主罚人 3','主罚人 4','主罚人 5','主罚人 6'];

/* ================= 存档数据层 =================
   容器 key：p<i> = 球员卡 JSON（gameplayers 第 i 行）；m:<key> = meta；sq = 阵容；T:<table> = 整张表
   每次修改都先给容器做快照，支持多步撤销；保存时只重写改过的容器，其他原样保留。 */
let editSeq=0,savedSeq=0,formMem={},lastTab='home';
let S=null,fname='',cache=new Map(),dirty=new Set(),undoStack=[],changeLog=[],IDX=null,ratingsIdx=null;
let tab='home',pq='',psort='ovr',pdesc=true,curCard=null,wq={q:'',lg:'',grp:'',minPa:'',maxAge:'',sort:'pa',desc:true,page:0};
function slot(key){if(key[0]==='p')return [S.tables.gameplayers.rows[+key.slice(1)],2];if(key==='sq')return [S.tables.squads.rows[0],1];if(key.startsWith('m:'))return [S.meta,key.slice(2)];throw Error('bad key '+key)}
function obj(key){if(!cache.has(key)){const [o,k]=slot(key);cache.set(key,parseX(o[k]))}return cache.get(key)}
const M=k=>obj('m:'+k),SQ=()=>obj('sq'),P=i=>obj('p'+i);
const hasMeta=k=>S&&Object.prototype.hasOwnProperty.call(S.meta,k);
function change(label,keys,fn){
  const snap={label,items:keys.map(k=>k==='G'?{k,rows:S.tables.gameplayers.rows.map(r=>r.slice()),pc:[...cache].filter(([x])=>x[0]==='p').map(([x,v])=>[x,JSON.stringify(v)]),pd:[...dirty].filter(x=>x[0]==='p'),d:dirty.has(k)}:k.startsWith('T:')?{k,rows:S.tables[k.slice(2)].rows.slice(),d:dirty.has(k)}:{k,json:JSON.stringify(obj(k)),d:dirty.has(k)})};
  let r;try{r=fn()}catch(e){console.error(e);restore(snap);toast('操作失败：'+e.message,true);return}
  keys.forEach(k=>dirty.add(k));undoStack.push(snap);if(undoStack.length>40)undoStack.shift();
  changeLog.push({label,t:new Date()});editSeq++;bar();return r;
}
function restore(snap){snap.items.forEach(x=>{if(x.k==='G'){S.tables.gameplayers.rows=x.rows;for(const k of [...cache.keys()])if(k[0]==='p')cache.delete(k);for(const k of [...dirty])if(k[0]==='p')dirty.delete(k);x.pc.forEach(([k,j])=>cache.set(k,parseX(j)));x.pd.forEach(k=>dirty.add(k))}
  else if(x.k.startsWith('T:'))S.tables[x.k.slice(2)].rows=x.rows;else cache.set(x.k,parseX(x.json));if(!x.d)dirty.delete(x.k)});if(snap.items.some(x=>x.k==='G')&&S){buildIdx();worldCache=null;ratingsIdx=null}}
function undo(){const s=undoStack.pop();if(!s)return;restore(s);editSeq++;changeLog.push({label:'撤销：'+s.label,t:new Date()});buildIdx();worldCache=null;ratingsIdx=null;bar();render();toast('已撤销「'+s.label+'」')}
function bar(){
  const b=$('#btnSave'),n=dirty.size,unsaved=editSeq!==savedSeq&&n>0;b.disabled=!S;b.classList.toggle('dirty',unsaved);b.dataset.n=n;b.title=n?`与原文件相比有 ${n} 个数据块被修改（Ctrl+S）`:'Ctrl+S';
  $('#btnUndo').disabled=!undoStack.length;$('#btnUndo').title=undoStack.length?'撤销：'+undoStack[undoStack.length-1].label+'（Ctrl+Z）':'Ctrl+Z';
  document.title=(unsaved?'● ':'')+'73ML 存档透视修改器 X-Ray';
}

async function loadFile(f){
  if(S&&dirty.size&&editSeq!==savedSeq&&!(await confirmDlg('当前存档有未保存的修改，确定打开新文件并放弃这些修改？')))return;
  $('#view').innerHTML='<div class="loading"><div class="spin"></div>正在解压并解析存档（大文件需要几秒）…</div>';document.body.classList.remove('nofile');
  await new Promise(r=>setTimeout(r,30));
  try{
    if(!RAW_OK)toast('当前浏览器不支持精确大整数解析，19 位编号可能失真，请使用最新版 Chrome / Edge',true);
    const buf=await f.arrayBuffer(),txt=await gunzip(buf);const d=parseX(txt);
    if(d.format!=='73ml-save'||!d.tables||!d.meta)throw Error('不是 73ML 的 .imlsave 存档');
    S=d;fname=f.name;cache=new Map();dirty=new Set();editSeq=savedSeq=0;formMem={};bSel=new Set();addRecs=[];addLog=[];undoStack=[];changeLog=[];IDX=null;ratingsIdx=null;curCard=null;
    S.__rawLen=txt.length;S.__gzLen=buf.byteLength;tab='home';buildIdx();bar();render();
    toast('已载入 '+f.name+' · '+IDX.cards.length+' 名球员');
  }catch(e){console.error(e);S=null;document.body.classList.add('nofile');render();toast('打开失败：'+e.message,true)}
}
async function saveFile(){
  if(!S)return;
  try{
    /* 临时把改过的数据块写回再序列化，随后还原原始字符串：这样保存后依然可以撤销到原文件状态 */
    const back=[];for(const k of dirty){if(k.startsWith('T:')||k==='G')continue;const [o,kk]=slot(k);back.push([o,kk,o[kk]]);o[kk]=JSON.stringify(cache.get(k))}
    let text;try{text=JSON.stringify(S,(k,v)=>k.startsWith('__')?undefined:v)}finally{back.forEach(([o,kk,v])=>{o[kk]=v})}
    const out=await gzip(text);
    const name=fname.replace(/\.imlsave$/i,'').replace(/-(xray|edited)$/,'')+'-xray.imlsave';
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([out],{type:'application/octet-stream'}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    savedSeq=editSeq;bar();toast('已导出 '+name+'（'+(out.length/1048576).toFixed(2)+' MB）');
  }catch(e){console.error(e);toast('保存失败：'+e.message,true)}
}

/* ================= 索引：球员 / 世界数据 / 名字 ================= */
function worldKeys(){return Object.keys(S.meta).filter(k=>/^iml_world(_v1|_lg_\d+)$/.test(k))}
function buildIdx(){
  const rows=S.tables.gameplayers.rows,sum=S.summary||{};
  const W={byCard:new Map(),byId:new Map(),clubs:new Map(),files:[]};
  for(const k of worldKeys()){let w;try{w=M(k)}catch(e){continue}
    const comp=N(w.competition);W.files.push({k,comp,season:N(w.season)});
    for(const [cid,c] of Object.entries(w.clubs||{}))if(!W.clubs.has(cid))W.clubs.set(cid,{name:c.name,league:c.league,comp,k,c});
    for(const [pid,r] of Object.entries(w.players||{})){const ref={k,pid,comp};if(!W.byId.has(pid))W.byId.set(pid,ref);if(r&&r.card!=null&&!W.byCard.has(K(r.card)))W.byCard.set(K(r.card),ref)}}
  const rel=new Map();try{for(const [pid,o] of Object.entries((M('iml_finance_v1').relationships||{}).players||{}))if(o&&o.card!=null)rel.set(K(o.card),{pid,o})}catch(e){}
  const extraNames=new Map();
  const addName=(c,n)=>{if(c!=null&&n&&!extraNames.has(K(c)))extraNames.set(K(c),String(n))};
  try{for(const s of Object.values(M('iml_youth_v1').seasons||{}))for(const x of s.drawn||[])addName(x.card,x.name)}catch(e){}
  try{const mk=M('iml_market_v1');for(const x of [...(mk.signed||[]),...(mk.sold||[])])addName(x.card,x.name)}catch(e){}
  try{for(const x of M('iml_finance_v1').left||[])addName(x.card,x.name)}catch(e){}
  const sqObj=SQ(),list=sqObj.squad_data.player_list||[],ord=(((sqObj.squad_data.squad_gameplan||{}).match_plan_settings)||{}).order||[];
  const inSquad=new Map();list.forEach((e,j)=>inSquad.set(K(e.gameplayer_id.id),{j,num:N(e.uniform_number),slot:N(ord[j])}));
  const cards=rows.map((r,i)=>{const card=K(r[0]);return {i,card,serial:K(r[1])}});
  IDX={W,rel,extraNames,cards,byCard:new Map(cards.map(c=>[c.card,c])),inSquad,scope:N(sum.comp)+':'+N(sum.team)};
}
function wrecOf(card){const x=IDX.W.byCard.get(card)||(IDX.rel.get(card)&&IDX.W.byId.get(IDX.rel.get(card).pid));if(!x)return null;const r=(M(x.k).players||{})[x.pid];return r?{...x,r}:null}
/* ===== 球员卡显示（沿用原修改器：PESDB 卡图、卡片类型、国旗） ===== */
const NATZH={"144":"阿根廷","145":"玻利维亚","146":"巴西","147":"智利","148":"哥伦比亚","149":"厄瓜多尔","150":"巴拉圭","151":"秘鲁","152":"乌拉圭","153":"委内瑞拉","197":"比利时","198":"波斯尼亚和黑塞哥维那","199":"保加利亚","200":"克罗地亚","201":"塞浦路斯","202":"捷克","203":"丹麦","204":"英格兰","205":"爱沙尼亚","206":"法罗群岛","207":"芬兰","208":"法国","209":"格鲁吉亚","210":"德国","211":"直布罗陀","212":"希腊","213":"匈牙利","214":"冰岛","215":"意大利","216":"拉脱维亚","217":"列支敦士登","218":"立陶宛","219":"卢森堡","220":"北马其顿","221":"马耳他","222":"摩尔多瓦","223":"黑山","224":"荷兰","225":"北爱尔兰","226":"挪威","227":"波兰","228":"葡萄牙","229":"爱尔兰","230":"罗马尼亚","231":"俄罗斯","232":"苏格兰","233":"塞尔维亚","234":"斯洛伐克","235":"斯洛文尼亚","236":"西班牙","237":"瑞典","238":"瑞士","239":"土耳其","240":"乌克兰","241":"威尔士"};
const NAT_ISO={144:'AR',145:'BO',146:'BR',147:'CL',148:'CO',149:'EC',150:'PY',151:'PE',152:'UY',153:'VE',197:'BE',198:'BA',199:'BG',200:'HR',201:'CY',202:'CZ',203:'DK',205:'EE',206:'FO',207:'FI',208:'FR',209:'GE',210:'DE',211:'GI',212:'GR',213:'HU',214:'IS',215:'IT',216:'LV',217:'LI',218:'LT',219:'LU',220:'MK',221:'MT',222:'MD',223:'ME',224:'NL',226:'NO',227:'PL',228:'PT',229:'IE',230:'RO',231:'RU',233:'RS',234:'SK',235:'SI',236:'ES',237:'SE',238:'CH',239:'TR',240:'UA'};
const NAT_SUB={204:'gbeng',232:'gbsct',241:'gbwls'};
const natFlag=id=>{const c=NAT_ISO[id];if(c)return String.fromCodePoint(...[...c].map(x=>127397+x.charCodeAt(0)));const t=NAT_SUB[id];return t?String.fromCodePoint(127988,...[...t].map(x=>917504+x.charCodeAt(0)),917631):''};
const natLabelZ=id=>{id=N(id);const f=natFlag(id);return (f?'<span class="flag">'+f+'</span> ':'')+esc(NATZH[id]||(typeof NAT!=='undefined'&&NAT[id])||('国籍 #'+id))};
function guessType(c){c=String(c);if(c.length<=7)return 'Standard';if(c.length>=14){if(c.startsWith('89'))return 'Big Time';if(c.startsWith('88'))return 'Epic';if(c.startsWith('105'))return 'Highlight';if(c.startsWith('106'))return 'Show Time';if(c.startsWith('52'))return 'Trending'}return null}
const TYPE_COL=[[/show\s*time/i,'#7b3fe4','#fff'],[/highlight/i,'#0f8f83','#fff'],[/big\s*time/i,'#c2410c','#fff'],[/epic/i,'#e0b43a','#201600'],[/trending/i,'#2e8b3d','#fff'],[/legend/i,'#9a6b2f','#fff'],[/standard/i,'#4b5563','#fff']];
const typeTag=t=>{if(!t)return '';const c=TYPE_COL.find(x=>x[0].test(t));return `<span class="tag" style="background:${c?c[1]:'#4b5563'};color:${c?c[2]:'#fff'};font-weight:700">${esc(t)}</span>`};
let OV={};try{OV=JSON.parse(localStorage.getItem('73ml_names')||'{}')||{}}catch(e){}
const cardImgUrl=c=>(OV[c]&&OV[c].img)||('https://pesdb.net/assets/img/card/f'+c+'.png');
const cardTypeOf=c=>(OV[c]&&OV[c].type)||guessType(c);
const psLabel=(t,id)=>{id=N(id);if(!id)return '–';return (typeof t!=='undefined'&&t[id])||('风格 #'+id)};
function thumbHTML(card,name,cls){const ini=esc(String(name||'?').replace(/^#/,'').split(/[\s·.]+/).filter(Boolean).map(w=>[...w][0]).join('').slice(0,2));return `<div class="thumb ${cls||''}"><span>${ini}</span><img src="${esc(cardImgUrl(card))}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()"></div>`}
function nameOf(i){const c=IDX.cards[i],p=P(i);return p.player_name||p.name||(wrecOf(c.card)||{r:{}}).r.name||IDX.extraNames.get(c.card)||(OV[c.card]&&OV[c.card].name)||('#'+c.card)}
function posOf(p){return POS[N(p.parameters[0])]||'?'}
function ageOf(p){return baseAgeFrom46(p.parameters[46])+Math.max(0,N(p._iml_years)||0)}
function worldAge(r){const b=r&&r.born,d=(S.summary||{}).date;if(!b||!d||!/^\d{4}-\d\d-\d\d/.test(b))return null;return +d.slice(0,4)-+b.slice(0,4)-(b.slice(5)>d.slice(5)?1:0)}
function clubName(id){if(id==null)return '—';const c=IDX.W.clubs.get(String(N(id)));if(String(N(id))===String(N(S.summary.team)))return S.summary.team_name||(c&&c.name)||id;return c?c.name:('#'+id)}
function healthOf(card,i){try{const H=M('iml_health_v1').cards||{};const w=wrecOf(card);return H[card]||(w&&H[w.pid])||null}catch(e){return null}}
function formX(card){try{const x=(M('iml_form_v1').x||{})[card];return x==null?NaN:N(x)}catch(e){return NaN}}
function relOf(card){return IDX.rel.get(card)||null}

/* ================= 能力值构成拆解 ================= */
/* 实测结论：当前值 parameters 与基础值 _careerplan_base_parameters 之差主要来自等级加点；
   _iml_perm 是 iml 模拟系统的变动日志（青训入队扣减、每 4 轮一次的成长），_iml_mods 是带到期赛季的临时加成。
   不同球员的日志有的已折算进基础值、有的没有，因此日志只作追溯显示，不参与加减。 */
function composition(p,ix){
  const cur=N(p.parameters[ix]),B=p._careerplan_base_parameters,base=Array.isArray(B)?N(B[ix]):cur;
  let youth=0,grow=0,other=0;for(const [key,dl] of Object.entries(p._iml_perm||{})){const v=N((dl||{})[ix]);if(!v)continue;if(/^youth/.test(key))youth+=v;else if(/^grow-/.test(key))grow+=v;else other+=v}
  let mods=0;for(const m of p._iml_mods||[]){const v=N(((m||{}).deltas||{})[ix]);if(v)mods+=v}
  return {cur,base,diff:cur-base,youth,grow:grow+other,mods};
}

/* ================= 比赛评分索引（当前生涯） ================= */
function ratings(){
  if(ratingsIdx)return ratingsIdx;
  const T=S.tables.iml_player_ratings;const by=new Map(),scope=IDX.scope,team=N(S.summary.team);
  const C=T&&T.cols?T.cols:['scope','season','fixture','team_id','player','opponent','rating','minutes','started','goals','assists','result','gf','ga','best','source','version'];
  const ci=n=>C.indexOf(n);const [cS,cSe,cF,cT,cP,cR,cMi,cSt,cG,cA,cB,cRes]=['scope','season','fixture','team_id','player','rating','minutes','started','goals','assists','best','result'].map(ci);
  const league=new Map();
  for(const r of (T&&T.rows)||[]){if(r[cS]!==scope)continue;const key=r[cP];
    const e={s:N(r[cSe]),f:N(r[cF]),t:N(r[cT]),r:N(r[cR]),m:N(r[cMi]),st:N(r[cSt]),g:N(r[cG]),a:N(r[cA]),b:N(r[cB]),res:r[cRes]};
    if(e.t===team){if(!by.has(key))by.set(key,[]);by.get(key).push(e)}
    const lk=key+'|'+e.t;let L=league.get(lk);if(!L){L={key,t:e.t,n:0,sum:0,g:0,a:0,seasons:{}};league.set(lk,L)}
    const ss=L.seasons[e.s]||(L.seasons[e.s]={n:0,sum:0,g:0,a:0});ss.n++;ss.sum+=e.r;ss.g+=e.g;ss.a+=e.a;}
  by.forEach(v=>v.sort((a,b)=>a.s-b.s||a.f-b.f));
  return ratingsIdx={by,league,cols:C};
}
function seasonAgg(list){const out={};for(const e of list){const s=out[e.s]||(out[e.s]={n:0,sum:0,g:0,a:0,b:0,min:0,w:0,d:0,l:0});s.n++;s.sum+=e.r;s.g+=e.g;s.a+=e.a;s.b+=e.b;s.min+=e.m;if(e.res==='W')s.w++;else if(e.res==='D')s.d++;else if(e.res==='L')s.l++}return out}
function spark(vals,w=220,h=44){if(!vals.length)return '<span class="hint">暂无评分</span>';const lo=4,hi=10,n=vals.length,dx=n>1?(w-8)/(n-1):0;
  const pts=vals.map((v,k)=>[4+k*dx,h-4-(v-lo)/(hi-lo)*(h-8)]);const y6=h-4-(6-lo)/(hi-lo)*(h-8),y7=h-4-(7-lo)/(hi-lo)*(h-8);
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><line x1="0" x2="${w}" y1="${y6}" y2="${y6}" stroke="#2a3a5c" stroke-dasharray="3 3"/><line x1="0" x2="${w}" y1="${y7}" y2="${y7}" stroke="#2a3a5c" stroke-dasharray="3 3"/><polyline fill="none" stroke="#2dd4bf" stroke-width="2" points="${pts.map(p=>p.map(x=>x.toFixed(1)).join(',')).join(' ')}"/>${pts.map((p,k)=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4" fill="${vals[k]>=8?'#ffd166':vals[k]<6?'#ff6b6b':'#2dd4bf'}"><title>${vals[k]}</title></circle>`).join('')}</svg>`}

/* ================= 体检：规则 ================= */
function diagnose(){
  const out=[],rows=S.tables.gameplayers.rows,add=(o)=>out.push(o);
  /* 1 教练钱包溢出 */
  try{const c=M('iml_coach_v1'),bal=big(c.wallet&&c.wallet.balance_eur);
    if(bal>10000000000000679000n)add({sev:'warn',id:'wallet64',title:'教练钱包超过存档实测最大值',detail:`当前 balance_eur = ${bal.toLocaleString()}，超过你的巴萨存档里实测能正常运行的 10,000,000,000,000,679,000。`,fix:[{label:'改为 9,007,199,254,740,991（安全上限）',fn:()=>fixWallet()}]});
    else if(bal>BigInt(SAFE_MAX))add({sev:'info',id:'walletjs',title:'教练钱包超过 JavaScript 安全整数',detail:`balance_eur = ${bal.toLocaleString()}，超过 2^53，网页/脚本里做加减会丢精度。`,fix:[{label:'改为 9,007,199,254,740,991',fn:()=>fixWallet()}]});
  }catch(e){}
  /* 2 球员卡规则 */
  const paLow=[],over255=[],lvl=[],fit=[],aslot=[],lenBad=[],contract=[],zero=[],cpNeg=[];
  rows.forEach((r,i)=>{const p=P(i),ca=p._iml_ca||{},nm=nameOf(i);
    if(Number.isFinite(N(ca.ca))&&Number.isFinite(N(ca.pa))&&N(ca.pa)<N(ca.ca))paLow.push({i,t:`${nm} ${N(ca.ca)}/${N(ca.pa)}`});
    const o=ATTRS.filter(([ix])=>N(p.parameters[ix])>255).length+(N(p._overall)>255?1:0)+(N(ca.ca)>255?1:0)+(N(ca.pa)>255?1:0);if(o)over255.push({i,t:`${nm} ×${o}`});
    if(ATTRS.some(([ix])=>!(N(p.parameters[ix])>0)))zero.push({i,t:nm});
    const li=p.level_info||{};if(N(li.level)>N(li.level_limit))lvl.push({i,t:`${nm} Lv${N(li.level)}/${N(li.level_limit)}`});if(N(li.customize_point)<0)cpNeg.push({i,t:nm});
    const mp=posOf(p);if(PFI[mp]&&N(p.parameters[PFI[mp]])!==2)fit.push({i,t:`${nm}（${mp}=${N(p.parameters[PFI[mp]])}）`});
    const as=(p.additional_skill_id||[]).map(N).slice(0,5).filter(Boolean);if(as.length!==new Set(as).size||as.some(x=>x>73))aslot.push({i,t:nm});
    if(Array.isArray(p._careerplan_base_parameters)&&p._careerplan_base_parameters.length!==p.parameters.length)lenBad.push({i,t:nm});
    const ct=p._iml_contract||{};if(ct.until!=null&&N(ct.until)<=0)contract.push({i,t:nm});
  });
  if(paLow.length)add({sev:'warn',id:'palow',title:`${paLow.length} 名球员潜力 PA 低于当前能力 CA`,detail:'模拟成长按 PA−CA 的差距推进；PA 低于 CA 时这些球员不会再成长，甚至可能被判定为下滑。',items:paLow.map(x=>x.t),fix:[{label:'把 PA 提到等于 CA',fn:()=>fixPaLow(paLow.map(x=>x.i))}]});
    /* 实测（测试4/5）：游戏显示的综合能力 ≈ OVR + 小幅修正；26 项能力超过约 120 后显示反而下降（150 降 20~36、170 降 58、200 以上显示个位数或 1）；等级 1 的球员不受影响。 */
  const hiAttr=[];rows.forEach((r,i)=>{const p=P(i);if(N((p.level_info||{}).level)<=1)return;const mx=Math.max(...ATTRS.map(([ix])=>N(p.parameters[ix])));if(mx>120)hiAttr.push({i,mx})});
  if(hiAttr.length)add({sev:hiAttr.some(x=>x.mx>=150)?'error':'warn',id:'attrhigh',title:`${hiAttr.length} 名球员的能力值高于 120，游戏内显示会下降`,detail:'实测：游戏“能力”列 ≈ OVR + 小幅修正。26 项能力超过约 120 后显示反而降低（150 时降 20~36，170 时降 58，200 以上显示个位数或 1）。想让显示变高请改 OVR（实测 999 可正常显示），能力保持在 120 以内。等级 1 的球员不受影响。',items:hiAttr.map(x=>`${nameOf(x.i)} 最高 ${x.mx}`),fix:[{label:'把超过 120 的能力降到 120',fn:()=>change('能力降到 120',hiAttr.map(x=>'p'+x.i),()=>hiAttr.forEach(x=>{const p=P(x.i),B=p._careerplan_base_parameters;ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])>120)p.parameters[ix]=120;if(Array.isArray(B)&&N(B[ix])>120)B[ix]=120})}))}]});
  const oor=[];rows.forEach((r,i)=>{const p=P(i),ca=p._iml_ca||{},ct=p._iml_contract||{},li=p.level_info||{},bad=[];const chk=(k,v,lab)=>{v=N(v);if(Number.isFinite(v)&&(v<LIM[k][0]||v>LIM[k][1]))bad.push(lab+' '+v)};
    chk('overall',p._overall,'OVR');chk('ca',ca.ca,'CA');chk('pa',ca.pa,'PA');chk('form33',p.parameters[33],'状态#33');chk('height',p.parameters[47],'身高');chk('weight',p.parameters[48],'体重');chk('wage',ct.wage,'周薪');chk('until',ct.until,'合同');chk('level',li.level,'等级');chk('level',li.level_limit,'等级上限');
    if(N(li.level)<=1){const mx=Math.max(...ATTRS.map(([ix])=>N(p.parameters[ix])));if(mx>LIM.attr1[1])bad.push('能力 '+mx)}
    if(bad.length)oor.push({i,t:nameOf(i)+'：'+bad.join('、')})});
  if(oor.length)add({sev:'warn',id:'oor',title:`${oor.length} 名球员有数值超出存档实测范围`,detail:'范围见本页“数值限制”表。超出范围的数值没有在你的存档里出现过，可能导致显示或结算异常。（能力过高、成长点超预算另有单独检查）',items:oor.map(x=>x.t),fix:[{label:'全部拉回限制范围',fn:()=>fixLimits(oor.map(x=>x.i))}]});
  /* 成长点预算：存档里 已分配点数 + 剩余成长点 = 2×等级−2（原修改器成长样本 139 个中 132 个吻合，本存档有分配记录的 6 名球员全部吻合）。剩余点远超预算时，游戏反推出的“已分配点数”为负数，疑似导致能力显示为 1。 */
  const cpBad=[];rows.forEach((r,i)=>{const li=P(i).level_info||{},cp=N(li.customize_point),bud=2*N(li.level)-2;if(Number.isFinite(cp)&&Number.isFinite(bud)&&cp>Math.max(0,bud))cpBad.push({i,cp,bud})});
  if(cpBad.length)add({sev:'error',id:'cpbudget',title:`${cpBad.length} 名球员的剩余成长点超过等级预算`,detail:'已分配点数 + 剩余成长点 应等于 2×等级−2。剩余成长点大于这个数时，游戏算出的已分配点数会是负数，这是能力显示为 1 的最可疑原因。修复会把剩余成长点改回 0（与原存档一致）。',items:cpBad.map(x=>`${nameOf(x.i)} ${x.cp}（预算 ${x.bud}）`),fix:[{label:'剩余成长点改回 0',fn:()=>change('剩余成长点改回 0',cpBad.map(x=>'p'+x.i),()=>cpBad.forEach(x=>{P(x.i).level_info.customize_point=0}))}]});
  if(zero.length)add({sev:'warn',id:'zero',title:`${zero.length} 名球员存在 0 或无效的能力值`,detail:'26 项能力中有数值为 0、负数或非数字，通常是手工编辑失误。',items:zero.map(x=>x.t),fix:[{label:'无效值改为 40',fn:()=>fixZero(zero.map(x=>x.i))}]});
  if(lvl.length)add({sev:'warn',id:'lvl',title:'等级超过等级上限',detail:'level 大于 level_limit，升级逻辑可能异常。',items:lvl.map(x=>x.t),fix:[{label:'把等级设为上限',fn:()=>fixLevel(lvl.map(x=>x.i))}]});
  if(cpNeg.length)add({sev:'warn',id:'cp',title:'剩余成长点为负数',items:cpNeg.map(x=>x.t),fix:[{label:'归零',fn:()=>change('成长点归零',cpNeg.map(x=>'p'+x.i),()=>cpNeg.forEach(x=>{P(x.i).level_info.customize_point=0}))}]});
  if(fit.length)add({sev:'warn',id:'fit',title:'主位置熟练度不是满级',detail:'parameters[0] 是主位置，对应的熟练度格（parameters[1–13]）应为 2，否则主位置会被当作“不熟练”。',items:fit.map(x=>x.t),fix:[{label:'主位置熟练度设为 2',fn:()=>fixFit(fit.map(x=>x.i))}]});
  if(aslot.length)add({sev:'warn',id:'aslot',title:'附加技能槽有重复或越界 ID',items:aslot.map(x=>x.t),fix:[{label:'去重并清除越界 ID',fn:()=>fixAslot(aslot.map(x=>x.i))}]});
  if(lenBad.length)add({sev:'error',id:'len',title:'成长基础数组长度与 parameters 不一致',detail:'无法自动修复，请到“存档结构”里手动检查这些球员的原始 JSON。',items:lenBad.map(x=>x.t)});
  if(contract.length)add({sev:'warn',id:'contract',title:`${contract.length} 名球员合同剩余 0 年`,detail:'赛季结束结算时这些球员会合同到期离队。',items:contract.map(x=>x.t),fix:[{label:'统一续约 3 年',fn:()=>fixContract(contract.map(x=>x.i))}]});
  /* 3 阵容 */
  try{const sd=SQ().squad_data,list=sd.player_list||[],ms=(sd.squad_gameplan||{}).match_plan_settings||{},ord=ms.order||[];
    const miss=list.map((e,j)=>({j,c:K(e.gameplayer_id.id)})).filter(x=>!IDX.byCard.has(x.c));
    if(miss.length)add({sev:'error',id:'sqmiss',title:`阵容里有 ${miss.length} 个不存在的球员引用`,detail:'player_list 指向的球员卡已被删除，进入阵容界面时可能报错。',items:miss.map(x=>'#'+x.c),fix:[{label:'从阵容中移除',fn:()=>fixSquadMissing(miss.map(x=>x.j))}]});
    const nums=new Map();list.forEach((e,j)=>{const n=N(e.uniform_number);nums.set(n,(nums.get(n)||[]).concat(j))});const dup=[...nums].filter(([n,a])=>a.length>1);
    if(dup.length)add({sev:'warn',id:'sqdup',title:'阵容号码重复',items:dup.map(([n,a])=>`${n} 号 ×${a.length}`),fix:[{label:'给重复者分配空号',fn:()=>fixDupNumbers()}]});
    const st=[];ord.forEach((s,j)=>{s=N(s);if(j<list.length&&s>=0&&s<11)st.push(s)});
    const dupSlot=st.length!==new Set(st).size;if(st.length!==11||dupSlot)add({sev:'warn',id:'sqxi',title:`首发人数异常（${st.length} 人${dupSlot?'，且有重复站位':''}）`,detail:'match_plan_settings.order 中 0–10 号槽位应各对应 1 名首发。请在“阵容站位”页调整。'});
    const F=formationRoles();const off=[];list.forEach((e,j)=>{const s=N(ord[j]);if(!(s>=0&&s<11))return;const c=IDX.byCard.get(K(e.gameplayer_id.id));if(!c)return;const role=POS[F[s]];const f=N(P(c.i).parameters[PFI[role]]);if(f===0)off.push(`${nameOf(c.i)} → ${role}`)});
    if(off.length)add({sev:'info',id:'sqoff',title:`${off.length} 名首发踢不熟练的位置`,detail:'站位所需位置的熟练度为 0，比赛中能力会打折。可在阵容页调整，或在球员透视里补熟练度。',items:off});
    const slotsOk=new Set(st);const cap=N(ms.captain);if(Number.isFinite(cap)&&cap!==255&&!slotsOk.has(cap))add({sev:'warn',id:'cap',title:'队长指向空站位',detail:`captain=${cap}，但该首发站位没有球员。`,fix:[{label:'改为首发中 OVR 最高者',fn:()=>fixCaptain()}]});
    const outside=IDX.cards.filter(c=>!IDX.inSquad.has(c.card));if(outside.length)add({sev:'info',id:'sqout',title:`${outside.length} 张球员卡不在阵容名单里`,detail:'这些球员在仓库/预备中，不会出现在比赛名单。',items:outside.map(c=>nameOf(c.i))});
  }catch(e){console.error(e)}
  /* 4 健康 / 状态 / 心态 */
  try{const H=M('iml_health_v1').cards||{};const inj=Object.entries(H).filter(([k,v])=>v&&v.injury);const tired=Object.entries(H).filter(([k,v])=>v&&N(v.fatigue)>=30);
    if(inj.length)add({sev:'warn',id:'inj',title:`${inj.length} 名球员带伤`,items:inj.map(([k])=>labelForHealthKey(k)),fix:[{label:'全部治愈',fn:()=>fixHealth(true,false)}]});
    if(tired.length)add({sev:'info',id:'tired',title:`${tired.length} 名球员疲劳 ≥ 30`,items:tired.map(([k,v])=>labelForHealthKey(k)+' '+N(v.fatigue)),fix:[{label:'疲劳清零',fn:()=>fixHealth(false,true)}]});
  }catch(e){}
  try{const low=[...IDX.rel].filter(([c,x])=>IDX.byCard.has(c)&&N(x.o.satisfaction)<45);
    if(low.length)add({sev:'info',id:'morale',title:`${low.length} 名球员满意度偏低（< 45）`,detail:'满意度低会影响续约谈判与转会意愿。',items:low.map(([c,x])=>nameOf(IDX.byCard.get(c).i)+' '+N(x.o.satisfaction)),fix:[{label:'满意度/信任设为 85',fn:()=>fixMorale(low.map(([c])=>c),85)}]});
  }catch(e){}
  /* 5 世界数据一致性 */
  const unnamed=[],caDiff=[];IDX.cards.forEach(c=>{const w=wrecOf(c.card);const p=P(c.i);if(!w&&!p.name&&!p.player_name&&!IDX.extraNames.has(c.card))unnamed.push('#'+c.card);
    if(w&&(N(w.r.pa)!==N((p._iml_ca||{}).pa)))caDiff.push({c,t:`${nameOf(c.i)} 卡${N((p._iml_ca||{}).pa)} / 世界${N(w.r.pa)}`})});
  const ageGap=[];IDX.cards.forEach(c=>{const w=wrecOf(c.card);if(!w)return;const wa=worldAge(w.r),ca=ageOf(P(c.i));if(wa!=null&&Math.abs(wa-ca)>=3)ageGap.push({c,w,ca,t:`${nameOf(c.i)} 卡${ca}岁 / 世界${wa}岁`})});
  if(ageGap.length)add({sev:'info',id:'agegap',title:`${ageGap.length} 名球员的世界数据年龄与球员卡差 3 岁以上`,detail:'比赛里显示的年龄来自球员卡（#46 + _iml_years）；世界数据的出生日期影响退役判断、身价与 AI 转会。通常出现在复制/新建的球员身上。',items:ageGap.map(x=>x.t),fix:[{label:'按球员卡年龄改写世界出生年份',fn:()=>fixBorn(ageGap)}]});
  if(unnamed.length)add({sev:'info',id:'unnamed',title:`${unnamed.length} 名球员找不到名字`,detail:'世界数据里没有对应记录，界面只能显示卡号。可在球员透视中填写编辑器显示名。',items:unnamed});
  if(caDiff.length)add({sev:'info',id:'wpa',title:`${caDiff.length} 名球员卡与世界数据的 PA 不一致`,detail:'球员卡 _iml_ca 与 iml_world 各存一份 CA/PA。转会估值、AI 报价读世界数据；成长读球员卡。',items:caDiff.map(x=>x.t),fix:[{label:'以球员卡为准同步到世界数据',fn:()=>fixWorldSync(caDiff.map(x=>x.c))}]});
  /* 6 存档体积 */
  try{const T=S.tables.iml_player_ratings;if(T){const other=T.rows.filter(r=>r[0]!==IDX.scope).length;if(other>2000)add({sev:'info',id:'slim',title:`评分表里有 ${nf(other)} 行属于其他生涯`,detail:`当前生涯是 ${IDX.scope}。其他生涯（之前用别的球队开档）留下的逐场评分仍占用大量空间，可在“存档结构”页清理。`,fix:[{label:'去存档结构页',fn:()=>{tab='struct';render()}}]})}}catch(e){}
  const order={error:0,warn:1,info:2};out.sort((a,b)=>order[a.sev]-order[b.sev]);return out;
}
function labelForHealthKey(k){const c=IDX.byCard.get(k);if(c)return nameOf(c.i);const w=IDX.W.byId.get(k);if(w){const r=(M(w.k).players||{})[w.pid];if(r){if(r.card!=null&&IDX.byCard.has(K(r.card)))return nameOf(IDX.byCard.get(K(r.card)).i);return r.name||k}}return '#'+k}
function formationRoles(){try{const f=(((SQ().squad_data.squad_gameplan||{}).formation)||[])[0]||{};return (f.formation_offensive||[]).map(x=>N(x.role))}catch(e){return []}}

/* ================= 修复动作 ================= */
function fixLimits(is){change('数值拉回限制范围',is.map(i=>'p'+i),()=>is.forEach(i=>{const p=P(i),B=p._careerplan_base_parameters,ca=p._iml_ca=p._iml_ca||{},ct=p._iml_contract=p._iml_contract||{},li=p.level_info||{};const cl=(k,v)=>Math.max(LIM[k][0],Math.min(LIM[k][1],Math.round(N(v)||0)));
  p._overall=cl('overall',p._overall);if(ca.ca!=null)ca.ca=cl('ca',ca.ca);if(ca.pa!=null)ca.pa=Math.max(cl('pa',ca.pa),N(ca.ca)||0);setBoth(p,33,cl('form33',p.parameters[33]));setBoth(p,47,cl('height',p.parameters[47]));setBoth(p,48,cl('weight',p.parameters[48]));
  if(ct.wage!=null)ct.wage=cl('wage',ct.wage);if(ct.until!=null)ct.until=cl('until',ct.until);if(li.level_limit!=null)li.level_limit=cl('level',li.level_limit);if(li.level!=null)li.level=Math.min(cl('level',li.level),N(li.level_limit)||100);
  const mx=attrMax(p);ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])>mx)p.parameters[ix]=mx;if(Array.isArray(B)&&N(B[ix])>mx)B[ix]=mx})}));render()}
function limitTable(){return `<details style="margin:0 0 10px"><summary class="hint" style="cursor:pointer">查看数值限制表（${Object.keys(LIM).length} 项）</summary><div class="tbl" style="margin-top:8px;max-height:none"><table><thead><tr><th>字段</th><th class="n">最小</th><th class="n">最大</th><th>依据</th></tr></thead><tbody>${Object.values(LIM).map(([a,b,n,src])=>`<tr><td>${esc(n)}</td><td class="n">${a}</td><td class="n">${b}</td><td class="muted" style="white-space:normal">${esc(src)}</td></tr>`).join('')}</tbody></table></div></details>`}
function fixWallet(){change('教练钱包改为安全上限',['m:iml_coach_v1'],()=>{M('iml_coach_v1').wallet.balance_eur=SAFE_MAX});render();toast('教练钱包已改为 9,007,199,254,740,991')}
function fixPaLow(is){change('PA 提到等于 CA',is.map(i=>'p'+i),()=>is.forEach(i=>{const c=P(i)._iml_ca;c.pa=N(c.ca)}));render();toast(`已修正 ${is.length} 名球员的 PA`)}
function fixClamp255(is){const wk=IDX.W.files.map(f=>'m:'+f.k);change('能力压回 255',[...is.map(i=>'p'+i),...wk],()=>{for(const f of IDX.W.files){for(const r of Object.values(M(f.k).players||{})){if(r&&N(r.ca)>255)r.ca=255;if(r&&N(r.pa)>255)r.pa=255}}is.forEach(i=>{const p=P(i);ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])>255)p.parameters[ix]=255;const B=p._careerplan_base_parameters;if(Array.isArray(B)&&N(B[ix])>255)B[ix]=255});if(N(p._overall)>255)p._overall=255;const c=p._iml_ca||{};if(N(c.ca)>255)c.ca=255;if(N(c.pa)>255)c.pa=255})});render();toast('已压回 255')}
function fixZero(is){change('修正无效能力值',is.map(i=>'p'+i),()=>is.forEach(i=>{const p=P(i);ATTRS.forEach(([ix])=>{if(!(N(p.parameters[ix])>0))p.parameters[ix]=40})}));render()}
function fixLevel(is){change('等级设为上限',is.map(i=>'p'+i),()=>is.forEach(i=>{const l=P(i).level_info;l.level=N(l.level_limit)}));render()}
function fixFit(is){change('主位置熟练度设为 2',is.map(i=>'p'+i),()=>is.forEach(i=>{const p=P(i),mp=posOf(p);p.parameters[PFI[mp]]=2;const B=p._careerplan_base_parameters;if(Array.isArray(B))B[PFI[mp]]=2}));render()}
function fixAslot(is){change('整理附加技能槽',is.map(i=>'p'+i),()=>is.forEach(i=>{const p=P(i),a=(p.additional_skill_id||[]).slice();const seen=new Set();for(let k=0;k<Math.min(5,a.length);k++){const v=N(a[k]);if(!v||v>73||seen.has(v))a[k]=0;else seen.add(v)}p.additional_skill_id=a}));render()}
function fixContract(is){change('合同续约 3 年',is.map(i=>'p'+i),()=>is.forEach(i=>{const c=P(i)._iml_contract;c.until=3}));render()}
function fixSquadMissing(js){change('移除无效阵容引用',['sq'],()=>{const sd=SQ().squad_data,ms=sd.squad_gameplan.match_plan_settings;[...js].sort((a,b)=>b-a).forEach(j=>{sd.player_list.splice(j,1);if(Array.isArray(ms.order)){ms.order.splice(j,1);ms.order.push(255)}})});buildIdx();render()}
function freeNumber(used){for(let n=1;n<=99;n++)if(!used.has(n))return n;return 99}
function fixDupNumbers(){change('分配不重复号码',['sq'],()=>{const L=SQ().squad_data.player_list,used=new Set();L.forEach(e=>{let n=N(e.uniform_number);if(used.has(n)||!(n>=1&&n<=99)){n=freeNumber(used);e.uniform_number=n}used.add(n)})});buildIdx();render()}
function starters(){const sd=SQ().squad_data,ord=sd.squad_gameplan.match_plan_settings.order||[];const out=[];sd.player_list.forEach((e,j)=>{const s=N(ord[j]);if(s>=0&&s<11){const c=IDX.byCard.get(K(e.gameplayer_id.id));out.push({j,s,c})}});return out.sort((a,b)=>a.s-b.s)}
function fixCaptain(){const st=starters().filter(x=>x.c);if(!st.length)return toast('没有首发球员',true);st.sort((a,b)=>N(P(b.c.i)._overall)-N(P(a.c.i)._overall));change('设置队长',['sq'],()=>{SQ().squad_data.squad_gameplan.match_plan_settings.captain=st[0].s});render();toast('队长已设为 '+nameOf(st[0].c.i))}
function fixHealth(inj,fat){change(inj?'治愈伤病':'疲劳清零',['m:iml_health_v1'],()=>{const H=M('iml_health_v1').cards||{};for(const v of Object.values(H)){if(!v)continue;if(inj)v.injury=null;if(fat)v.fatigue=0}});render()}
function fixMorale(cards,val){change('提升满意度',['m:iml_finance_v1'],()=>{const R=M('iml_finance_v1').relationships.players;for(const c of cards){const x=IDX.rel.get(c);if(x&&R[x.pid]){R[x.pid].satisfaction=val;R[x.pid].trust=Math.max(N(R[x.pid].trust)||0,val)}}});buildIdx();render()}
function fixBorn(list){const d=S.summary.date||'2026-07-01',keys=[...new Set(list.map(x=>'m:'+x.w.k))];change('改写世界出生年份',keys,()=>list.forEach(x=>{const r=wrecOf(x.c.card).r,md=(r.born&&/^\d{4}-(\d\d-\d\d)/.exec(r.born)||[0,'01-01'])[1];r.born=(+d.slice(0,4)-x.ca-(md>d.slice(5)?1:0))+'-'+md}));worldCache=null;render()}
function fixWorldSync(list){const keys=[...new Set(list.map(x=>'m:'+wrecOf(x.c.card).k))];change('同步 CA/PA 到世界数据',keys,()=>list.forEach(x=>{const w=wrecOf(x.c.card),ca=P(x.c.i)._iml_ca||{};w.r.ca=N(ca.ca);w.r.pa=N(ca.pa)}));render()}

/* ================= 视图：导航 ================= */
const TABS=[['home','◉','总览'],['diag','✚','体检'],['players','⚽','球员透视'],['batch','☑','批量编辑'],['add','＋','批量添加'],['ratings','★','评分统计'],['world','🌐','世界球员库'],['squad','▦','阵容站位'],['struct','{ }','存档结构']];
function renderNav(issues){const n=$('#nav');if(!S){n.innerHTML='';return}
  const e=issues.filter(x=>x.sev==='error').length,w=issues.filter(x=>x.sev==='warn').length;
  n.innerHTML=TABS.map(([k,i,l],j)=>`<button data-tab="${k}" class="${tab===k?'on':''}" title="Alt+${j+1}"><b>${i}</b><span>${l}</span>${k==='diag'&&(e||w)?`<span class="badge${e?'':' w'}">${e||w}</span>`:''}</button>`).join('')}
function render(){
  document.body.classList.toggle('nofile',!S);const v=$('#view');
  if(!S){$('#nav').innerHTML='';$('#finfo').textContent='X-Ray · 读懂存档里的每一个数值';v.innerHTML=vDrop();return}
  const sm=S.summary||{};$('#finfo').textContent=`${fname} · ${sm.team_name||''} · ${LEAGUES[N(sm.comp)]||sm.league_name||''} 第${N(sm.season)}季 第${N(sm.round)}/${N(sm.rounds)}轮`;
  let issues=[];try{issues=diagnose()}catch(e){console.error(e)}
  renderNav(issues);
  const fm=formMem[lastTab]=formMem[lastTab]||{};v.querySelectorAll('input[id],select[id],textarea[id]').forEach(el=>{if(/^(rawTxt|addFile|pq|wq|bq|bNq|psort|wlg|wgrp|wminpa|wmaxage|rawSel|bgrp|bscope)$/.test(el.id)||el.type==='file')return;fm[el.id]=el.type==='checkbox'?el.checked:el.value});
  try{v.innerHTML=({home:()=>vHome(issues),diag:()=>vDiag(issues),players:vPlayers,batch:vBatch,add:vAdd,ratings:vRatings,world:vWorld,squad:vSquad,struct:vStruct})[tab]()}
  catch(e){console.error(e);v.innerHTML=`<div class="card"><h2>页面出错</h2><p class="hint">${esc(e.message)}</p></div>`}
  const fm2=formMem[tab]||{};for(const id in fm2){const el=document.getElementById(id);if(!el||!v.contains(el))continue;if(el.type==='checkbox')el.checked=fm2[id];else el.value=fm2[id]}lastTab=tab;
  if(curCard)openPlayer(curCard,true);
}
function vDrop(){return `<div class="drop"><div class="ic">⌁</div><h2>打开 73ML 存档 (.imlsave)</h2>
<p class="hint">所有解析都在本机浏览器内完成，不上传任何数据。导出文件名带 <code>-xray</code>，原文件不变。</p>
<ul><li><b>体检</b>：发现溢出、PA&lt;CA、号码重复、空站位、无效引用等问题并一键修复</li><li><b>批量编辑 / 批量添加</b>：原修改器的批量修改与多站批量添加球员（PESDATA / eFootBase / PlayToStar / PESDB）</li><li><b>球员透视</b>：把每项能力拆成 基础 / 青训 / 成长 / 训练加成 / 等级成长</li><li><b>评分统计</b>：读取逐场评分，算出赛季均分、进球助攻、走势</li><li><b>世界球员库</b>：9 个联赛的全部球员，可搜索妖人并修改 CA/PA/身价/合同</li><li><b>阵容站位</b>：按阵型画出首发、队长、主罚人与位置熟练度</li><li><b>存档结构</b>：体积分析、清理其他生涯残留、直接编辑原始 JSON</li></ul><br>
<button class="pri" id="btnOpen2">选择存档文件</button><p class="hint" style="margin-top:14px">也可以直接把文件拖进窗口 · Ctrl+O 打开 · Ctrl+S 保存 · Ctrl+Z 撤销</p></div>`}

/* ================= 视图：总览 ================= */
function squadStats(){const ps=IDX.cards.map(c=>P(c.i));const avg=f=>{const v=ps.map(f).filter(Number.isFinite);return v.length?v.reduce((a,b)=>a+b,0)/v.length:NaN};
  return {n:ps.length,ovr:avg(p=>N(p._overall)),ca:avg(p=>N((p._iml_ca||{}).ca)),pa:avg(p=>N((p._iml_ca||{}).pa)),age:avg(ageOf),wage:ps.reduce((a,p)=>a+(N((p._iml_contract||{}).wage)||0),0),
   value:IDX.cards.reduce((a,c)=>{const w=wrecOf(c.card);return a+(w?N(w.r.value)||0:0)},0)}}
function vHome(issues){
  const sm=S.summary,f=hasMeta('iml_finance_v1')?M('iml_finance_v1'):{},co=hasMeta('iml_coach_v1')?M('iml_coach_v1'):{},st=squadStats();
  const e=issues.filter(x=>x.sev==='error').length,w=issues.filter(x=>x.sev==='warn').length,inf=issues.filter(x=>x.sev==='info').length;
  const score=Math.max(0,100-e*20-w*6-inf*1),col=score>=85?'#3ecf8e':score>=60?'#ffb454':'#ff6b6b';
  const club=(wrecOf(IDX.cards[0]?IDX.cards[0].card:'')||{}).r;const cw=IDX.W.clubs.get(String(N(sm.team)));
  const kp=(l,v,s)=>`<div class="kpi"><span>${l}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</div>`;
  const R=ratings(),top=[];R.by.forEach((list,key)=>{const cur=list.filter(x=>x.s===N(sm.season));if(cur.length){const c=IDX.byCard.get(key.slice(1));top.push({key,name:c?nameOf(c.i):key,n:cur.length,avg:cur.reduce((a,b)=>a+b.r,0)/cur.length,g:cur.reduce((a,b)=>a+b.g,0),a:cur.reduce((a,b)=>a+b.a,0)})}});
  top.sort((a,b)=>b.avg-a.avg);
  const honors=hasMeta('iml_honors_v1')?M('iml_honors_v1'):[];
  return `<div class="card"><div class="row" style="gap:18px;align-items:center">
   <div class="score" style="--v:${score};--c:${col}"><b style="color:${col}">${score}</b><small>健康分</small></div>
   <div class="grow"><h2 class="h2" style="margin-bottom:6px">${esc(sm.team_name||'')} · ${esc(LEAGUES[N(sm.comp)]||sm.league_name||'')}</h2>
   <p class="hint" style="margin:0 0 10px">第 ${N(sm.season)} 赛季 · 第 ${N(sm.round)}/${N(sm.rounds)} 轮 · 游戏日期 ${esc(sm.date||'')} · 排名 ${N(sm.rank)} · 积分 ${N(sm.points)}（${N(sm.won)}胜 ${N(sm.drawn)}平 ${N(sm.lost)}负）</p>
   <div class="row"><span class="tag bad">严重 ${e}</span><span class="tag warn">警告 ${w}</span><span class="tag">提示 ${inf}</span><button class="sm" data-tab="diag">查看体检报告 →</button></div></div></div></div>
  <div class="card"><h2>球队与财务</h2><div class="grid">
   ${kp('俱乐部预算',`€${cnUnit(BigInt(Math.round((N(f.budget)||0)*1e6)))}`,`存档值 ${nf(f.budget,1)}（单位：百万欧元）${N(f.budget)>1e6?' · 远超正常范围':''}`)}
   ${kp('教练钱包',`€${cnUnit(big((co.wallet||{}).balance_eur))}`,`balance_eur（单位：欧元）≈ ${Number(big((co.wallet||{}).balance_eur)).toExponential(2)}${big((co.wallet||{}).balance_eur)>INT64_MAX?' · ⚠ 已超 int64 上限':''}`)}
   ${kp('球员人数',st.n)}${kp('平均 OVR',r1(st.ovr))}${kp('平均 CA / PA',`${r1(st.ca)} / ${r1(st.pa)}`)}${kp('平均年龄',r1(st.age))}
   ${kp('周薪合计',`€${nf(st.wage)}K`,'_iml_contract.wage 之和')}${kp('世界数据身价合计',`€${nf(st.value,1)}M`)}
   ${cw?kp('俱乐部档位',`Tier ${esc(cw.c.tier)} · ${esc(cw.c.style||'')}`,`野心 ${esc(cw.c.ambition)} · 工资帽 €${esc(cw.c.wage_cap)}K`):''}
  </div></div>
  <div class="card"><h2>本赛季评分前五 <span class="r hint">来源：iml_player_ratings · 生涯 ${esc(IDX.scope)}</span></h2>
   ${top.length?`<table><thead><tr><th>球员</th><th class="n">场次</th><th class="n">均分</th><th class="n">进球</th><th class="n">助攻</th></tr></thead><tbody>${top.slice(0,5).map(x=>`<tr class="click" data-open="${esc(x.key.slice(1))}"><td>${esc(x.name)}</td><td class="n">${x.n}</td><td class="n"><b>${x.avg.toFixed(2)}</b></td><td class="n">${x.g}</td><td class="n">${x.a}</td></tr>`).join('')}</tbody></table>`:'<p class="hint">本赛季还没有评分记录。</p>'}</div>
  ${honors.length?`<div class="card"><h2>历史战绩</h2><table><thead><tr><th>赛季</th><th>联赛</th><th class="n">排名</th><th class="n">积分</th><th class="n">胜/平/负</th><th class="n">进/失</th><th>射手</th></tr></thead><tbody>${honors.map(h=>`<tr><td>${N(h.season)}</td><td>${esc(h.league||'')}</td><td class="n">${N(h.rank)}${h.is_champion?' 🏆':''}</td><td class="n">${N(h.points)}</td><td class="n">${N(h.won)}/${N(h.drawn)}/${N(h.lost)}</td><td class="n">${N(h.gf)}/${N(h.ga)}</td><td>${esc((h.scorer||{}).name||'')} ${h.scorer?N(h.scorer.n):''}</td></tr>`).join('')}</tbody></table></div>`:''}
  <div class="card"><h2>本次修改记录</h2>${changeLog.length?`<ol class="hint" style="margin:0;padding-left:20px">${changeLog.slice(-12).map(x=>`<li>${esc(x.label)} <span class="muted">${x.t.toLocaleTimeString()}</span></li>`).join('')}</ol>`:'<p class="hint" style="margin:0">还没有修改。所有改动都可以用 Ctrl+Z 逐步撤销，保存前不会写入文件。</p>'}</div>`;
}

/* ================= 视图：体检 ================= */
let fixMap=new Map();
function vDiag(issues){fixMap=new Map();
  const sevName={error:'严重',warn:'警告',info:'提示'};
  const fixable=issues.filter(x=>x.fix&&x.sev!=='info');
  return `<div class="card"><h2>存档体检 <span class="r">${fixable.length?`<button class="pri sm" data-fixall>一键修复全部严重/警告（${fixable.length}）</button>`:''}</span></h2>
  <label class="hint" style="display:flex;gap:8px;align-items:center;margin:0 0 10px;padding:9px 12px;border-radius:10px;border:1px solid ${limOn?'#2a5a50':'#7a3340'};background:${limOn?'rgba(45,212,191,.07)':'rgba(255,107,107,.08)'}"><input type="checkbox" id="limToggle"${limOn?' checked':''}> <b style="color:var(--tx)">按存档实测范围限制数值（推荐）</b>——所有单人编辑、批量编辑、批量添加、世界球员修改都会自动把数值拉回下表范围内。</label>
  ${limitTable()}
  <p class="hint" style="margin:0">规则来自对存档结构的逐字段分析。每项修复都会进入撤销栈；“提示”类只说明情况，不会被一键修复改动。</p></div>
  ${issues.length?issues.map((x,n)=>{const fx=(x.fix||[]).map((f,k)=>{fixMap.set(n+':'+k,f.fn);return `<button class="sm${x.sev==='info'?'':' pri'}" data-fix="${n}:${k}">${esc(f.label)}</button>`}).join('');
   return `<div class="dg ${x.sev}"><h3><span class="sev">${sevName[x.sev]}</span>${esc(x.title)}</h3>${x.detail?`<p>${esc(x.detail)}</p>`:''}${x.items&&x.items.length?`<div class="items">${x.items.slice(0,40).map(t=>`<span>${esc(t)}</span>`).join('')}${x.items.length>40?`<span>…另 ${x.items.length-40} 项</span>`:''}</div>`:''}${fx?`<div class="fix">${fx}</div>`:''}</div>`}).join(''):'<div class="dg okk"><h3>没有发现问题 ✓</h3></div>'}`;
}

/* ================= 视图：球员列表 ================= */
function playerRows(){
  const R=ratings(),season=N(S.summary.season);
  return IDX.cards.map(c=>{const p=P(c.i),ca=p._iml_ca||{},ct=p._iml_contract||{},w=wrecOf(c.card),sq=IDX.inSquad.get(c.card),rl=R.by.get('c'+c.card)||[],cur=rl.filter(x=>x.s===season);
    return {c,i:c.i,p,name:nameOf(c.i),pos:posOf(p),ovr:N(p._overall),ca:N(ca.ca),pa:N(ca.pa),age:ageOf(p),lv:N((p.level_info||{}).level),lvmax:N((p.level_info||{}).level_limit),wage:N(ct.wage),until:N(ct.until),
      num:sq?sq.num:null,slot:sq?sq.slot:null,form:formGrade(formX(c.card)),h:healthOf(c.card),sat:N(((relOf(c.card)||{}).o||{}).satisfaction),avg:cur.length?cur.reduce((a,b)=>a+b.r,0)/cur.length:NaN,apps:rl.length,value:w?N(w.r.value):NaN}});
}
function vPlayers(){
  let L=playerRows();const q=pq.trim().toLowerCase();if(q)L=L.filter(x=>(x.name+' '+x.pos+' '+(POSZ[x.pos]||'')+' '+x.c.card).toLowerCase().includes(q));
  const key={ovr:x=>x.ovr,ca:x=>x.ca,pa:x=>x.pa,gap:x=>x.pa-x.ca,age:x=>x.age,avg:x=>x.avg,wage:x=>x.wage,num:x=>x.num??999,name:x=>x.name,pos:x=>POS.indexOf(x.pos),slot:x=>x.slot==null||x.slot>=255?999:x.slot}[psort]||(x=>x.ovr);
  L.sort((a,b)=>{const A=key(a),B=key(b);const an=typeof A==='number'&&!Number.isFinite(A),bn=typeof B==='number'&&!Number.isFinite(B);if(an!==bn)return an?1:-1;let r=A<B?-1:A>B?1:0;return pdesc?-r:r});
  const sorts=[['ovr','OVR'],['ca','CA'],['pa','PA'],['gap','成长空间 PA−CA'],['avg','本季均分'],['age','年龄'],['wage','周薪'],['num','号码'],['slot','阵容槽位'],['pos','位置'],['name','姓名']];
  return `<div class="card"><div class="row"><input class="grow" id="pq" placeholder="搜索姓名 / 位置 / 卡号…" value="${esc(pq)}">
   <select id="psort">${sorts.map(([k,l])=>`<option value="${k}"${k===psort?' selected':''}>排序：${l}</option>`).join('')}</select>
   <button id="pdir">${pdesc?'↓ 降序':'↑ 升序'}</button></div>
   <div class="row" style="margin-top:10px"><span class="hint">全队批量：</span>
   <button class="sm" data-bulk="formA">状态全部 A</button><button class="sm" data-bulk="heal">治愈伤病 + 疲劳清零</button><button class="sm" data-bulk="morale">满意度/信任 100</button><button class="sm" data-bulk="pafix">PA 不低于 CA</button><button class="sm" data-bulk="contract">合同全部续到 5 年</button></div></div>
  <div class="plist">${L.map(x=>{const fl=[],p=x.p,ty=cardTypeOf(x.c.card),as=(p.additional_skill_id||[]).slice(0,5).map(N).filter(Boolean).length;
    if(ty)fl.push(typeTag(ty));if(x.pa<x.ca)fl.push('<span class="tag warn">PA&lt;CA</span>');if(x.h&&x.h.injury)fl.push('<span class="tag bad">伤</span>');if(x.h&&N(x.h.fatigue)>=15)fl.push(`<span class="tag">疲劳 ${N(x.h.fatigue)}</span>`);
    if(x.until<=0)fl.push('<span class="tag warn">合同到期</span>');if(x.slot!=null&&x.slot<11)fl.push('<span class="tag ok">首发</span>');else if(x.slot!=null&&x.slot<23)fl.push('<span class="tag">替补</span>');else fl.push('<span class="tag vi">预备</span>');
    if(Number.isFinite(x.sat))fl.push(`<span class="tag${x.sat<45?' warn':''}">满意 ${x.sat}</span>`);
    return `<div class="pc2" data-open="${esc(x.c.card)}">${thumbHTML(x.c.card,x.name)}
    <div class="mid"><div class="nm">${esc(x.name)}</div><div class="l1">${posChip(x.pos)}<span>${x.age} 岁</span><span>·</span><span>${natLabelZ(p._nation_id)}</span><span>·</span><span>OVR <b style="color:var(--tx)">${Number.isFinite(x.ovr)?x.ovr:'?'}</b></span></div>
    <div class="l2">${fl.join('')}</div><div class="st"><span>出场 <b>${N(p.games)||0}</b></span><span>进球 <b>${N(p.goal)||0}</b></span><span>助攻 <b>${N(p.assist)||0}</b></span><span>Lv <b>${x.lv}/${x.lvmax}</b></span></div></div>
    <div class="side">${x.num!=null?`<small>NO.</small><b>${x.num}</b>`:'<small>NO.</small><b class="muted">–</b>'}${x.form?`<span class="grade" style="color:${FORMC[x.form]}">${x.form}</span>`:''}</div>
    <div class="r"><span class="ps">${esc(psLabel(typeof PS1!=='undefined'?PS1:null,(p.play_style||[])[0]))}</span><span class="ps">${esc(psLabel(typeof PS2!=='undefined'?PS2:null,(p.play_style||[])[1]))}</span>
     <span class="kv">CA <b>${x.ca}</b></span><span class="kv pa">PA <b>${x.pa}</b></span><span class="kv">技能 <b>${(p._skills||[]).length}</b> · 附加 <b>${as}/5</b></span><span class="gap"></span><span class="kv">本季均分 <b>${Number.isFinite(x.avg)?x.avg.toFixed(2):'—'}</b></span><span class="kv">工资 <b>€${nf(x.wage)}千</b>/周</span></div></div>`}).join('')}</div>`;
}

/* ================= 球员详情（透视） ================= */
let compMode='all';
function openPlayer(card,refresh){
  const c=IDX.byCard.get(String(card));if(!c){curCard=null;return}curCard=c.card;
  let sh=$('#psheet');if(!sh){sh=document.createElement('div');sh.id='psheet';sh.className='sheet';document.body.append(sh);sh.addEventListener('click',e=>{if(e.target===sh)closePlayer()})}
  const scroll=sh.firstElementChild?sh.firstElementChild.scrollTop:0;
  const keepV={};sh.querySelectorAll('[id^=cb],#setAllV,#syncBase').forEach(x=>keepV[x.id]=x.type==='checkbox'?x.checked:x.value);
  sh.innerHTML=`<div>${playerDetail(c)}</div>`;for(const id in keepV){const x=sh.querySelector('#'+id);if(x){if(x.type==='checkbox')x.checked=keepV[id];else x.value=keepV[id]}}if(refresh)sh.firstElementChild.scrollTop=scroll;
}
function closePlayer(){curCard=null;const s=$('#psheet');if(s)s.remove()}
function playerDetail(c){
  const i=c.i,p=P(i),ca=p._iml_ca||{},ct=p._iml_contract||{},li=p.level_info||{},w=wrecOf(c.card),h=healthOf(c.card),rel=relOf(c.card),fx=formX(c.card),sq=IDX.inSquad.get(c.card);
  const R=ratings(),rl=R.by.get('c'+c.card)||[],agg=seasonAgg(rl);
  const mp=posOf(p);
  const comps=ATTR_GROUPS.map(([g,list])=>[g,list.map(([ix,nm])=>[ix,nm,composition(p,ix)])]);
  const maxv=Math.max(100,...comps.flatMap(g=>g[1].map(x=>Math.max(x[2].cur,x[2].base))));
  const pc=v=>(Math.max(0,v)/maxv*100).toFixed(2)+'%';
  const compRow=([ix,nm,x])=>{const lo=Math.min(x.base,x.cur),hi=Math.max(x.base,x.cur);
    let bars=`<i class="b" style="left:0;width:${pc(lo)}"></i>`;if(x.diff)bars+=`<i class="${x.diff>0?'p':'n'}" style="left:${pc(lo)};width:${pc(hi-lo)}"></i>`;
    if(x.mods>0&&x.diff>0)bars+=`<i class="m" style="left:${pc(x.cur-Math.min(x.mods,x.diff))};width:${pc(Math.min(x.mods,x.diff))}"></i>`;
    const sg=v=>v?`<span class="${v<0?'over':''}">${v>0?'+':''}${v}</span>`:'<span class="muted">·</span>';
    return `<tr><td>${esc(nm)} <span class="muted mono">#${ix}</span></td><td class="n"><input class="cur cbin" type="number" data-base="${ix}" value="${x.base}" title="基础值"></td><td class="n"><input class="cur cbin${x.diff<0?' over':''}" type="number" data-diff="${ix}" value="${x.diff}" title="当前−基础（改这里会移动当前值）"></td><td class="n">${sg(x.mods)}</td><td class="n muted">${sg(x.youth)}</td><td class="n muted">${sg(x.grow)}</td><td><div class="bar">${bars}</div></td><td class="n"><input class="cur${x.cur>255?' over':''}" type="number" min="0" data-attr="${ix}" value="${x.cur}"></td></tr>`};
  const growEv=Object.keys(p._iml_perm||{}).filter(k=>/^grow-/.test(k)).length;
  const fitRow=POS.map(ps=>{const v=N(p.parameters[PFI[ps]]);return `<button class="sm" data-fitset="${ps}" title="点击切换 0→1→2" style="min-width:54px;${v===2?'background:rgba(62,207,142,.18);border-color:#3ecf8e;':v===1?'background:rgba(255,180,84,.14);border-color:#b07a35;':''}">${ps} ${v}</button>`}).join('');
  const seasons=Object.keys(agg).sort((a,b)=>a-b);
  return `<div class="sbar"><button class="sm" data-close>✕</button><h3>${esc(nameOf(i))} <span class="muted" style="font-weight:400;font-size:13px">#${esc(c.card)}</span></h3>${posChip(mp)}</div><div class="sbody">
  <div class="card" style="display:flex;gap:16px;align-items:center">${thumbHTML(c.card,nameOf(i),'lg')}<div style="min-width:0;display:flex;flex-direction:column;gap:6px"><div style="font-size:20px;font-weight:800">${esc(nameOf(i))}</div>
   <div class="row" style="gap:6px;color:var(--mut);font-size:13px">${posChip(mp)}<span>${ageOf(p)} 岁</span><span>·</span><span>${natLabelZ(p._nation_id)}</span>${typeTag(cardTypeOf(c.card))}</div>
   <div class="row" style="gap:6px"><span class="chip">OVR <b>${N(p._overall)}</b></span><span class="chip">CA ${N(ca.ca)} / PA ${N(ca.pa)}</span><span class="chip">${esc(psLabel(typeof PS1!=='undefined'?PS1:null,(p.play_style||[])[0]))}</span><span class="chip">${esc(psLabel(typeof PS2!=='undefined'?PS2:null,(p.play_style||[])[1]))}</span></div>
   <div class="hint">出场 ${N(p.games)||0} · 进球 ${N(p.goal)||0} · 助攻 ${N(p.assist)||0} · 卡号 ${esc(c.card)}</div></div></div>
  <div class="card"><h2>核心数值</h2><div class="f2">
   <div><label>存档 OVR (_overall)</label><input type="number" min="0" data-pf="_overall" value="${N(p._overall)}"></div>
   <div><label>CA 当前能力</label><input type="number" min="0" data-pf="_iml_ca.ca" value="${N(ca.ca)}"></div>
   <div><label>PA 潜力</label><input type="number" min="0" data-pf="_iml_ca.pa" value="${N(ca.pa)}"></div>
   <div><label>等级 / 上限</label><div class="row" style="flex-wrap:nowrap"><input type="number" min="1" data-pf="level_info.level" value="${N(li.level)}"><input type="number" min="1" data-pf="level_info.level_limit" value="${N(li.level_limit)}"></div></div>
   <div><label>剩余成长点</label><input type="number" min="0" data-pf="level_info.customize_point" value="${N(li.customize_point)}"></div>
   <div><label>周薪（千欧）</label><input type="number" min="0" data-pf="_iml_contract.wage" value="${N(ct.wage)}"></div>
   <div><label>合同剩余（年）</label><input type="number" min="0" max="10" data-pf="_iml_contract.until" value="${N(ct.until)}"></div>
   <div><label>年龄（#46 编码 ${N(p.parameters[46])} + 已过 ${N(p._iml_years)} 年）</label><input type="number" disabled value="${ageOf(p)}"></div>
   <div><label>身高 cm / 体重 kg</label><div class="row" style="flex-wrap:nowrap"><input type="number" data-pp="47" value="${N(p.parameters[47])}"><input type="number" data-pp="48" value="${N(p.parameters[48])}"></div></div>
   <div><label>阵容号码</label><input type="number" min="1" max="99" data-num value="${sq?sq.num:''}"${sq?'':' disabled placeholder="不在阵容"'}></div>
  </div>
  <p class="hint" style="margin:10px 0 0">CA/PA 系数：kv ${esc(K(ca.kv))} · kw ${esc(K(ca.kw))} · lv ${esc(K(ca.lv))}（成长模型参数，只读）。${w?`世界数据：CA ${N(w.r.ca)} / PA ${N(w.r.pa)} · 身价 €${N(w.r.value)}M · 世界周薪 ${N(w.r.wage)} · 合同 ${N(w.r.until)} 年 · 出生 ${esc(w.r.born||'')} <button class="sm" data-wsync>把卡上 CA/PA 同步到世界</button>`:'世界数据里没有这名球员。'}</p></div>

  <div class="card"><h2>状态 · 体能 · 心态</h2><div class="row" style="gap:18px;align-items:flex-start">
   <div><div class="hint">比赛状态（iml_form x = ${Number.isFinite(fx)?fx:'无'}）</div><div class="seg" style="margin-top:6px">${Object.keys(FORMV).map(g=>`<button data-form="${g}" class="${formGrade(fx)===g?'on':''}" style="color:${FORMC[g]}">${g}</button>`).join('')}</div></div>
   <div><div class="hint">体能 / 伤病</div><div class="row" style="margin-top:6px">${h?`<span class="tag${N(h.fatigue)>=30?' warn':''}">疲劳 ${N(h.fatigue)}</span>${h.injury?`<span class="tag bad">伤病：${esc(typeof h.injury==='object'?JSON.stringify(h.injury):h.injury)}</span>`:'<span class="tag ok">健康</span>'}<button class="sm" data-heal>恢复</button>`:'<span class="hint">没有健康记录</span>'}</div></div>
   <div><div class="hint">满意度 / 信任（0–100）</div><div class="row" style="margin-top:6px;flex-wrap:nowrap">${rel?`<input type="number" min="0" max="100" style="width:80px" data-rel="satisfaction" value="${N(rel.o.satisfaction)}"><input type="number" min="0" max="100" style="width:80px" data-rel="trust" value="${N(rel.o.trust)}">`:'<span class="hint">没有关系记录</span>'}</div>${rel&&rel.o.reason?`<div class="hint" style="margin-top:4px;max-width:360px">${esc(rel.o.reason)}</div>`:''}</div>
  </div></div>

  <div class="card"><h2>能力值透视 <span class="r"><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="syncBase" checked> 修改当前值时同步移动基础值</label></span></h2>
   <div class="legend"><span><i style="background:#3b4f7d"></i>基础值 _careerplan_base_parameters</span><span><i style="background:var(--ac)"></i>当前高出基础（等级加点等）</span><span><i style="background:var(--vi)"></i>其中训练临时加成 _iml_mods</span><span><i style="background:var(--bad)"></i>当前低于基础</span></div>
   <p class="hint" style="margin:-4px 0 8px">“青训 / 成长”两列是 <code>_iml_perm</code> 变动日志的合计（本球员共 ${growEv} 次成长事件），已体现在数值里，仅供追溯。</p>
   <div class="cbatch">
    <div class="row"><b style="font-size:13px">批量修改</b><span class="hint">范围</span><select id="cbScope"><option value="all">全部 26 项</option>${ATTR_GROUPS.map(([g])=>`<option value="${g}">${g}类</option>`).join('')}</select></div>
    <div class="row"><span class="cbl">基础值</span><select id="cbBMode"><option value="set">设为</option><option value="add">增减</option></select><input type="number" id="cbBVal" value="100" style="width:90px"><select id="cbBKeep"><option value="cur">当前值不变（差值随之变化）</option><option value="diff">差值不变（当前值一起移动）</option></select><button class="pri sm" data-cb="base">应用</button></div>
    <div class="row"><span class="cbl">当前−基础</span><select id="cbDMode"><option value="set">设为</option><option value="add">增减</option></select><input type="number" id="cbDVal" value="0" style="width:90px"><span class="hint">当前值 = 基础值 + 差值</span><button class="pri sm" data-cb="diff">应用</button></div>
    <div class="row"><span class="cbl">快捷</span><button class="sm" data-cb="zero">差值清零（当前值 = 基础值）</button><button class="sm" data-cb="b2c">基础值 = 当前值（当前不变，差值清零）</button></div>
    <p class="hint" style="margin:0">表格里“基础”和“当前−基础”两列也可以逐项直接改。${limOn?'已按数值限制自动拉回范围（等级 ≥2 的球员能力 ≤120）。':''}</p>
   </div>
   <div style="overflow:auto"><table class="comp"><thead><tr><th>能力</th><th class="n">基础</th><th class="n">当前−基础</th><th class="n">训练加成</th><th class="n">青训日志</th><th class="n">成长日志</th><th>构成</th><th class="n">当前值</th></tr></thead>
   <tbody>${comps.map(([g,list])=>`<tr><td colspan="8" style="color:var(--ac);font-weight:700;padding-top:12px">${g}</td></tr>`+list.map(compRow).join('')).join('')}</tbody></table></div>
   <p class="hint" style="margin:10px 0 0;color:var(--warn)">实测：游戏“能力”列主要看上面的 OVR；能力值超过约 120 后显示反而下降。</p>
   <div class="row" style="margin-top:12px"><span class="hint">快捷：</span><input type="number" id="setAllV" value="99" style="width:80px"><button class="sm" data-setall="grp">全部能力设为此值</button><button class="sm" data-setall="add">全部能力 + 此值</button>
   ${(p._iml_mods||[]).length?`<button class="sm vi" data-bake title="临时加成带 until（到期赛季）字段，到期后会被扣回；转为永久后当前数值保持不变">保留训练加成，不再到期（${(p._iml_mods||[]).length} 条）</button>`:''}</div>
   ${(p._iml_mods||[]).length?`<p class="hint">当前临时加成：${(p._iml_mods||[]).map(m=>`${esc(m.source||m.id)}（至第 ${N(m.until)} 季）`).join('、')}</p>`:''}
  </div>

  <div class="card"><h2>位置熟练度 <span class="r hint">parameters[1–13]：0 不会 · 1 一般 · 2 熟练</span></h2><div class="row">${fitRow}</div>
   <div class="row" style="margin-top:10px"><label class="hint">主位置</label><select data-mainpos>${POS.map((ps,k)=>`<option value="${k}"${ps===mp?' selected':''}>${ps} ${POSZ[ps]}</option>`).join('')}</select></div></div>

  <div class="card"><h2>比赛评分 <span class="r hint">当前生涯 ${esc(IDX.scope)} · 共 ${rl.length} 场</span></h2>
   ${seasons.length?`<table><thead><tr><th>赛季</th><th class="n">场次</th><th class="n">均分</th><th class="n">进球</th><th class="n">助攻</th><th class="n">最佳</th><th class="n">分钟</th><th class="n">胜/平/负</th></tr></thead><tbody>${seasons.map(s=>{const a=agg[s];return `<tr><td>第 ${s} 季</td><td class="n">${a.n}</td><td class="n"><b>${(a.sum/a.n).toFixed(2)}</b></td><td class="n">${a.g}</td><td class="n">${a.a}</td><td class="n">${a.b}</td><td class="n">${nf(a.min)}</td><td class="n">${a.w}/${a.d}/${a.l}</td></tr>`}).join('')}</tbody></table>
   <div style="margin-top:10px"><div class="hint">最近 ${Math.min(30,rl.length)} 场走势（虚线为 6 分、7 分）</div>${spark(rl.slice(-30).map(x=>x.r),Math.min(640,Math.max(220,rl.slice(-30).length*20)),56)}</div>`:'<p class="hint" style="margin:0">没有这名球员在当前生涯的评分记录。</p>'}</div>

  <div class="card"><h2>其他信息</h2><div class="chips">
   <span class="chip">固有技能 ${(p._skills||[]).length} 项</span><span class="chip">附加技能 ${(p.additional_skill_id||[]).map(N).filter(Boolean).length}/5</span><span class="chip">风格 ${N((p.play_style||[])[0])} / ${N((p.play_style||[])[1])}</span>
   <span class="chip">稀有度 ${N(p.default_rarity)}</span><span class="chip">出场 ${N(p.games)} · 进球 ${N(p.goal)} · 助攻 ${N(p.assist)}</span><span class="chip">国籍 ID ${N(p._nation_id)}</span><span class="chip">来源联赛 ${esc(LEAGUES[N(p._league_id)]||N(p._league_id))}</span>
   ${p._iml_role?`<span class="chip">角色承诺：${esc(p._iml_role.role)}</span>`:''}${p._iml_youth?`<span class="chip">青训：第 ${N(p._iml_youth.season)} 季</span>`:''}</div>
   <details style="margin-top:10px"><summary class="hint" style="cursor:pointer">隐藏参数 parameters[41–49]（只读）</summary><div class="chips" style="margin-top:8px">${[41,42,43,44,45,46,47,48,49].map(k=>`<span class="chip mono">#${k} = ${N(p.parameters[k])}</span>`).join('')}</div></details>
  </div></div>`;
}
function setPath(o,path,v){const ks=path.split('.');let a=o;for(let k=0;k<ks.length-1;k++){if(a[ks[k]]==null||typeof a[ks[k]]!=='object')a[ks[k]]={};a=a[ks[k]]}a[ks[ks.length-1]]=v}
function editPlayerField(card,el){
  const c=IDX.byCard.get(card);if(!c)return;const i=c.i,key='p'+i,nm=nameOf(i);
  if(el.dataset.base){const ix=+el.dataset.base;change(`${nm} ${ATTR_NAME[ix]} 基础值 → ${el.value}`,[key],()=>{const p=P(i),B=p._careerplan_base_parameters;if(Array.isArray(B))B[ix]=LA(p,el.value)});return openPlayer(card,true)}
  if(el.dataset.diff){const ix=+el.dataset.diff;change(`${nm} ${ATTR_NAME[ix]} 当前−基础 → ${el.value}`,[key],()=>{const p=P(i),B=p._careerplan_base_parameters,b=Array.isArray(B)?N(B[ix]):N(p.parameters[ix]);p.parameters[ix]=LA(p,b+Math.round(Number(el.value)||0))});return openPlayer(card,true)}
  if(el.dataset.attr){const ix=+el.dataset.attr,v=LA(P(i),el.value),sync=$('#syncBase')?.checked;change(`${nm} ${ATTR_NAME[ix]} → ${v}`,[key],()=>{const p=P(i),d=v-N(p.parameters[ix]);p.parameters[ix]=v;const B=p._careerplan_base_parameters;if(sync&&Array.isArray(B))B[ix]=Math.max(0,N(B[ix])+d)});return openPlayer(card,true)}
  if(el.dataset.pf){const path=el.dataset.pf;let v=clampInt(el.value,0,1e9);{const p0=P(i),map={'_overall':'overall','_iml_ca.ca':'ca','_iml_ca.pa':'pa','level_info.level':'level','level_info.level_limit':'level','_iml_contract.wage':'wage','_iml_contract.until':'until'};if(map[path])v=LV(map[path],v);if(path==='level_info.customize_point')v=LCP(p0,v);if(limOn&&path==='_iml_ca.pa')v=Math.max(v,N((p0._iml_ca||{}).ca)||0)}if(path.startsWith('level_info.level'))v=Math.max(1,v);
    change(`${nm} ${path} → ${v}`,[key],()=>{const p=P(i);setPath(p,path,v);if(path==='_iml_ca.ca'&&N(p._iml_ca.pa)<v)p._iml_ca.pa=v;if(path==='level_info.level_limit'&&N(p.level_info.level)>v)p.level_info.level=v});render();return}
  if(el.dataset.pp){const ix=+el.dataset.pp,v=ix===47?LV('height',el.value):LV('weight',el.value);change(`${nm} #${ix} → ${v}`,[key],()=>{const p=P(i);p.parameters[ix]=v;const B=p._careerplan_base_parameters;if(Array.isArray(B))B[ix]=v});return openPlayer(card,true)}
  if(el.dataset.rel){const f=el.dataset.rel,v=LV('sat',el.value),x=relOf(card);if(!x)return;change(`${nm} ${f==='trust'?'信任':'满意度'} → ${v}`,['m:iml_finance_v1'],()=>{M('iml_finance_v1').relationships.players[x.pid][f]=v});buildIdx();return render()}
  if(el.dataset.num!==undefined){const v=clampInt(el.value,1,99);const L=SQ().squad_data.player_list;const me=L.find(e=>K(e.gameplayer_id.id)===card);if(!me)return;const other=L.find(e=>e!==me&&N(e.uniform_number)===v);
    change(`${nm} 号码 → ${v}${other?'（与原持有者互换）':''}`,['sq'],()=>{if(other)other.uniform_number=N(me.uniform_number);me.uniform_number=v});buildIdx();return render()}
  if(el.dataset.mainpos!==undefined){const k=+el.value,ps=POS[k];change(`${nm} 主位置 → ${ps}`,[key],()=>{const p=P(i);p.parameters[0]=k;p.parameters[PFI[ps]]=2;const B=p._careerplan_base_parameters;if(Array.isArray(B)){B[0]=k;B[PFI[ps]]=2}});return render()}
}

/* ================= 视图：评分统计 ================= */
let rmode='mine';
function vRatings(){
  const R=ratings(),season=N(S.summary.season);
  if(rmode==='mine'){
    const rows=[];R.by.forEach((list,key)=>{const c=IDX.byCard.get(key.slice(1));const a=seasonAgg(list);rows.push({key,c,name:c?nameOf(c.i):(personName(key)||key),list,a})});
    rows.sort((x,y)=>{const ax=x.a[season],ay=y.a[season];return (ay?ay.sum/ay.n:0)-(ax?ax.sum/ax.n:0)});
    const seasons=[...new Set(rows.flatMap(r=>Object.keys(r.a).map(Number)))].sort((a,b)=>a-b);
    return `<div class="card"><h2>评分统计 <span class="r"><span class="seg"><button class="on" data-rmode="mine">本队</button><button data-rmode="league">联赛榜</button></span></span></h2><p class="hint" style="margin:0">数据来自 <code>iml_player_ratings</code> 中当前生涯 <code>${esc(IDX.scope)}</code> 的逐场记录（含杯赛，fixture ≥ 1000 为洲际/杯赛）。点击球员打开透视。</p></div>
    <div class="card"><div class="tbl"><table><thead><tr><th>球员</th>${seasons.map(s=>`<th class="n">S${s} 场</th><th class="n">S${s} 均分</th><th class="n">S${s} 球/助</th>`).join('')}<th>近 15 场</th></tr></thead><tbody>
    ${rows.map(r=>`<tr${r.c?` class="click" data-open="${esc(r.c.card)}"`:''}><td>${esc(r.name)}${r.c?'':' <span class="tag">已离队</span>'}</td>${seasons.map(s=>{const a=r.a[s];return a?`<td class="n">${a.n}</td><td class="n"><b style="color:${a.sum/a.n>=7.5?'#ffd166':a.sum/a.n<6.3?'#ff9a9a':'inherit'}">${(a.sum/a.n).toFixed(2)}</b></td><td class="n">${a.g}/${a.a}</td>`:'<td class="n muted">·</td><td class="n muted">·</td><td class="n muted">·</td>'}).join('')}<td>${spark(r.list.slice(-15).map(x=>x.r),150,30)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  const L=[...R.league.values()].map(x=>{const s=x.seasons[season];return s&&s.n>=Math.min(3,N(S.summary.round)||1)?{...x,n:s.n,avg:s.sum/s.n,g:s.g,a:s.a}:null}).filter(Boolean).sort((a,b)=>b.avg-a.avg).slice(0,60);
  return `<div class="card"><h2>评分统计 <span class="r"><span class="seg"><button data-rmode="mine">本队</button><button class="on" data-rmode="league">联赛榜</button></span></span></h2><p class="hint" style="margin:0">第 ${season} 季全联赛评分前 60（至少 ${Math.min(3,N(S.summary.round)||1)} 场）。名字取自世界数据。</p></div>
  <div class="card"><div class="tbl"><table><thead><tr><th>#</th><th>球员</th><th>球队</th><th class="n">场次</th><th class="n">均分</th><th class="n">进球</th><th class="n">助攻</th></tr></thead><tbody>${L.map((x,k)=>{const c=x.key[0]==='c'?IDX.byCard.get(x.key.slice(1)):null;return `<tr${c?` class="click" data-open="${esc(c.card)}"`:''}><td class="muted">${k+1}</td><td>${esc(c?nameOf(c.i):personName(x.key)||x.key)}</td><td>${esc(clubName(x.t))}</td><td class="n">${x.n}</td><td class="n"><b>${x.avg.toFixed(2)}</b></td><td class="n">${x.g}</td><td class="n">${x.a}</td></tr>`}).join('')}</tbody></table></div></div>`;
}
function personName(key){if(!key)return null;const id=key.slice(1);if(key[0]==='n'){const w=IDX.W.byId.get(id);if(w){const r=(M(w.k).players||{})[w.pid];if(r)return r.name}}if(key[0]==='c'){const w=IDX.W.byCard.get(id);if(w){const r=(M(w.k).players||{})[w.pid];if(r)return r.name}if(IDX.extraNames.has(id))return IDX.extraNames.get(id)}return null}

/* ================= 视图：世界球员库 ================= */
let worldCache=null;
function worldList(){if(worldCache)return worldCache;const out=[];for(const f of IDX.W.files){const w=M(f.k);for(const [pid,r] of Object.entries(w.players||{})){if(!r)continue;out.push({k:f.k,pid,r,comp:f.comp,age:worldAge(r),grp:r.grp||PGRP(r.pos||''),mine:r.card!=null&&IDX.byCard.has(K(r.card))})}}return worldCache=out}
function vWorld(){
  const all=worldList();const q=wq.q.trim().toLowerCase();
  let L=all.filter(x=>{const r=x.r;if(q&&!(String(r.name||'')+' '+(r.pos||'')+' '+clubName(r.club)+' '+x.pid).toLowerCase().includes(q))return false;if(wq.lg&&String(x.comp)!==wq.lg)return false;if(wq.grp&&x.grp!==wq.grp)return false;if(wq.minPa&&!(N(r.pa)>=+wq.minPa))return false;if(wq.maxAge&&!(x.age!=null&&x.age<=+wq.maxAge))return false;return true});
  const key={pa:x=>N(x.r.pa),ca:x=>N(x.r.ca),gap:x=>N(x.r.pa)-N(x.r.ca),age:x=>x.age??99,value:x=>N(x.r.value),wage:x=>N(x.r.wage),until:x=>N(x.r.until),name:x=>String(x.r.name||''),club:x=>clubName(x.r.club)}[wq.sort]||(x=>N(x.r.pa));
  L.sort((a,b)=>{const A=key(a),B=key(b);let r=A<B?-1:A>B?1:0;return wq.desc?-r:r});
  const per=100,pages=Math.max(1,Math.ceil(L.length/per));wq.page=Math.min(wq.page,pages-1);const view=L.slice(wq.page*per,wq.page*per+per);
  const th=(k,l,n)=>`<th class="s${n?' n':''}" data-wsort="${k}">${l}${wq.sort===k?(wq.desc?' ↓':' ↑'):''}</th>`;
  const gems=all.filter(x=>x.age!=null&&x.age<=21&&N(x.r.pa)>=180).length;
  return `<div class="card"><h2>世界球员库 <span class="r hint">${IDX.W.files.length} 个世界数据文件 · ${nf(all.length)} 名球员 · 21 岁及以下且 PA≥180 的妖人 ${gems} 名</span></h2>
  <div class="row"><input class="grow" id="wq" placeholder="搜索姓名 / 位置 / 俱乐部 / ID…" value="${esc(wq.q)}">
  <select id="wlg"><option value="">全部联赛</option>${IDX.W.files.map(f=>`<option value="${f.comp}"${String(f.comp)===wq.lg?' selected':''}>${esc(LEAGUES[f.comp]||f.comp)}</option>`).join('')}</select>
  <select id="wgrp"><option value="">全部位置</option>${[['G','门将'],['D','后卫'],['M','中场'],['F','前锋']].map(([k,l])=>`<option value="${k}"${wq.grp===k?' selected':''}>${l}</option>`).join('')}</select>
  <input id="wminpa" type="number" placeholder="PA ≥" style="width:90px" value="${esc(wq.minPa)}"><input id="wmaxage" type="number" placeholder="年龄 ≤" style="width:90px" value="${esc(wq.maxAge)}">
  <button class="sm" data-wpreset="gem">⭐ 找妖人</button><button class="sm" data-wpreset="reset">重置</button></div>
  <p class="hint" style="margin:10px 0 0">点击行可修改 CA / PA / 身价 / 周薪 / 合同。改其他俱乐部球员会影响 AI 球队实力、转会报价与身价计算。年龄按出生日期与当前游戏日期 ${esc(S.summary.date||'')} 计算。</p></div>
  <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><span class="hint">筛选结果 ${nf(L.length)} 人 · 第 ${wq.page+1}/${pages} 页</span><span class="row"><button class="sm" data-wpage="-1"${wq.page?'':' disabled'}>上一页</button><button class="sm" data-wpage="1"${wq.page<pages-1?'':' disabled'}>下一页</button></span></div>
  <div class="tbl"><table><thead><tr>${th('name','姓名')}<th>位置</th>${th('club','俱乐部')}<th>联赛</th>${th('age','年龄',1)}${th('ca','CA',1)}${th('pa','PA',1)}${th('gap','空间',1)}${th('value','身价 €M',1)}${th('wage','周薪',1)}${th('until','合同',1)}<th>状态</th></tr></thead><tbody>
  ${view.map(x=>{const r=x.r;return `<tr class="click" data-wedit="${esc(x.k)}|${esc(x.pid)}"><td>${esc(r.name||'—')}${x.mine?' <span class="tag ok">本队</span>':''}${x.age!=null&&x.age<=21&&N(r.pa)>=180?' <span class="tag vi">妖人</span>':''}</td><td>${r.pos?posChip(r.pos):`<span class="muted">${esc(r.grp||'')}</span>`}</td><td>${esc(clubName(r.club))}</td><td class="muted">${esc(LEAGUES[x.comp]||x.comp)}</td><td class="n">${x.age??'—'}</td><td class="n">${N(r.ca)}</td><td class="n"><b>${N(r.pa)}</b></td><td class="n">${N(r.pa)-N(r.ca)}</td><td class="n">${nf(r.value,1)}</td><td class="n">${nf(r.wage)}</td><td class="n">${nf(r.until)}</td><td class="muted">${esc(r.status||'')}</td></tr>`}).join('')}</tbody></table></div></div>`;
}
async function editWorld(k,pid){
  const r=(M(k).players||{})[pid];if(!r)return;
  const v=await formDlg(`修改世界球员：${r.name||pid}`,[['ca','CA',N(r.ca)],['pa','PA',N(r.pa)],['value','身价（百万欧元）',N(r.value)],['wage','周薪（千欧）',N(r.wage)],['until','合同剩余（年）',N(r.until)]],r.card!=null&&IDX.byCard.has(K(r.card))?'这是你队里的球员：同时勾选可把 CA/PA 写回球员卡。':'',r.card!=null&&IDX.byCard.has(K(r.card)));
  if(!v)return;
  const keys=['m:'+k];const c=r.card!=null?IDX.byCard.get(K(r.card)):null;if(v.__card&&c)keys.push('p'+c.i);
  change(`世界球员 ${r.name||pid} 数值修改`,keys,()=>{const rr=M(k).players[pid];for(const f of ['ca','pa','value','wage','until'])if(Number.isFinite(v[f]))rr[f]=f==='value'?(limOn?Math.max(0,Math.min(LIM.wvalue[1],Math.round(v[f]*10)/10)):Math.round(v[f]*10)/10):(f==='ca'||f==='pa')?LV('wca',v[f]):f==='wage'?LV('wwage',v[f]):f==='until'?LV('wuntil',v[f]):Math.round(v[f]);if(N(rr.pa)<N(rr.ca))rr.pa=N(rr.ca);if(v.__card&&c){const ci=P(c.i)._iml_ca;ci.ca=N(rr.ca);ci.pa=N(rr.pa)}});
  worldCache=null;render();
}

/* ================= 视图：阵容站位 ================= */
function vSquad(){
  const sd=SQ().squad_data,gp=sd.squad_gameplan||{},ms=gp.match_plan_settings||{},ord=ms.order||[],L=sd.player_list||[];
  const forms=gp.formation||[];const F=((forms[0]||{}).formation_offensive)||[];
  const bySlot=new Map();L.forEach((e,j)=>{const s=N(ord[j]);if(s>=0&&s<255)bySlot.set(s,{j,e,c:IDX.byCard.get(K(e.gameplayer_id.id))})});
  const cap=N(ms.captain),spt=(ms.set_piece_taker||[]).map(N);
  const dots=F.map((f,s)=>{const x=bySlot.get(s),role=POS[N(f.role)],px=N(f.position_x),py=N(f.position_y);const top=(1-px/50)*92+4,left=py;
    if(!x||!x.c)return `<div class="pt" style="top:${top}%;left:${left}%"><div class="dot" style="--pc:#556;opacity:.6">—</div><div class="rl">${role} 空</div></div>`;
    const p=P(x.c.i),fv=N(p.parameters[PFI[role]]);const fc=fv===2?'#3ecf8e':fv===1?'#ffb454':'#ff6b6b';
    return `<div class="pt" style="top:${top}%;left:${left}%" title="${esc(nameOf(x.c.i))} · 主位置 ${posOf(p)} · ${role} 熟练度 ${fv}"><div class="dot" style="--pc:${GCOL[PGRP(role)]}">${N(p._overall)}${cap===s?'<span class="cap">C</span>':''}<span class="fit" style="background:${fc};color:#06101f">${fv}</span></div><div class="nm">${esc(nameOf(x.c.i))}</div><div class="rl">${role}${posOf(p)!==role?' · 原'+posOf(p):''}</div></div>`}).join('');
  const startersOpt=s0=>F.map((f,s)=>{const x=bySlot.get(s);return `<option value="${s}"${s===s0?' selected':''}>${s} · ${POS[N(f.role)]} · ${x&&x.c?esc(nameOf(x.c.i)):'空'}</option>`}).join('');
  const bench=[...bySlot].filter(([s])=>s>=11&&s<23).sort((a,b)=>a[0]-b[0]);const reserve=L.map((e,j)=>({e,j,s:N(ord[j])})).filter(x=>!(x.s>=0&&x.s<23));
  const row=(x,lab)=>{const c=x.c||IDX.byCard.get(K(x.e.gameplayer_id.id));if(!c)return `<tr><td>${lab}</td><td colspan="5" class="over">无效引用 #${esc(K(x.e.gameplayer_id.id))}</td></tr>`;const p=P(c.i);return `<tr class="click" data-open="${esc(c.card)}"><td class="muted">${lab}</td><td class="num">${N(x.e.uniform_number)}</td><td>${esc(nameOf(c.i))}</td><td>${posChip(posOf(p))}</td><td class="n">${N(p._overall)}</td><td class="n">${N((p._iml_ca||{}).ca)}/${N((p._iml_ca||{}).pa)}</td></tr>`};
  return `<div class="pitchwrap"><div class="card"><h2>首发站位 <span class="r hint">formation_offensive</span></h2><div class="pitch"><i style="inset:3%"></i><i style="left:3%;right:3%;top:50%;height:0;border-width:2px 0 0"></i><i style="left:36%;right:36%;top:41%;height:18%;border-radius:50%"></i><i style="left:20%;right:20%;top:3%;height:15%;border-top:0"></i><i style="left:20%;right:20%;bottom:3%;height:15%;border-bottom:0"></i>${dots}</div>
   <p class="hint">圆圈数字为存档 OVR；右下角为该站位的位置熟练度（绿 2 / 黄 1 / 红 0）；C 为队长。站位坐标 position_x 是纵深（0 己方球门），position_y 是横向。</p></div>
  <div><div class="card"><h2>队长与定位球</h2><div class="f2"><div><label>队长（首发槽位）</label><select data-cap>${startersOpt(cap)}</select></div>
   ${spt.map((v,k)=>`<div><label>${SPT_LABEL[k]||'主罚人 '+(k+1)}</label><select data-spt="${k}">${startersOpt(v)}</select></div>`).join('')}</div>
   <p class="hint" style="margin:10px 0 0">队长与定位球主罚人在存档里记录为首发槽位号（match_plan_settings.captain / set_piece_taker）。6 个主罚位的具体含义（任意球/角球/点球等）游戏未在存档中标注，本工具按顺序显示。<button class="sm" data-spt-all>全部主罚设为队长</button></p></div>
  <div class="card"><h2>替补与预备</h2><table><thead><tr><th>槽位</th><th>号码</th><th>球员</th><th>位置</th><th class="n">OVR</th><th class="n">CA/PA</th></tr></thead><tbody>${bench.map(([s,x])=>row(x,'替补 '+(s-10))).join('')}${reserve.map(x=>row(x,'预备')).join('')}</tbody></table></div>
  ${forms.length>1?`<div class="card"><h2>其他设置</h2><div class="chips"><span class="chip">阵型方案 ${forms.length} 套</span><span class="chip">多阵型：${esc(gp.formation[0].use_multi_formation||'')}</span><span class="chip">球队风格 ${N(gp.formation[0].team_style)}</span><span class="chip">自动换人 ${N(ms.auto_member_change)}</span><span class="chip">自动越位陷阱 ${N(ms.auto_offside_trap)}</span></div></div>`:''}</div></div>`;
}

/* ================= 视图：存档结构 ================= */
let rawKey='';
function vStruct(){
  const items=[];const sz=s=>typeof s==='string'?s.length:JSON.stringify(s).length;
  for(const [k,v] of Object.entries(S.tables))items.push({k:'表 '+k,n:sz(v),rows:(v.rows||[]).length});
  for(const [k,v] of Object.entries(S.meta))items.push({k:'meta '+k,n:sz(v)});
  items.sort((a,b)=>b.n-a.n);const tot=items.reduce((a,b)=>a+b.n,0),mx=items[0]?items[0].n:1;
  const T=S.tables.iml_player_ratings,other=T?T.rows.filter(r=>r[0]!==IDX.scope).length:0;const scopes={};if(T)for(const r of T.rows)scopes[r[0]]=(scopes[r[0]]||0)+1;
  const keys=[['sq','阵容 squads'],...IDX.cards.map(c=>['p'+c.i,'球员卡 · '+nameOf(c.i)]),...Object.keys(S.meta).sort().map(k=>['m:'+k,'meta · '+k])];
  return `<div class="card"><h2>存档体积 <span class="r hint">解压后约 ${(tot/1048576).toFixed(1)} MB · 文件 ${(S.__gzLen/1048576).toFixed(2)} MB</span></h2>
   ${items.slice(0,18).map(x=>`<div class="sz"><span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.k)}${x.rows!=null?` <span class="muted">(${nf(x.rows)} 行)</span>`:''}</span><div class="bar"><i style="left:0;width:${(x.n/mx*100).toFixed(1)}%"></i></div><span class="n num">${(x.n/1048576).toFixed(2)} MB</span></div>`).join('')}</div>
  <div class="card"><h2>清理其他生涯的残留评分</h2><p class="hint" style="margin-top:0">评分表按生涯 scope 存放（联赛ID:球队ID）。当前生涯是 <code>${esc(IDX.scope)}</code>，其他 scope 是你以前用别的球队开档留下的（可从各 scope 的赛季数与 iml_rating_rounds 的记录时间看出先后顺序）。</p>
   ${scopeInfo()}
   <div class="chips">${Object.entries(scopes).sort((a,b)=>b[1]-a[1]).map(([s,n])=>`<span class="chip${s===IDX.scope?'" style="border-color:var(--ac)':''}">${esc(s)} · ${nf(n)} 行${s===IDX.scope?' · 当前':''}</span>`).join('')}</div>
   <div class="row" style="margin-top:12px"><button class="danger" data-prune${other?'':' disabled'}>删除其他生涯的评分 / 轮次 / 比赛遥测（${nf(other)} 行）</button><span class="hint">实验功能：会让存档明显变小；保存前可撤销。建议先备份原存档。</span></div></div>
  <div class="card"><h2>原始 JSON 编辑器</h2><p class="hint" style="margin-top:0">直接查看和修改任何一个数据块。大整数（如 19 位 serial、超大钱包）会按原样保留。点“应用”时会先校验 JSON 格式。</p>
   <div class="row"><select id="rawSel" class="grow"><option value="">选择数据块…</option>${keys.map(([k,l])=>`<option value="${esc(k)}"${k===rawKey?' selected':''}>${esc(l)}</option>`).join('')}</select><button class="sm" data-rawfmt>格式化</button><button class="pri sm" data-rawapply${rawKey?'':' disabled'}>应用修改</button></div>
   ${rawKey?`<textarea id="rawTxt" spellcheck="false" style="margin-top:10px;min-height:52vh">${esc(JSON.stringify(obj(rawKey),null,1))}</textarea><p class="hint" id="rawInfo"></p>`:''}</div>`;
}
function scopeInfo(){const RR=(S.tables.iml_rating_rounds||{}).rows||[];const g={};for(const r of RR){const x=g[r[0]]||(g[r[0]]={n:0,seasons:new Set(),a:'',b:''});x.n++;x.seasons.add(N(r[1]));const at=String(r[5]||'');if(!x.a||at<x.a)x.a=at;if(at>x.b)x.b=at}
  const L=Object.entries(g).sort((a,b)=>a[1].a<b[1].a?-1:1);if(!L.length)return '';
  return `<table style="margin-bottom:10px"><thead><tr><th>生涯 scope</th><th>球队</th><th class="n">轮次</th><th>赛季</th><th>记录时间</th></tr></thead><tbody>${L.map(([s,x])=>`<tr><td class="mono">${esc(s)}${s===IDX.scope?' <span class="tag ok">当前</span>':''}</td><td>${esc(clubName(s.split(':')[1]))} · ${esc(LEAGUES[s.split(':')[0]]||'')}</td><td class="n">${x.n}</td><td>${[...x.seasons].sort((a,b)=>a-b).join(', ')}</td><td class="muted">${esc(x.a.slice(0,16))} → ${esc(x.b.slice(0,16))}</td></tr>`).join('')}</tbody></table>`}
function prune(){
  const sc=IDX.scope;const names=['iml_player_ratings','iml_rating_rounds','iml_match_telemetry'].filter(n=>S.tables[n]);
  const before=names.map(n=>S.tables[n].rows.length);
  change('清理其他生涯评分',names.map(n=>'T:'+n),()=>names.forEach(n=>{S.tables[n].rows=S.tables[n].rows.filter(r=>r[0]===sc)}));
  ratingsIdx=null;const removed=names.reduce((a,n,k)=>a+before[k]-S.tables[n].rows.length,0);render();toast(`已删除 ${nf(removed)} 行；保存后生效，可 Ctrl+Z 撤销`);
}

/* ================= 对话框 / toast ================= */
function toast(m,err){const t=$('#toast');t.textContent=m;t.className='on'+(err?' err':'');clearTimeout(toast.t);toast.t=setTimeout(()=>t.className='',err?5200:3000)}
function dlgShell(inner,onKey){return new Promise(done=>{const d=document.createElement('div');d.className='dlg';d.innerHTML=`<div role="dialog" aria-modal="true">${inner}</div>`;document.body.append(d);
  const end=v=>{d.remove();done(v)};d.addEventListener('click',e=>{if(e.target===d)end(null);const b=e.target.closest('[data-dv]');if(b)end(onKey(b.dataset.dv,d))});
  d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();end(null)}else if(e.key==='Enter'&&!e.isComposing&&e.target.tagName!=='TEXTAREA'){e.preventDefault();end(onKey('ok',d))}});
  setTimeout(()=>{const f=d.querySelector('input')||d.querySelector('[data-dv=ok]');if(f){f.focus();if(f.select)f.select()}},0)})}
function confirmDlg(msg){return dlgShell(`<div class="msg">${esc(msg)}</div><div class="btns"><button data-dv="no">取消</button><button class="pri" data-dv="ok">确定</button></div>`,k=>k==='ok')}
function formDlg(title,fields,note,cardOpt){return dlgShell(`<h3 style="margin:0 0 12px">${esc(title)}</h3><div class="f2">${fields.map(([k,l,v])=>`<div><label>${esc(l)}</label><input type="number" step="any" data-k="${k}" value="${Number.isFinite(v)?v:''}"></div>`).join('')}</div>${note?`<p class="hint">${esc(note)}</p>`:''}${cardOpt?'<label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-card checked> 同时写回球员卡 _iml_ca</label>':''}<div class="btns"><button data-dv="no">取消</button><button class="pri" data-dv="ok">应用</button></div>`,(k,d)=>{if(k!=='ok')return null;const o={};d.querySelectorAll('[data-k]').forEach(i=>{o[i.dataset.k]=i.value===''?NaN:Number(i.value)});o.__card=!!(d.querySelector('[data-card]')||{}).checked;return o})}

/* ================= 原修改器移植：名称词典 / 技能标志位 / PESDB 与多站解析 ================= */
const NAT={144:'Argentina',145:'Bolivia',146:'Brasil',147:'Chile',148:'Kolombia',149:'Ekuador',150:'Paraguay',151:'Peru',152:'Uruguay',153:'Venezuela',197:'Belgia',198:'Bosnia & Herzegovina',199:'Bulgaria',200:'Kroasia',201:'Siprus',202:'Ceko',203:'Denmark',204:'Inggris',205:'Estonia',206:'Kepulauan Faroe',207:'Finlandia',208:'Prancis',209:'Georgia',210:'Jerman',211:'Gibraltar',212:'Yunani',213:'Hungaria',214:'Islandia',215:'Italia',216:'Latvia',217:'Liechtenstein',218:'Lituania',219:'Luksemburg',220:'Makedonia Utara',221:'Malta',222:'Moldova',223:'Montenegro',224:'Belanda',225:'Irlandia Utara',226:'Norwegia',227:'Polandia',228:'Portugal',229:'Irlandia',230:'Rumania',231:'Rusia',232:'Skotlandia',233:'Serbia',234:'Slovakia',235:'Slovenia',236:'Spanyol',237:'Swedia',238:'Swiss',239:'Turki',240:'Ukraina',241:'Wales'};
const CODE2ID={ARG:144,BOL:145,BRA:146,CHI:147,COL:148,ECU:149,PAR:150,PER:151,URU:152,VEN:153,BEL:197,BIH:198,BUL:199,CRO:200,CYP:201,CZE:202,DEN:203,ENG:204,EST:205,FRO:206,FIN:207,FRA:208,GEO:209,GER:210,GIB:211,GRE:212,HUN:213,ISL:214,ITA:215,LVA:216,LIE:217,LTU:218,LUX:219,MKD:220,MLT:221,MDA:222,MNE:223,NED:224,NIR:225,NOR:226,POL:227,POR:228,IRL:229,ROM:230,RUS:231,SCO:232,SBA:233,SVK:234,SVN:235,ESP:236,SWE:237,SUI:238,TUR:239,UKR:240,WAL:241};
const ID2CODE={};for(const c in CODE2ID)ID2CODE[CODE2ID[c]]=c;
const PS1={0:'Tanpa gaya bermain',1:'Goal Poacher',2:'Dummy Runner',3:'Fox in the Box',4:'Prolific Winger',5:'Classic No. 10',6:'Hole Player',7:'Box-to-Box',8:'Anchor Man',10:'Extra Frontman',11:'Offensive Full-back',12:'Defensive Full-back',13:'Deep-lying Forward',14:'Creative Playmaker',15:'Build Up',18:'Roaming Flank',19:'Cross Specialist',20:'Orchestrator',21:'Full-back Finisher',34:'Kiper Build-up'};
const PS2={0:'Tanpa gaya bermain',9:'The Destroyer',16:'Offensive Goalkeeper',17:'Defensive Goalkeeper',23:'Press Back',24:'Front Line Pressure',25:'Front Line Poacher',26:'Attack Outlet',27:'All-Action Defender',28:'Pass Disruptor',29:'Covering Role',30:'High-line Master',31:'Tough Marker',32:'Deep Defender',33:'Kiper Penyapu'};
const SKN={oneTouchPass:'One-touch Pass',throughPassing:'Through Passing',interception:'Interception',outsideCurler:'Outside Curler',captaincy:'Captaincy',pinpointCrossing:'Pinpoint Crossing',fightingSpirit:'Fighting Spirit',blocker:'Blocker',firstTimeShot:'First-time Shot',lowLoftedPass:'Low Lofted Pass',weightedPass:'Weighted Pass',slidingTackle:'Sliding Tackle',longRangeShooting:'Long-range Shooting',doubleTouch:'Double Touch',manMarking:'Man Marking',aerialSuperiority:'Aerial Superiority',stepOnSkillControl:'Step-on Skill Control',longRangeDrive:'Long-range Drive',superSub:'Super-sub',trackBack:'Track Back',phenomenalPassing:'Phenomenal Passing',headingSkill:'Heading',incisiveRun:'Incisive Run',longBallExpert:'Long Ball Expert',mazingRun:'Mazing Run',gkHighPunt:'GK High Punt',gkLongThrow:'GK Long Throw',gkLowPunt:'GK Low Punt',gkPenaltySaver:'GK Penalty Saver',gkSpiritRoar:'GK Spirit Roar',accelerationBurst:'Acceleration Burst',acrobaticClear:'Acrobatic Clear',acrobaticFinishing:'Acrobatic Finishing',aerialForte:'Aerial Forte',attackTrigger:'Attack Trigger',blitzCurler:'Blitz Curler',bulletHeader:'Bullet Header',cutBehindTurn:'Cut Behind & Turn',earlyCrosser:'Early Cross',edgedCrossing:'Edged Crossing',flipFlap:'Flip Flap',fortress:'Fortress',gamesmanship:'Gamesmanship',longRangeCurler:'Long-range Curler',longReachTackle:'Long Reach Tackle',longThrow:'Long Throw',lowScreamer:'Low Screamer',magneticFeet:'Magnetic Feet',marseilleTurn:'Marseille Turn',momentumDribbling:'Momentum Dribbling',penaltySpecialist:'Penalty Specialist',phenomenalFinishing:'Phenomenal Finishing',risingShots:'Rising Shot',scissorsFeint:'Scissors Feint',shadowHunt:'Shadow Hunt',trickster:'Trickster',visionaryPass:'Visionary Pass'};
const SKX={sombrero:'Sombrero',scotchMove:'Scotch Move',soleControl:'Sole Control',chipShotControl:'Chip Shot Control',knuckleShot:'Knuckle Shot',dippingShot:'Dipping Shot',hellTrick:'Heel Trick',crossOverTurn:'Cross Over Turn',rabona:'Rabona',noLookPass:'No Look Pass'};
const UNV=new Set(Object.keys(SKX).filter(k=>!['hellTrick','rabona','chipShotControl','crossOverTurn'].includes(k)));
Object.keys(SKX).forEach(k=>{if(!SKN[k])SKN[k]=SKX[k]});
const skName=k=>SKN[k==='heelTrick'?'hellTrick':k]||k;
const GAME_NAMES={bulletHeader:'Cannonball Header',phenomenalFinishing:'Unorthodox Shot',longRangeShooting:'Long Shot',acrobaticFinishing:'Acrobatic Goal',firstTimeShot:'One-touch Shot',outsideCurler:'Outside-foot Curler',aerialSuperiority:'Aerial Advantage',scissorsFeint:'Scissor Feint',crossOverTurn:'Heel Flick Turn',chipShotControl:'Controlled Lob Shot',risingShots:'Sharp Rise Shot',rabona:'Flair Footwork',gamesmanship:'Diver',weightedPass:'Precise Long Pass',lowLoftedPass:'Low Driven Pass',captaincy:'Captain',interception:'Interceptor'};
const SKILL_ID_NAMES=['','Double Touch','Elastico','Putaran Marseille','Sombrero','Geser Tumit','Cut Behind & Turn','Scotch Move','Tap Trick','Putaran Zidane','Sole Control','Momentum Dribbling','Acceleration Burst','Magnetic Feet','AMAZON','Sundulan','Bullet Header','Tendangan Melengkung Jarak Jauh','Blitz Curler','Kontrol Tendangan Chip','Tembakan Knuckle','Tembakan Menukik','Tembakan Menaik','Tembakan Jarak Jauh','Low Screamer','INDUS','Tembakan Kilat','Acrobatic Finishing','Trik Tumit','Tendangan Langsung','Penyelesaian Fenomenal','Willpower','Umpan Satu Sentuhan','Umpan Terobosan','Weighted Pass','Umpan Silang Presisi','Umpan Crossing Menukik','Outside Curl','Rabona','No Look Pass','Umpan Pengubah Permainan','Umpan Visioner','Umpan Fenomenal','MEKONG','Umpan Lambung Rendah','Tendangan Rendah Kiper','GK High Punt','Long Throw','Lemparan Jauh Kiper','Spesialis Penalti','GK Penalty Saver','THAMES','NILE','Kiper Mengatur Pertahanan','Raungan Kiper','Diving','Menandai Lawan','Pressing','Interception','Blocking','Aerial Superiority','Tekel Menyapu','Tekel Jangkauan Jauh','Tackle Kuat','Fortress','Penyapuan Akrobatik','Benteng Udara','Shadow Hunt','CONGO','Kapten','Attack Trigger','Super Sub','Semangat Bertarung','Attacking Surge','Steamroller'];
const FLAG_CONFIRMED={oneTouchPass:82,weightedPass:83,pinpointCrossing:84,outsideCurler:85,lowLoftedPass:87,captaincy:95,superSub:96,soleControl:102,doubleTouch:107,longRangeCurler:77,longRangeShooting:109,throughPassing:110,firstTimeShot:81,visionaryPass:118,flipFlap:71,marseilleTurn:72,sombrero:73,cutBehindTurn:74,hellTrick:80,heelTrick:80,acrobaticFinishing:79,headingSkill:76,bulletHeader:121,phenomenalFinishing:114,risingShots:104,scissorsFeint:70,gamesmanship:91,stepOnSkillControl:102,manMarking:92,fightingSpirit:97,penaltySpecialist:99,blocker:106,interception:111,aerialSuperiority:112,slidingTackle:113,fortress:115,trackBack:93,phenomenalPassing:122,rabona:86,crossOverTurn:101,chipShotControl:108,longRangeDrive:77};
const FLAG_GUESS={acrobaticClear:94,edgedCrossing:119,aerialForte:123,accelerationBurst:124,lowScreamer:127,magneticFeet:130,shadowHunt:89,gkLongThrow:88,gkLowPunt:90,gkSpiritRoar:100,gkPenaltySaver:105,gkHighPunt:129,longThrow:64,momentumDribbling:66};
function flagMap(){let o={};try{o=JSON.parse(localStorage.getItem('73ml_flagmap')||'{}')}catch(e){}return Object.assign({},FLAG_GUESS,FLAG_CONFIRMED,o)}
function syncFlags(p,reset){
  const fm=flagMap(),keep=new Set([65,68,69]),all=new Set(Object.values(fm).filter(x=>x>=64&&x<=143));
  const miss=[],guess=[];
  for(const arr of [p.parameters,p._careerplan_base_parameters]){
    if(!Array.isArray(arr))continue;
    for(let i=64;i<=143;i++){if(keep.has(i))continue;if((reset&&i>=70)||all.has(i))arr[i]=0}
    if((p._skills||[]).includes('trackBack'))arr[132]=0;
    if((p._skills||[]).includes('longRangeDrive'))arr[116]=0;
    for(const k of (p._skills||[])){const ix=fm[k];if(ix==null)continue;arr[ix]=1}
  }
  for(const k of (p._skills||[])){if(fm[k]==null)miss.push(k);else if(FLAG_CONFIRMED[k]==null)guess.push(k)}
  return {miss,guess};
}
const AS_BAD=new Set([14,25,43,51,52,68]),AS_GK=new Set([45,46,48,50,53,54]);
const AS_KEY={1:'doubleTouch',2:'flipFlap',3:'marseilleTurn',4:'sombrero',6:'cutBehindTurn',7:'scotchMove',10:'soleControl',11:'momentumDribbling',12:'accelerationBurst',13:'magneticFeet',15:'headingSkill',16:'bulletHeader',17:'longRangeCurler',18:'blitzCurler',19:'chipShotControl',20:'knuckleShot',21:'dippingShot',22:'risingShots',23:'longRangeShooting',24:'lowScreamer',27:'acrobaticFinishing',28:'hellTrick',29:'firstTimeShot',30:'phenomenalFinishing',32:'oneTouchPass',33:'throughPassing',34:'weightedPass',35:'pinpointCrossing',36:'edgedCrossing',37:'outsideCurler',38:'rabona',39:'noLookPass',41:'visionaryPass',42:'phenomenalPassing',44:'lowLoftedPass',45:'gkLowPunt',46:'gkHighPunt',47:'longThrow',48:'gkLongThrow',49:'penaltySpecialist',50:'gkPenaltySaver',54:'gkSpiritRoar',56:'manMarking',58:'interception',59:'blocker',60:'aerialSuperiority',61:'slidingTackle',62:'longReachTackle',64:'fortress',65:'acrobaticClear',66:'aerialForte',67:'shadowHunt',69:'captaincy',70:'attackTrigger',71:'superSub',72:'fightingSpirit'};
const IDN={};(function(){for(const id in AS_KEY){const k=AS_KEY[id],n=SKILL_ID_NAMES[id];if(n&&SKN[k]&&String(n).toLowerCase()!==String(SKN[k]).toLowerCase())IDN[k]=n}
  if(IDN.longRangeCurler)IDN.longRangeDrive=IDN.longRangeCurler})();
const GKA=new Set([16,29,30,31,32]);
const PESDB_ATTRS={14:['Attacking Awareness','Offensive Awareness'],15:['Defensive Awareness'],16:['GK Awareness'],17:['Dribbling'],18:['Ball Control'],19:['Tight Possession'],20:['Finishing'],21:['Low Pass'],22:['Lofted Pass'],23:['Heading'],24:['Tackling'],25:['Aggression'],26:['Defensive Engagement'],27:['Set Piece Taking'],28:['Curl'],29:['GK Catching'],30:['GK Parrying'],31:['GK Reflexes'],32:['GK Reach'],34:['Speed'],35:['Physical Contact'],36:['Balance'],37:['Kicking Power'],38:['Acceleration'],39:['Jumping'],40:['Stamina']};
const NATEN={argentina:144,bolivia:145,brazil:146,chile:147,colombia:148,ecuador:149,paraguay:150,peru:151,uruguay:152,venezuela:153,belgium:197,bosniaandherzegovina:198,bosniaherzegovina:198,bosnia:198,bulgaria:199,croatia:200,cyprus:201,czechrepublic:202,czechia:202,denmark:203,england:204,estonia:205,faroeislands:206,faroe:206,finland:207,france:208,georgia:209,germany:210,gibraltar:211,greece:212,hungary:213,iceland:214,italy:215,latvia:216,liechtenstein:217,lithuania:218,luxembourg:219,northmacedonia:220,macedonia:220,malta:221,moldova:222,montenegro:223,netherlands:224,holland:224,northernireland:225,norway:226,poland:227,portugal:228,republicofireland:229,ireland:229,romania:230,russia:231,scotland:232,serbia:233,slovakia:234,slovenia:235,spain:236,sweden:237,switzerland:238,turkey:239,turkiye:239,ukraine:240,wales:241};
const LN={get(){try{return JSON.parse(localStorage.getItem('73ml_nat')||'{}')}catch(e){return {}}},set(o){try{localStorage.setItem('73ml_nat',JSON.stringify(o))}catch(e){}}};
(function(){const L=LN.get();for(const k in L){NATEN[k]=L[k].id;if(!NAT[L[k].id])NAT[L[k].id]=L[k].name}})();
const nz=t=>String(t).toLowerCase().replace(/[^a-z0-9]/g,'');
const autoImg=c=>'https://pesdb.net/assets/img/card/f'+c+'.png';
function parsePesdb(t){
  const r={name:'',card:'',nat:null,ps1:0,ps2:0,skills:[],h:'',w:'',pos:null,attrs:{}};
  let m=t.match(/players\/([a-z0-9%-]*?)-?(\d{4,16})(?![\d])/i)||t.match(/[?&]id=(\d{4,16})/i);
  if(m){r.card=m[m.length-1];if(m.length>2&&m[1])r.name=decodeURIComponent(m[1]).split('-').filter(Boolean).map(w=>w[0].toUpperCase()+w.slice(1)).join(' ')}
  if(!r.card){m=t.match(/(?:Player\s*ID|ID)\D{0,4}(\d{9,16})/i);if(m)r.card=m[1]}
  if(!r.name){const l=t.split(/\n/).map(x=>x.trim()).filter(Boolean)[0]||'';r.name=l.replace(/\s+-\s+.*$/,'').replace(/^https?:.*$/,'').slice(0,60)}
  m=t.match(/nationality_id=(\d+)/i);if(m)r.nat=+m[1];
  if(r.nat==null){
  const lines0=t.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const findCountry=raw=>{const z=nz(raw);let best=null,bestAt=1e9;for(const k in NATEN){const at=z.indexOf(k);if(at>=0&&at<bestAt){bestAt=at;best={id:NATEN[k],name:k}}}return best};
  let countryMatch=null;
  for(let i=0;i<lines0.length;i++){
  if(/nationality|country|negara/i.test(lines0[i])){
  countryMatch=findCountry(lines0[i]+' '+(lines0[i+1]||''));
  if(countryMatch)break;
  }
  }
  if(!countryMatch){
  for(const line of lines0){const hit=findCountry(line);if(hit&&line.length<48){countryMatch=hit;break}}
  }
  if(countryMatch){r.nat=countryMatch.id;r.country=NAT[countryMatch.id]||countryMatch.name}
  }
  if(r.nat!=null&&!r.country)r.country=NAT[r.nat]||'';
  const pick=(map,txt)=>{let best=0,bi=1e9;for(const k in map){if(+k===0)continue;const i=txt.indexOf(nz(map[k]));if(i>=0&&i<bi){bi=i;best=+k}}return best};
  const nt=nz(t);r.ps1=pick(PS1,nt);r.ps2=pick(PS2,nt);
  let si=t.search(/Player\s*Skills/i);if(si<0)si=t.search(/Skills/i);
  let seg=si>=0?t.slice(si):t;
  if(si>=0){const cut=seg.slice(12).search(/Additional\s*Skills|AI\s*Play|Playing\s*Styles?|Boosters?|Comments?|Training|Level\s*Cap/i);if(cut>=0)seg=seg.slice(0,cut+12)}
  const sk=nz(seg);
  r.skills=Object.keys(SKN).filter(k=>sk.includes(nz(SKN[k]))||(GAME_NAMES[k]&&sk.includes(nz(GAME_NAMES[k])))||(IDN[k]&&sk.includes(nz(IDN[k]))));
  m=t.match(/Height\D{0,12}(\d{3})(?!\d)/i)||t.match(/(\d{3})\s*cm/i);if(m)r.h=m[1];m=t.match(/Weight\D{0,12}(\d{2,3})(?!\d)/i)||t.match(/(\d{2,3})\s*kg/i);if(m)r.w=m[1];
  m=t.match(/Primary\s*Position\W+(GK|CB|LB|RB|DMF|CMF|LMF|RMF|AMF|LWF|RWF|SS|CF)\b/i)||t.match(/Position\W+(GK|CB|LB|RB|DMF|CMF|LMF|RMF|AMF|LWF|RWF|SS|CF)\b/);if(m)m[1]=m[1].toUpperCase();if(m)r.pos=POS.indexOf(m[1]);
  const lines=t.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  for(const [idx,labels] of Object.entries(PESDB_ATTRS)){
  let val=null;
  for(const label of labels){
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const re=new RegExp('(?:^|\\b)'+escaped+'\\s*[:：]?\\s*(?:\\n|\\s){0,12}(\\d{1,3})(?!\\d)','i');
  const mm=t.match(re);
  if(mm){const n=+mm[1];if(n>=0&&n<=1e6)val=n;}
  if(val==null){for(let j=0;j<lines.length;j++)if(nz(lines[j])===nz(label)&&lines[j+1]){const m2=lines[j+1].match(/^(\d{1,3})$/);if(m2){val=+m2[1];break}}}
  if(val!=null)break;
  }
  if(val!=null)r.attrs[idx]=val;
  }
  {const T=t.replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\|/g,' ').replace(/[●•·▪◦]/g,' ');
  let mt=T.match(/Card\s*Type\s*[:：]?[ \t]*([^\n]{2,60})/i);
  if(mt){const v=mt[1].split(/\s+(?=Overall|Rating|Position|Player|Nationality|Team|League|Height|Weight|Age|Foot|Playing|Form|Condition)/i)[0].trim();const vv=v.replace(/https?:\S+/g,'').replace(/[()\[\]]/g,'').replace(/\s+/g,' ').trim();if(vv)r.type=vv}
  mt=T.match(/Overall\s*(?:Rating)?\s*[:：]?\s*(\d{2,3})(?!\d)/i);if(mt&&+mt[1]>=0&&+mt[1]<=255)r.ovr=+mt[1];
  mt=T.match(/Secondary\s*Positions?\W+([\s\S]{0,120})/i);
  if(mt){const seg=mt[1].split(/Player\s*Details|Player\s*Name|Height|Weight|Age|Foot|Playing/i)[0];
  const sc=(seg.match(/\b(CF|SS|LWF|RWF|AMF|DMF|CMF|LMF|RMF|CB|LB|RB|GK)\b/g)||[]).filter((v,i,a)=>a.indexOf(v)===i);if(sc.length)r.secondary=sc}}
  if(r.nat==null){const c=(typeof CAT!=="undefined"?CAT:[]).find(x=>x.card===r.card);if(c)r.nat=c.nat}
  return r;
}
function pesdbExtra(html,card,base){
  const o={type:'',img:'',name:''};
  try{
    const d=new DOMParser().parseFromString(html,'text/html');
    d.querySelectorAll('tr').forEach(tr=>{
      const c=[...tr.querySelectorAll('th,td')].map(x=>x.textContent.replace(/\s+/g,' ').trim()).filter(Boolean);
      if(c.length>1){
        if(!o.type&&/^card\s*type\s*:?$/i.test(c[0]))o.type=c[c.length-1].replace(/\[([^\]]*)\]\([^)]*\)/g,'$1');
        if(!o.name&&/^player\s*name\s*:?$/i.test(c[0]))o.name=c[c.length-1];
      }
    });
    const srcs=[...d.querySelectorAll('img')].map(x=>x.getAttribute('src')||x.getAttribute('data-src')||'').filter(Boolean);
    let im=srcs.find(x=>card&&x.includes(card))||srcs.find(x=>/\/card\//i.test(x))||'';
    if(im){try{im=new URL(im,base||'https://pesdb.net/').href}catch(e){im=''}}
    o.img=im;
  }catch(e){}
  if(!o.img){
    const md=[...String(html).matchAll(/!\[[^\]]*\]\((https?:[^)\s]+)\)/g)].map(x=>x[1]);
    o.img=md.find(x=>card&&x.includes(card))||md.find(x=>/\/card\//i.test(x))||'';
  }
  if(!o.img&&card)o.img=autoImg(card);
  return o;
}
function pesdbText(html,card){
  const d=new DOMParser().parseFromString(html,'text/html');
  d.querySelectorAll('script,style,noscript').forEach(x=>x.remove());
  const rows=[];
  d.querySelectorAll('tr').forEach(tr=>{const c=[...tr.querySelectorAll('th,td')].map(x=>x.textContent.replace(/\s+/g,' ').trim()).filter(Boolean);if(c.length)rows.push(c.join(' '))});
  const body=d.body?d.body.textContent.replace(/[ \t]+/g,' '):'';
  return 'https://pesdb.net/efootball/players/x-'+card+'\n'+rows.join('\n')+'\n'+body;
}
function multiKey(s){
 if(/^\d{4,16}$/.test(s))return s;
 const u=new URL(s),host=u.hostname.replace(/^www\./,''),p=u.pathname.replace(/\/+$/,'');
 if(!['https:','http:'].includes(u.protocol)||!['pesdata.net','efootbase.com','playtostar.com','pesdb.net'].includes(host))return '';
 if(host==='playtostar.com'&&p.match(/\/player\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i))return p.split('/').pop();const key=p.match(/\/(?:players?|player\/detail|players\/\d+)\/(?:[\w-]+-)?(\d{4,16})$/i)?.[1]||p.match(/\/player\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i)?.[1]||u.searchParams.get('playerId')||u.searchParams.get('id')||'';
 return /^(?:\d{4,16}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(key)?key:'';
}
function multiRecord(d,key){
 const card=String(d.playerId),name=String(d.nameEn||d.nameZh||'').trim(),pos=POS.indexOf(d.position);
 if(!/^\d{4,16}$/.test(card)||!Number.isSafeInteger(+card)||+card<1000||key&&key!==card&&key!==d.id)throw Error('卡号不匹配');
 if(!name||d.isSample||/dummy|not\s*use/i.test(name)||pos<0)throw Error('无有效姓名或位置');
 const stats={...d.attackStats,...d.defenseStats,...d.powerStats},attrs={};
 'offensiveAwareness defensiveAwareness gkAwareness dribbling ballControl tightPossession finishing lowPass loftedPass header tackle aggression defensiveEngagement setPieceTaking curve gkCatching gkClearing gkReflexes gkReach speed physicalContact balance kickingPower acceleration jump stamina'.split(' ').forEach((k,i)=>{
 const v=stats[k]?.rating;if(!Number.isInteger(v)||v<1||v>1e6)throw Error('能力缺失或越界 '+k);attrs[Object.keys(PESDB_ATTRS)[i]]=v});
 const sk={无定型传球:'phenomenalPassing',伸脚抢截:'longReachTackle',后防领袖:'fortress',远射:'longRangeShooting',一脚传球:'oneTouchPass',直传球:'throughPassing',外脚背弧线球:'outsideCurler',盯人:'manMarking',截球:'interception',封堵:'blocker',队长:'captaincy',两次触球:'doubleTouch',头球:'headingSkill',战斗精神:'fightingSpirit',超级候补:'superSub',精准传中:'pinpointCrossing',滑铲:'slidingTackle',压步转弯:'stepOnSkillControl',马赛回旋:'marseilleTurn',首次射球:'firstTimeShot',空中优势:'aerialSuperiority',落叶球射门:'dippingShot',长距离投掷:'longThrow'};
 const skills=(d.skills||[]).map(x=>sk[x]||Object.keys(SKN).find(k=>SKN[k]===x)).filter(k=>k&&Object.hasOwn(SKN,k));
 const nat=Number(String(d.flagUrl).match(/flags\/(\d+)\./)?.[1]||0);
 const styles={指挥官:20,偷猎者:1,禁区之狐:3,高产边锋:4,古典十号位:5,前插攻击手:6,全能中场:7,靠山:8,进攻型后卫:10,进攻型边后卫:11,防守型边后卫:12,组织型前锋:13,创意指挥官:14,建立:15,自由侧翼:18,传中专家:19,迭瓦式终结者:21};
 return {card,name,pos,attrs,nat,h:d.height,w:d.weight,ovr:d.overallRating,type:d.playerType||'',img:autoImg(card),skills,skillCount:d.skills?.length||0,ps1:styles[d.playStyle]||0,ps2:({'破坏型中场':9,'进攻型守门员':16,'防守型守门员':17})[d.defensivePlayStyle]||0,posLv:Object.fromEntries(Object.entries(d.positionProficiency||{}).filter(([k,v])=>POS.includes(k)&&[1,2].includes(v)))};
}

const skillIdName=id=>(AS_KEY[id]&&SKN[AS_KEY[id]])||SKILL_ID_NAMES[id]||('ID '+id);
/* ================= 球员卡结构性修改（新增 / 删除） =================
   新增或删除球员会让 gameplayers 行号整体移动，所以先把已改动的球员卡写回行字符串，
   再对整张表做快照（key 'G'），撤销时整表还原。 */
function flushPlayers(){for(const k of [...dirty]){if(k[0]!=='p')continue;S.tables.gameplayers.rows[+k.slice(1)][2]=JSON.stringify(cache.get(k));dirty.delete(k)}for(const k of [...cache.keys()])if(k[0]==='p')cache.delete(k);dirty.add('G')}
function nextSerial(){let mx=0n;for(const r of S.tables.gameplayers.rows){try{const b=big(r[1]);if(b>mx)mx=b}catch(e){}}const n=mx+1n;return n<=BigInt(SAFE_MAX)||!RAW_OK?Number(n):JSON.rawJSON(n.toString())}
function newPidFactory(){let mx=-1n,num=true;const see=k=>{if(/^\d+$/.test(k)){const b=BigInt(k);if(b>mx)mx=b}};for(const f of IDX.W.files){try{Object.keys(M(f.k).players||{}).forEach(see)}catch(e){}}try{Object.keys(M('iml_finance_v1').relationships.players||{}).forEach(see)}catch(e){}if(mx<0n)num=false;return card=>{if(num){mx+=1n;return mx.toString()}return 'c'+card}}
function rosterWalk(W,club,fn){const cl=(W.clubs||{})[String(club)];if(!cl)return 0;let n=0;const walk=o=>{if(Array.isArray(o)){if(o.length&&o.every(v=>(typeof v==='string'||typeof v==='number')&&(String(v) in (W.players||{}))))n+=fn(o);else o.forEach(v=>{if(v&&typeof v==='object')walk(v)})}else if(o&&typeof o==='object'){for(const k in o)walk(o[k])}};walk(cl);return n}
const cardLike=(old,card)=>typeof old==='number'?Number(card):String(card);
const KNOWN_BORN={'cristiano ronaldo':'1985-02-05','lionel messi':'1987-06-24','neymar jr':'1992-02-05','fermín lópez':'2003-05-11','john stones':'1994-05-28'};
const p46For=a=>{if(a<=16)return 15;const ks=Object.keys(AGE_TESTED).map(Number).sort((x,y)=>x-y);for(const k of ks)if(AGE_TESTED[k]===a)return k;for(let v=16;v<=45;v++)if(baseAgeFrom46(v)>=a)return v;return 45};
function setAge(p,a){a=clampInt(a,16,45);const v=p46For(a);p.parameters[46]=v;if(Array.isArray(p._careerplan_base_parameters))p._careerplan_base_parameters[46]=v;p._iml_years=Math.max(0,a-baseAgeFrom46(v))}
function setBoth(p,ix,v){p.parameters[ix]=v;if(Array.isArray(p._careerplan_base_parameters))p._careerplan_base_parameters[ix]=v}

/* 删除球员：同时清理阵容名单、站位序号、健康、关系与世界数据（含俱乐部名单） */
function removePlayers(cards){
  const set=new Set(cards.map(String));if(!set.size)return 0;
  const keys=['G','sq','m:iml_health_v1','m:iml_finance_v1',...IDX.W.files.map(f=>'m:'+f.k)].filter(k=>k[0]!=='m'||hasMeta(k.slice(2)));
  let n=0;const removed=[];
  change(`删除 ${set.size} 名球员`,keys,()=>{
    flushPlayers();
    for(const card of set){const w=wrecOf(card);
      if(w){const W=M(w.k);rosterWalk(W,w.r.club,a=>{let c=0;for(let j=a.length-1;j>=0;j--)if(String(a[j])===String(w.pid)){a.splice(j,1);c++}return c});delete W.players[w.pid]}
      try{const R=M('iml_finance_v1').relationships.players;for(const pid of Object.keys(R))if(R[pid]&&K(R[pid].card)===card)delete R[pid]}catch(e){}
      try{const H=M('iml_health_v1').cards;if(H)delete H[card]}catch(e){}}
    const sd=SQ().squad_data,ms=sd.squad_gameplan.match_plan_settings;
    const freed=[];for(let j=sd.player_list.length-1;j>=0;j--)if(set.has(K(sd.player_list[j].gameplayer_id.id))){sd.player_list.splice(j,1);if(Array.isArray(ms.order)){const s0=N(ms.order[j]);if(s0<11)freed.push(s0);ms.order.splice(j,1);ms.order.push(255)}}
    /* 被删的是首发：从替补席挑该站位熟练度最高、OVR 最高的球员顶上，避免首发不足 11 人 */
    const roles=formationRoles(),rowsNow=S.tables.gameplayers.rows;
    for(const s0 of freed){const role=POS[roles[s0]];let best=-1,bs=-1e9;sd.player_list.forEach((e,j)=>{const sl=N(ms.order[j]);if(!(sl>=11&&sl<23))return;const r=rowsNow.find(x=>K(x[0])===K(e.gameplayer_id.id));if(!r||set.has(K(r[0])))return;const pp=parseX(r[2]);const sc=N(pp.parameters[PFI[role]])*100+N(pp._overall);if(sc>bs){bs=sc;best=j}});if(best>=0){removed.push(s0);ms.order[best]=s0}}
    const rows=S.tables.gameplayers.rows;for(let i=rows.length-1;i>=0;i--)if(set.has(K(rows[i][0]))){rows.splice(i,1);n++}
  });
  bSel=new Set([...bSel].filter(c=>!set.has(c)));buildIdx();worldCache=null;ratingsIdx=null;return n;
}

/* 新增球员：以现有球员卡为模板克隆，再写入导入的数据；同时建立世界数据、关系与健康记录 */
function templateIdx(posIdx){const rows=S.tables.gameplayers.rows;let fb=0;for(let k=0;k<rows.length;k++){try{const pp=N(P(k).parameters[0]);if(posIdx===0?pp===0:pp!==0)return k;fb=k}catch(e){}}return fb}
function addPlayers(recs,opt){
  const rows=S.tables.gameplayers.rows,have=new Set(rows.map(r=>K(r[0])));
  const todo=recs.filter(m=>m&&/^\d{4,16}$/.test(String(m.card))&&!have.has(String(m.card)));
  if(!todo.length)return {added:0,skipped:recs.length};
  const keys=['G','sq','m:iml_health_v1','m:iml_finance_v1',...IDX.W.files.map(f=>'m:'+f.k)].filter(k=>k[0]!=='m'||hasMeta(k.slice(2)));
  const report=[];let added=0;
  change(`批量添加 ${todo.length} 名球员`,keys,()=>{
    flushPlayers();const newPid=newPidFactory();
    for(const m of todo){
      const card=String(m.card),posI=Number.isInteger(m.pos)&&m.pos>=0?m.pos:0;
      const ti=templateIdx(posI);const tplRow=rows[ti],tp=parseX(tplRow[2]);const tw=wrecOf(K(tplRow[0]));
      const p=parseX(JSON.stringify(tp)),serial=nextSerial(),cardNum=Number(card);
      if(!Number.isSafeInteger(cardNum)){report.push(card+' 卡号超出安全范围');continue}
      p.gameplayer_id={id:cardNum,serial};
      if(m.nat!=null&&m.nat!=='')p._nation_id=Number(m.nat);
      const a=+m.ps1||0,b=+m.ps2||0;p.play_style=[a,b];setBoth(p,61,a);setBoth(p,62,b);
      setBoth(p,0,posI);Object.values(PFI).forEach(ix=>setBoth(p,ix,0));
      const lv=Object.assign({},m.posLv||{});(m.secondary||[]).forEach(k=>{if(PFI[k]!=null&&!lv[k])lv[k]=1});
      for(const [k,v] of Object.entries(lv))if(PFI[k]!=null&&k!==POS[posI])setBoth(p,PFI[k],clampInt(v,0,2));setBoth(p,PFI[POS[posI]],2);
      const h=+m.h,w=+m.w;if(h>=100&&h<=230)setBoth(p,47,h);if(w>=40&&w<=150)setBoth(p,48,w);
      for(const ix of Object.keys(PESDB_ATTRS))setBoth(p,+ix,GKA.has(+ix)?40:50);
      for(const [ix,v] of Object.entries(m.attrs||{})){const n=LA(p,+v);if(Number.isFinite(n)&&n>=0)setBoth(p,+ix,n)}
      if(Number.isFinite(+m.ovr)&&+m.ovr>0)p._overall=+m.ovr;
      p._skills=[...new Set((m.skills||[]).filter(k=>Object.prototype.hasOwnProperty.call(SKN,k)))];syncFlags(p,true);
      p.initial_base_team_id=0;p.initial_base_national_team_id=0;p.initial_booster_id_list=[0,0,0];
      p.additional_skill_id=[...new Set((m.additionalSkills||[]).map(Number).filter(id=>Number.isInteger(id)&&id>=1&&id<=73&&!AS_BAD.has(id)))].slice(0,5);
      p.additional_position=[];p.games=0;p.goal=0;p.assist=0;p.red_card=0;p.uniform_number=0;
      delete p._iml_perm;delete p._iml_role;delete p._iml_youth;p._iml_mods=[];
      p._iml_ca=Object.assign({},p._iml_ca||{},{ca:LV('ca',opt.ca),pa:LV('pa',Math.max(opt.ca,opt.pa))});
      if(opt.messi){ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])<120)setBoth(p,ix,120)});p._overall=LV('overall',255)}
      if(opt.age)setAge(p,LV('age',opt.age));if(Number.isFinite(+m.ovr)&&+m.ovr>0)p._overall=LV('overall',+m.ovr);
      p._iml_contract=Object.assign({},p._iml_contract||{},{until:LV('until',opt.until),wage:LV('wage',opt.wage)});
      if(p.level_info){p.level_info.customize_point=0}
      if(m.name){p.name=m.name;p.player_name=m.name;p.name_en=m.name}
      const row=tplRow.slice();row[0]=cardNum;row[1]=serial;row[2]=JSON.stringify(p);if(row.length>4)row[4]=new Date().toISOString().replace(/\.\d+Z$/,'+00:00');rows.push(row);
      /* 世界数据：复制模板球员的世界记录（保持字段结构），换成新卡号、新键和导入的数值 */
      try{if(tw){const W=M(tw.k),rec=parseX(JSON.stringify(tw.r)),pid=newPid(card);
        rec.card=cardLike(tw.r.card,card);if('name' in rec)rec.name=m.name||'';if(typeof rec.pos==='string'||rec.pos===null)rec.pos=POS[posI];
        if(typeof rec.ovr==='number'||rec.ovr===null)rec.ovr=N(p._overall);rec.ca=N(p._iml_ca.ca);rec.pa=N(p._iml_ca.pa);rec.until=opt.until;if('wage' in rec)rec.wage=opt.wage;if('shirt' in rec)rec.shirt=0;if('status' in rec)rec.status='active';if('ao' in rec)rec.ao=0;
        if(typeof rec.nat==='number'&&m.nat!=null)rec.nat=Number(m.nat);else if(typeof rec.nat==='string'&&ID2CODE[m.nat])rec.nat=ID2CODE[m.nat];
        const kb=KNOWN_BORN[String(m.name||'').toLowerCase()];const d=S.summary.date||'2026-07-01',age=ageOf(p);rec.born=kb||((+d.slice(0,4)-age)+'-01-01');
        if('value' in rec)rec.value=Math.round(Math.max(0.5,(N(p._iml_ca.pa)-120)*1.2)*10)/10;
        W.players[pid]=rec;
        rosterWalk(W,rec.club,arr=>{const j=arr.findIndex(v=>String(v)===String(tw.pid));if(j<0||arr.some(v=>String(v)===pid))return 0;arr.push(typeof arr[j]==='number'?Number(pid):pid);return 1});
        try{const R=M('iml_finance_v1').relationships.players,r0=R[tw.pid];R[pid]=Object.assign(r0?parseX(JSON.stringify(r0)):{},{card:cardLike(r0?r0.card:cardNum,card),satisfaction:70,trust:60,games:0,participation:0,pending_games:0,pending_participation:0});if(R[pid].reason)R[pid].reason='新加入球队';}catch(e){}
      }}catch(e){report.push(card+' 世界数据写入失败：'+e.message)}
      try{const H=M('iml_health_v1').cards;if(H)H[card]={fatigue:0,injury:null}}catch(e){}
      if(opt.squad){const sd=SQ().squad_data,ms=sd.squad_gameplan.match_plan_settings,L=sd.player_list,ord=ms.order||[];
        if(L.length<ord.length){const used=new Set(L.map(e=>N(e.uniform_number)));let num=1;while(used.has(num)&&num<99)num++;L.push({gameplayer_id:{id:cardNum,serial},uniform_number:num});
          const usedSlot=new Set(ord.slice(0,L.length-1).map(N).filter(v=>v<23));let sl=255;for(let s=11;s<23;s++)if(!usedSlot.has(s)){sl=s;break}ord[L.length-1]=sl}
        else report.push(card+' 阵容名单已满，未加入');}
      added++;
    }
  });
  buildIdx();worldCache=null;ratingsIdx=null;return {added,skipped:recs.length-todo.length,report};
}

/* ================= 视图：批量编辑 ================= */
let bSel=new Set(),bq='',bgrp='',bscope='all',bNative=new Set(),bAddl=[],bNq='';
const BGROUP={G:'门将',D:'后卫',M:'中场',F:'前锋'};
function bVisible(){const q=bq.trim().toLowerCase();return playerRows().filter(x=>{if(q&&!(x.name+' '+x.pos+' '+x.c.card).toLowerCase().includes(q))return false;if(bgrp&&PGRP(x.pos)!==bgrp)return false;
  if(bscope==='xi'&&!(x.slot!=null&&x.slot<11))return false;if(bscope==='bench'&&!(x.slot!=null&&x.slot>=11&&x.slot<23))return false;if(bscope==='res'&&x.slot!=null&&x.slot<23)return false;return true}).sort((a,b)=>POS.indexOf(a.pos)-POS.indexOf(b.pos)||b.ovr-a.ovr)}
/* ===== 修改套餐：选好球员后一键套用 ===== */
const PRESETS_BUILTIN=[
 {id:'max',name:'最强（安全上限）',tip:'能力拉到安全上限（2 级及以上 120，1 级 255）、OVR 255、CA/PA 300、等级升到上限、状态 A、伤病清空、满意度和信任 100、加上全部固有技能',attr:'max',ovr:255,ca:300,pa:300,lvMax:1,form:'A',heal:1,sat:100,trust:100,skills:1},
 {id:'star',name:'巨星',tip:'能力 105、OVR 120、CA 200、PA 230、状态 A、伤病清空',attr:105,ovr:120,ca:200,pa:230,form:'A',heal:1},
 {id:'main',name:'主力',tip:'能力 90、OVR 92、CA 165、PA 185、状态 B',attr:90,ovr:92,ca:165,pa:185,form:'B'},
 {id:'kid',name:'妖人新星',tip:'年龄 18、能力 80、OVR 82、CA 140、PA 300',age:18,attr:80,ovr:82,ca:140,pa:300},
 {id:'fresh',name:'状态满格',tip:'只改状态：状态 A、伤病和疲劳清空、满意度和信任 100，能力不动',form:'A',heal:1,sat:100,trust:100},
 {id:'fix',name:'修复显示异常',tip:'2 级以上球员高于 120 的能力压回 120，剩余成长点压回合法范围，PA 不低于 CA',fix:1},
];
const PRESET_KEY='73ml_presets_v1';
const presetsMine=()=>{try{return JSON.parse(localStorage.getItem(PRESET_KEY)||'[]')||[]}catch(e){return []}};
const presetsAll=()=>[...PRESETS_BUILTIN,...presetsMine()];
function presetTip(p){if(p.tip)return p.tip;const a=[];if(p.attr!=null)a.push('能力 '+p.attr);if(p.ovr!=null)a.push('OVR '+p.ovr);if(p.ca!=null)a.push('CA '+p.ca);if(p.pa!=null)a.push('PA '+p.pa);if(p.lv!=null)a.push('等级 '+p.lv);if(p.lvMax)a.push('等级升到上限');if(p.age!=null)a.push('年龄 '+p.age);if(p.form)a.push('状态 '+p.form);if(p.heal)a.push('伤病清空');if(p.sat!=null)a.push('满意度 '+p.sat);if(p.trust!=null)a.push('信任 '+p.trust);if(p.skills)a.push('全部固有技能');return a.join('、')||'（空套餐）'}
function presetHTML(n){
  const mine=new Set(presetsMine().map(p=>p.id));
  return `<div class="card" style="border-color:color-mix(in srgb,var(--ac) 55%,var(--line))"><h2>修改套餐 <span class="r hint">先在上面勾选球员，再点套餐（已选 ${n} 人）</span></h2>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:10px">${presetsAll().map(p=>`<div style="border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px"><b>${esc(p.name)}${mine.has(p.id)?' <span class="tag vi">自定义</span>':''}</b><span class="hint" style="flex:1">${esc(presetTip(p))}</span><div class="row"><button class="pri sm" data-bpreset="${esc(p.id)}"${n?'':' disabled'}>套用（${n}）</button>${mine.has(p.id)?`<button class="sm" data-bpedit="${esc(p.id)}">编辑</button><button class="sm" data-bpdel="${esc(p.id)}">删除</button>`:''}</div></div>`).join('')}</div>
  <details id="pzBox" open style="margin-top:14px;border:1px dashed var(--ac);border-radius:10px;padding:10px 12px"><summary style="cursor:pointer;font-weight:700">＋ 自建套餐 <span class="hint" style="font-weight:400">（填你想要的数值，留空 = 不修改该项；保存后会出现在上面的套餐列表里）</span></summary><input type="hidden" id="pzId">
   <div class="f2" style="margin-top:10px"><div><label>套餐名称</label><input id="pzName" placeholder="例如：我的前锋"></div><div><label>26 项能力</label><input type="number" id="pzAttr" placeholder="不改"></div><div><label>OVR</label><input type="number" id="pzOvr" placeholder="不改"></div><div><label>CA</label><input type="number" id="pzCa" placeholder="不改"></div><div><label>PA</label><input type="number" id="pzPa" placeholder="不改"></div><div><label>等级</label><input type="number" id="pzLv" placeholder="不改"></div><div><label>年龄</label><input type="number" id="pzAge" placeholder="不改"></div>
    <div><label>比赛状态</label><select id="pzForm"><option value="">不改</option>${Object.keys(FORMV).map(g=>`<option>${g}</option>`).join('')}</select></div><div><label>满意度</label><input type="number" id="pzSat" placeholder="不改"></div><div><label>信任</label><input type="number" id="pzTrust" placeholder="不改"></div></div>
   <div class="row" style="margin-top:8px"><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pzLvMax"> 等级升到上限</label><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pzHeal"> 治愈伤病</label><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pzSkills"> 加上全部固有技能</label><button class="pri sm" data-bpsave>保存套餐</button><button class="sm" data-bpnew>清空表单</button></div></details>
  <p class="hint" style="margin:8px 0 0">套用后每名球员都会：能力同步写入基础值；2 级以上球员能力不超过 120；PA 自动不低于 CA；剩余成长点压回合法范围。外场球员不改门将 5 项、门将只改门将类与身体类。可 Ctrl+Z 撤销。</p></div>`}
function presetSave(){const g=id=>{const v=($('#'+id)||{}).value;return v===''||v==null?undefined:Number(v)};const name=($('#pzName').value||'').trim();if(!name)return toast('请填写套餐名称',true);
  const eid=($('#pzId')||{}).value;const p={id:eid||'my_'+Date.now().toString(36),name,attr:g('pzAttr'),ovr:g('pzOvr'),ca:g('pzCa'),pa:g('pzPa'),lv:g('pzLv'),age:g('pzAge'),form:$('#pzForm').value||undefined,sat:g('pzSat'),trust:g('pzTrust'),lvMax:$('#pzLvMax').checked?1:undefined,heal:$('#pzHeal').checked?1:undefined,skills:$('#pzSkills').checked?1:undefined};
  if(Object.keys(p).filter(k=>!['id','name'].includes(k)&&p[k]!==undefined).length===0)return toast('套餐里至少要填一项',true);
  const L=presetsMine(),j=L.findIndex(x=>x.id===p.id),q=JSON.parse(JSON.stringify(p));if(j>=0)L[j]=q;else L.push(q);try{localStorage.setItem(PRESET_KEY,JSON.stringify(L))}catch(e){return toast('保存失败：浏览器不允许本地存储',true)}render();presetFill(null);toast('已保存套餐「'+name+'」')}
function presetFill(p){p=p||{};const set=(id,v)=>{const el=$('#'+id);if(el)el.value=v==null?'':v};set('pzId',p.id);set('pzName',p.name);set('pzAttr',p.attr);set('pzOvr',p.ovr);set('pzCa',p.ca);set('pzPa',p.pa);set('pzLv',p.lv);set('pzAge',p.age);set('pzForm',p.form||'');set('pzSat',p.sat);set('pzTrust',p.trust);[['pzLvMax','lvMax'],['pzHeal','heal'],['pzSkills','skills']].forEach(([id,k])=>{const el=$('#'+id);if(el)el.checked=!!p[k]});const bx=$('#pzBox');if(bx){bx.open=true;if(p.id)bx.scrollIntoView({block:'center'})}}
async function presetDel(id){const L=presetsMine(),p=L.find(x=>x.id===id);if(!p||!(await confirmDlg(`删除套餐「${p.name}」？`)))return;try{localStorage.setItem(PRESET_KEY,JSON.stringify(L.filter(x=>x.id!==id)))}catch(e){}render()}
async function presetApply(id){
  const pr=presetsAll().find(x=>x.id===id);if(!pr)return;const cards=[...bSel].filter(c=>IDX.byCard.has(c));if(!cards.length)return toast('请先选择球员',true);
  if(!(await confirmDlg(`给 ${cards.length} 名球员套用「${pr.name}」？\n\n${presetTip(pr)}\n\n保存前可用 Ctrl+Z 撤销。`)))return;
  const is=cards.map(c=>IDX.byCard.get(c).i),keys=is.map(i=>'p'+i),GK=new Set([16,29,30,31,32]),BODY=new Set([34,35,36,37,38,39,40]);
  if(pr.form&&hasMeta('iml_form_v1'))keys.push('m:iml_form_v1');if(pr.heal&&hasMeta('iml_health_v1'))keys.push('m:iml_health_v1');if((pr.sat!=null||pr.trust!=null)&&hasMeta('iml_finance_v1'))keys.push('m:iml_finance_v1');
  change(`${cards.length} 名球员 套餐「${pr.name}」`,keys,()=>{
    is.forEach(i=>{const p=P(i),B=p._careerplan_base_parameters,li=p.level_info,gk=N(p.parameters[0])===0;
      if(li){if(pr.lv!=null){li.level=Math.max(1,LV('level',pr.lv));if(N(li.level_limit)<li.level)li.level_limit=li.level}if(pr.lvMax)li.level=Math.max(N(li.level),N(li.level_limit))}
      if(pr.age!=null)setAge(p,LV('age',pr.age));
      if(pr.attr!=null)ATTRS.forEach(([ix])=>{if(gk?!(GK.has(ix)||BODY.has(ix)):GK.has(ix))return;const cap=N((li||{}).level)>=2?120:255,v=pr.attr==='max'?cap:Math.max(1,Math.min(cap,Math.round(pr.attr)));p.parameters[ix]=v;if(Array.isArray(B))B[ix]=v});
      if(pr.ovr!=null)p._overall=LV('overall',pr.ovr);
      if(pr.ca!=null||pr.pa!=null||pr.fix){p._iml_ca=p._iml_ca||{};if(pr.ca!=null)p._iml_ca.ca=LV('ca',pr.ca);if(pr.pa!=null)p._iml_ca.pa=LV('pa',pr.pa)}
      if(p._iml_ca&&N(p._iml_ca.pa)<N(p._iml_ca.ca))p._iml_ca.pa=N(p._iml_ca.ca);
      if(li){if(N(li.level)>=2)ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])>120)p.parameters[ix]=120;if(Array.isArray(B)&&N(B[ix])>120)B[ix]=120});const cm=Math.max(0,2*N(li.level)-2);if(N(li.customize_point)>cm)li.customize_point=cm}
      if(pr.skills){const ks=Object.keys(SKN).filter(k=>gk?true:!k.startsWith('gk'));p._skills=[...new Set([...(p._skills||[]),...ks])];syncFlags(p,false)}});
    if(pr.form&&hasMeta('iml_form_v1')){const F=M('iml_form_v1');F.x=F.x||{};cards.forEach(c=>{F.x[c]=FORMV[pr.form]})}
    if(pr.heal&&hasMeta('iml_health_v1'))cards.forEach(c=>{const h=healthOf(c);if(h){h.fatigue=0;h.injury=null}});
    if((pr.sat!=null||pr.trust!=null)&&hasMeta('iml_finance_v1')){const R=(M('iml_finance_v1').relationships||{}).players||{};cards.forEach(c=>{const x=IDX.rel.get(c);if(x&&R[x.pid]){if(pr.sat!=null)R[x.pid].satisfaction=LV('sat',pr.sat);if(pr.trust!=null)R[x.pid].trust=LV('sat',pr.trust)}})}});
  buildIdx();render();toast(`已给 ${cards.length} 名球员套用「${pr.name}」，可 Ctrl+Z 撤销`)}
function vBatch(){
  const V=bVisible(),n=bSel.size,allVis=V.length&&V.every(x=>bSel.has(x.c.card));
  const grpOpt=(id,list)=>`<select id="${id}">${list.map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select>`;
  const skList=Object.keys(SKN).sort((a,b)=>skName(a).localeCompare(skName(b))).filter(k=>!bNq||nz(skName(k)+' '+(GAME_NAMES[k]||'')+' '+(IDN[k]||'')).includes(nz(bNq)));
  const asList=[];for(let id=1;id<=73;id++){if(AS_BAD.has(id))continue;asList.push(id)}
  const btn=(op,label,cls)=>`<button class="${cls||'pri'} sm" data-bop="${op}"${n?'':' disabled'}>${label}（${n}）</button>`;
  return `<div class="card"><h2>选择球员 <span class="r"><span class="tag ok" style="font-size:12.5px">已选 ${n} / ${IDX.cards.length}</span></span></h2>
  <div class="row"><input class="grow" id="bq" placeholder="搜索姓名 / 位置 / 卡号…" value="${esc(bq)}">
   <select id="bgrp"><option value="">全部位置</option>${Object.entries(BGROUP).map(([k,l])=>`<option value="${k}"${bgrp===k?' selected':''}>${l}</option>`).join('')}</select>
   <select id="bscope">${[['all','全部球员'],['xi','首发'],['bench','替补'],['res','预备/名单外']].map(([k,l])=>`<option value="${k}"${bscope===k?' selected':''}>${l}</option>`).join('')}</select></div>
  <div class="row" style="margin-top:10px"><button class="sm" data-bsel="vis">${allVis?'取消选择当前列表':'全选当前列表'}（${V.length}）</button><button class="sm" data-bsel="all">全选全部</button><button class="sm" data-bsel="inv">反选当前列表</button><button class="sm" data-bsel="none">清空</button>
   <span class="hint">按位置加选：</span>${Object.entries(BGROUP).map(([k,l])=>`<button class="sm" data-bselg="${k}">${l}</button>`).join('')}</div>
  <div class="tbl" style="margin-top:12px;max-height:46vh"><table><thead><tr><th style="width:34px"><input type="checkbox" data-bselall${allVis?' checked':''}></th><th>球员</th><th>位置</th><th class="n">OVR</th><th class="n">CA/PA</th><th class="n">年龄</th><th class="n">周薪</th><th class="n">合同</th><th>阵容</th></tr></thead><tbody>
  ${V.map(x=>`<tr><td><input type="checkbox" data-bpick="${esc(x.c.card)}"${bSel.has(x.c.card)?' checked':''}></td><td class="click" data-open="${esc(x.c.card)}" style="cursor:pointer"><span style="display:inline-flex;align-items:center;gap:8px">${thumbHTML(x.c.card,x.name,'sm')}${esc(x.name)}</span></td><td>${posChip(x.pos)}</td><td class="n">${x.ovr}</td><td class="n">${x.ca}/${x.pa}</td><td class="n">${x.age}</td><td class="n">${nf(x.wage)}</td><td class="n">${nf(x.until)}</td><td>${x.slot!=null&&x.slot<11?'<span class="tag ok">首发</span>':x.slot!=null&&x.slot<23?'<span class="tag">替补</span>':'<span class="tag vi">预备</span>'}</td></tr>`).join('')||'<tr><td colspan="9" class="hint">没有符合条件的球员</td></tr>'}</tbody></table></div></div>

  ${presetHTML(n)}
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,430px),1fr));gap:14px">
  <div class="card" style="margin:0"><h2>能力值 <span class="r hint">${limOn?'限制：1 级 ≤255，其他 ≤120':'<span style="color:var(--bad)">数值限制已关闭</span>'}</span></h2><div class="f2">
   <div><label>方式</label>${grpOpt('bAMode',[['set','设为'],['add','增加 / 减少'],['pct','按百分比缩放']])}</div>
   <div><label>数值（百分比模式填 110 表示 ×1.1）</label><input type="number" id="bAVal" value="90"></div>
   <div><label>范围</label><select id="bAScope"><option value="all">全部 26 项</option>${ATTR_GROUPS.map(([g])=>`<option value="g:${g}">${g}类</option>`).join('')}${ATTRS.map(([ix,nm])=>`<option value="i:${ix}">单项：${nm}</option>`).join('')}</select></div></div>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="bASync" checked> 同步移动成长基础值（保持“当前−基础”的差值不变）</label>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="bASkipGK" checked> 选“全部 26 项”时：外场球员不改 5 项门将能力，门将只改门将类与身体类</label>
   <div class="row" style="margin-top:12px">${btn('attr','应用到所选')}</div>
   <p class="hint" style="margin:10px 0 0;color:var(--warn)">实测：能力超过约 120 后游戏显示的综合能力会下降，200 以上显示个位数或 1。想提高显示请用右侧“显示拉满”。</p></div>

  <div class="card" style="margin:0;grid-column:1/-1;border-color:color-mix(in srgb,var(--ac) 40%,var(--line))"><h2>基础值 / 当前−基础 <span class="r hint">对应球员透视里的“基础”“当前−基础”两列</span></h2>
   <div class="cbatch" style="margin:0">
    <div class="row"><span class="cbl">范围</span><select id="bcScope"><option value="all">全部 26 项</option>${ATTR_GROUPS.map(([g])=>`<option value="${g}">${g}类</option>`).join('')}${ATTRS.map(([ix,nm])=>`<option value="i:${ix}">单项：${nm}</option>`).join('')}</select><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="bcSkipGK" checked> 外场球员跳过门将 5 项、门将只改门将类与身体类（范围为全部时）</label></div>
    <div class="row"><span class="cbl">基础值</span><select id="bcBMode"><option value="set">设为</option><option value="add">增减</option></select><input type="number" id="bcBVal" value="100" style="width:90px"><select id="bcBKeep"><option value="cur">当前值不变（差值随之变化）</option><option value="diff">差值不变（当前值一起移动）</option></select>${btn('cbbase','应用到所选')}</div>
    <div class="row"><span class="cbl">当前−基础</span><select id="bcDMode"><option value="set">设为</option><option value="add">增减</option></select><input type="number" id="bcDVal" value="0" style="width:90px"><span class="hint">当前值 = 基础值 + 差值</span>${btn('cbdiff','应用到所选')}</div>
    <div class="row"><span class="cbl">快捷</span>${btn('cbzero','差值清零（当前 = 基础）','')}${btn('cbb2c','基础 = 当前（差值清零）','')}</div>
    <p class="hint" style="margin:0">${limOn?'数值会按限制表自动拉回范围（1 级球员能力 ≤255，其他 ≤120）。':'数值限制已关闭。'}没有成长基础数组的球员会被跳过。</p></div></div>

  <div class="card" style="margin:0"><h2>核心数值 <span class="r hint">留空 = 不修改</span></h2><div class="f2">
   <div><label>存档 OVR</label><input type="number" id="bOvr" placeholder="不改"></div><div><label>CA</label><input type="number" id="bCa" placeholder="不改"></div><div><label>PA</label><input type="number" id="bPa" placeholder="不改"></div>
   <div><label>剩余成长点（应 ≤ 2×等级−2）</label><input type="number" id="bCp" placeholder="不改"></div>
   <div><label>等级</label><input type="number" id="bLv" min="1" placeholder="不改"></div><div><label>等级上限</label><input type="number" id="bLvLim" min="1" placeholder="不改"></div></div>
   <p class="hint" style="margin:8px 0 0">等级填多少，等级上限低于它时会自动提到同样的值；等级上限填得比当前等级低时，等级会一起降下来。</p>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="bLvCap" checked> 等级变成 2 级及以上时，把高于 120 的能力（当前值和基础值）压到 120，避免显示掉成 1</label>
   <p class="hint" style="margin:8px 0 0;color:var(--warn)">注意：剩余成长点超过 2×等级−2 时游戏内能力可能显示为 1，一般保持 0 即可。</p>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="bLvMax"> 等级提升到各自等级上限</label>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="bPaFix" checked> 保证 PA 不低于 CA</label>
   <div class="row" style="margin-top:12px">${btn('core','应用到所选')}</div>
   <div class="row" style="margin-top:12px;padding-top:12px;border-top:1px dashed var(--line)"><label class="hint">显示拉满：OVR=</label><input type="number" id="bMaxOvr" value="255" style="width:90px"><span class="hint">，26 项能力提到 120（原本更高的不动）</span>${btn('maxovr','一键应用','vi')}</div>
   <p class="hint" style="margin:6px 0 0">实测：OVR 255 + 能力 120 显示 263；OVR 999 显示约 1000。</p></div>

  <div class="card" style="margin:0"><h2>合同 · 年龄 · 身体 <span class="r hint">留空 = 不修改</span></h2><div class="f2">
   <div><label>周薪（千欧）</label><input type="number" id="bWage" placeholder="不改"></div><div><label>合同剩余（年，0–10）</label><input type="number" id="bUntil" placeholder="不改"></div>
   <div><label>年龄（16–45，按 #46 编码换算）</label><input type="number" id="bAge" placeholder="不改"></div><div><label>身高 cm</label><input type="number" id="bH" placeholder="不改"></div><div><label>体重 kg</label><input type="number" id="bW" placeholder="不改"></div></div>
   <div class="row" style="margin-top:12px">${btn('contract','应用到所选')}</div></div>

  <div class="card" style="margin:0"><h2>状态 · 体能 · 心态</h2><div class="f2">
   <div><label>比赛状态</label><select id="bForm"><option value="">不改</option>${Object.keys(FORMV).map(g=>`<option value="${g}">${g}</option>`).join('')}</select></div>
   <div><label>满意度（0–100）</label><input type="number" id="bSat" placeholder="不改"></div><div><label>信任（0–100）</label><input type="number" id="bTrust" placeholder="不改"></div></div>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="bHeal" checked> 治愈伤病并清空疲劳</label>
   <div class="row" style="margin-top:12px">${btn('state','应用到所选')}</div></div>

  <div class="card" style="margin:0"><h2>位置熟练度</h2>
   <p class="hint" style="margin-top:0">勾选要设置的位置，统一设为所选等级；主位置始终保持 2。</p>
   <div class="row">${POS.map(ps=>`<label class="chip" style="display:inline-flex;gap:5px;align-items:center;cursor:pointer"><input type="checkbox" data-bpos="${ps}">${ps}</label>`).join('')}</div>
   <div class="row" style="margin-top:10px"><select id="bPosLv"><option value="2">设为 2（熟练）</option><option value="1">设为 1（一般）</option><option value="0">设为 0（清除）</option></select>${btn('pos','应用到所选')}<button class="sm" data-bop="posmain"${n?'':' disabled'}>只修正主位置为 2（${n}）</button></div></div>

  <div class="card" style="margin:0"><h2>固有技能 <span class="r hint">已选 ${bNative.size} 项</span></h2>
   <div class="row"><input class="grow" id="bNq" placeholder="搜索技能…" value="${esc(bNq)}"><button class="sm" data-bnat="all">全选列表</button><button class="sm" data-bnat="none">清空</button></div>
   <div style="max-height:200px;overflow:auto;margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">${skList.map(k=>`<button class="sm${bNative.has(k)?' pri':''}" data-bnk="${esc(k)}">${esc(skName(k))}</button>`).join('')}</div>
   <div class="row" style="margin-top:10px"><select id="bNMode"><option value="add">添加到现有技能</option><option value="replace">替换为所选技能</option><option value="remove">从球员身上移除所选</option></select>${btn('native','应用到所选')}</div>
   <p class="hint" style="margin-bottom:0">修改后会自动同步 parameters 里的技能标志位（沿用原修改器的标志位映射）。</p></div>

  <div class="card" style="margin:0"><h2>附加技能 <span class="r hint">按点选顺序写入，最多 5 项</span></h2>
   <div style="max-height:200px;overflow:auto;display:flex;flex-wrap:wrap;gap:6px">${asList.map(id=>{const o=bAddl.indexOf(id);return `<button class="sm${o>=0?' pri':''}" data-bas="${id}">${o>=0?(o+1)+'· ':''}${esc(skillIdName(id))}</button>`}).join('')}</div>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="bAsReplace"> 替换模式：先清空原有附加技能</label>
   <div class="row" style="margin-top:10px">${btn('addl','应用到所选')}<button class="sm" data-bas-clear>清空选择</button></div></div>

  <div class="card" style="margin:0;border-color:#5a2a33"><h2>删除球员</h2><p class="hint" style="margin-top:0">从存档删除所选球员，同时清理阵容名单、站位、健康、关系与世界数据中的引用。保存前可撤销。</p>${btn('delete','删除所选球员','danger')}<button type="button" class="sm" id="ml73KeepSquadInline" style="margin-left:8px;border-color:#5a2a33;color:#ffb3b3">仅保留大名单球员</button></div>
  </div>`;
}
function bNum(id){const v=($('#'+id)||{}).value;return v===''||v==null?null:Number(v)}
async function batchOp(op){
  const cards=[...bSel].filter(c=>IDX.byCard.has(c));if(!cards.length)return toast('请先选择球员',true);
  const is=cards.map(c=>IDX.byCard.get(c).i),keys=is.map(i=>'p'+i),nm=cards.length+' 名球员';
  if(op==='attr'){const mode=$('#bAMode').value,val=Number($('#bAVal').value),sc=$('#bAScope').value,sync=$('#bASync').checked,skip=$('#bASkipGK').checked;if(!Number.isFinite(val))return toast('请输入数值',true);
    let list=sc==='all'?ATTRS.map(x=>x[0]):sc.startsWith('g:')?ATTR_GROUPS.find(g=>g[0]===sc.slice(2))[1].map(x=>x[0]):[+sc.slice(2)];const GK=new Set([16,29,30,31,32]);
    change(`${nm} 能力${mode==='set'?'设为':mode==='add'?'增加':'缩放'} ${val}`,keys,()=>is.forEach(i=>{const p=P(i),gk=N(p.parameters[0])===0;let L=list;
      if(sc==='all'&&skip)L=gk?list.filter(ix=>GK.has(ix)||[34,35,36,37,38,39,40].includes(ix)):list.filter(ix=>!GK.has(ix));
      const B=p._careerplan_base_parameters;for(const ix of L){const old=N(p.parameters[ix]);let nv=mode==='set'?val:mode==='add'?old+val:old*val/100;nv=LA(p,nv);p.parameters[ix]=nv;if(sync&&Array.isArray(B))B[ix]=LA(p,N(B[ix])+nv-old)}}));
  }
  if(/^cb(base|diff|zero|b2c)$/.test(op)){const kind=op.slice(2),sc=$('#bcScope').value,skip=$('#bcSkipGK').checked,GK=new Set([16,29,30,31,32]),BODY=new Set([34,35,36,37,38,39,40]);
    const base=sc==='all'?ATTRS.map(x=>x[0]):sc.startsWith('i:')?[+sc.slice(2)]:ATTR_GROUPS.find(g=>g[0]===sc)[1].map(x=>x[0]);
    const bm=$('#bcBMode').value,bv=Math.round(Number($('#bcBVal').value)||0),keep=$('#bcBKeep').value,dm=$('#bcDMode').value,dv=Math.round(Number($('#bcDVal').value)||0);
    const label={base:`基础值${bm==='set'?'设为':'增减'} ${bv}`,diff:`当前−基础${dm==='set'?'设为':'增减'} ${dv}`,zero:'差值清零',b2c:'基础值=当前值'}[kind];let skipped=0;
    change(`${nm} ${sc==='all'?'全部':sc.startsWith('i:')?ATTR_NAME[+sc.slice(2)]:sc+'类'} ${label}`,keys,()=>is.forEach(i=>{const p=P(i),B=p._careerplan_base_parameters;if(!Array.isArray(B)){skipped++;return}
      const gk=N(p.parameters[0])===0;const list=sc==='all'&&skip?base.filter(ix=>gk?(GK.has(ix)||BODY.has(ix)):!GK.has(ix)):base;
      for(const ix of list){const b0=N(B[ix]),c0=N(p.parameters[ix]),d0=c0-b0;
        if(kind==='base'){const nb=LA(p,bm==='set'?bv:b0+bv);B[ix]=nb;if(keep==='diff')p.parameters[ix]=LA(p,nb+d0)}
        else if(kind==='diff')p.parameters[ix]=LA(p,b0+(dm==='set'?dv:d0+dv));
        else if(kind==='zero')p.parameters[ix]=LA(p,b0);
        else B[ix]=c0}}));
    render();return toast(`已对 ${cards.length-skipped} 名球员执行「${label}」${skipped?`，跳过 ${skipped} 名（无成长基础数组）`:''}，可 Ctrl+Z 撤销`)}
  if(op==='maxovr'){const ov=LV('overall',bNum('bMaxOvr')??255);change(`${nm} 显示拉满 OVR=${ov}`,keys,()=>is.forEach(i=>{const p=P(i),B=p._careerplan_base_parameters;p._overall=ov;const t=Math.min(120,attrMax(p));ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])<t)p.parameters[ix]=t;if(Array.isArray(B)&&N(B[ix])<t)B[ix]=t})}))}
  if(op==='messi'){if(!(await confirmDlg(`把 ${nm} 设为梅西 255 模板：26 项能力=255、OVR=255、CA=PA=255，并同步成长基础值？`)))return;
    change(`${nm} 梅西 255 模板`,keys,()=>is.forEach(i=>{const p=P(i);ATTRS.forEach(([ix])=>setBoth(p,ix,255));p._overall=255;p._iml_ca=Object.assign({},p._iml_ca||{},{ca:255,pa:255})}))}
  if(op==='core'){const ovr=bNum('bOvr'),ca=bNum('bCa'),pa=bNum('bPa'),cp=bNum('bCp'),lv=$('#bLvMax').checked,fix=$('#bPaFix').checked,lvS=bNum('bLv'),lvL=bNum('bLvLim'),lvCap=$('#bLvCap').checked;if([ovr,ca,pa,cp,lvS,lvL].every(v=>v==null)&&!lv)return toast('没有填写要修改的项目',true);
    change(`${nm} 核心数值`,keys,()=>is.forEach(i=>{const p=P(i);if(ovr!=null)p._overall=LV('overall',ovr);p._iml_ca=p._iml_ca||{};if(ca!=null)p._iml_ca.ca=LV('ca',ca);if(pa!=null)p._iml_ca.pa=LV('pa',pa);if(limOn&&N(p._iml_ca.pa)<N(p._iml_ca.ca))p._iml_ca.pa=N(p._iml_ca.ca);if(fix&&N(p._iml_ca.pa)<N(p._iml_ca.ca))p._iml_ca.pa=N(p._iml_ca.ca);
      const li=p.level_info;if(li){if(lvL!=null){li.level_limit=Math.max(1,LV('level',lvL));if(N(li.level)>li.level_limit)li.level=li.level_limit}
        if(lvS!=null){li.level=Math.max(1,LV('level',lvS));if(N(li.level_limit)<li.level)li.level_limit=li.level}
        if(lv)li.level=N(li.level_limit);if(cp!=null)li.customize_point=LCP(p,cp);
        if(limOn&&N(li.customize_point)>cpMax(p))li.customize_point=cpMax(p);
        if(lvCap&&N(li.level)>=2){const B=p._careerplan_base_parameters;ATTRS.forEach(([ix])=>{if(N(p.parameters[ix])>120)p.parameters[ix]=120;if(Array.isArray(B)&&N(B[ix])>120)B[ix]=120})}}}))}
  if(op==='contract'){const wage=bNum('bWage'),until=bNum('bUntil'),age=bNum('bAge'),h=bNum('bH'),w=bNum('bW');if([wage,until,age,h,w].every(v=>v==null))return toast('没有填写要修改的项目',true);
    change(`${nm} 合同/年龄/身体`,keys,()=>is.forEach(i=>{const p=P(i),c=p._iml_contract=p._iml_contract||{};if(wage!=null)c.wage=LV('wage',wage);if(until!=null)c.until=LV('until',until);if(age!=null)setAge(p,LV('age',age));if(h!=null)setBoth(p,47,LV('height',h));if(w!=null)setBoth(p,48,LV('weight',w))}))}
  if(op==='state'){const g=$('#bForm').value,sat=bNum('bSat'),tr=bNum('bTrust'),heal=$('#bHeal').checked;const ks=[];if(g)ks.push('m:iml_form_v1');if(heal&&hasMeta('iml_health_v1'))ks.push('m:iml_health_v1');if((sat!=null||tr!=null)&&hasMeta('iml_finance_v1'))ks.push('m:iml_finance_v1');if(!ks.length)return toast('没有要修改的项目',true);
    change(`${nm} 状态/体能/心态`,ks,()=>{if(g){const F=M('iml_form_v1');F.x=F.x||{};cards.forEach(c=>{F.x[c]=FORMV[g]})}if(heal)cards.forEach(c=>{const h=healthOf(c);if(h){h.fatigue=0;h.injury=null}else{const H=M('iml_health_v1').cards;if(H)H[c]={fatigue:0,injury:null}}});
      if(sat!=null||tr!=null){const R=M('iml_finance_v1').relationships.players;cards.forEach(c=>{const x=IDX.rel.get(c);if(x&&R[x.pid]){if(sat!=null)R[x.pid].satisfaction=LV('sat',sat);if(tr!=null)R[x.pid].trust=LV('sat',tr)}})}});buildIdx()}
  if(op==='pos'){const ps=$$('[data-bpos]:checked').map(x=>x.dataset.bpos),lv=+$('#bPosLv').value;if(!ps.length)return toast('请勾选位置',true);
    change(`${nm} 位置熟练度 ${ps.join('/')}=${lv}`,keys,()=>is.forEach(i=>{const p=P(i),mp=posOf(p);ps.forEach(x=>{if(x!==mp)setBoth(p,PFI[x],lv)});setBoth(p,PFI[mp],2)}))}
  if(op==='posmain')change(`${nm} 主位置熟练度=2`,keys,()=>is.forEach(i=>{const p=P(i);setBoth(p,PFI[posOf(p)],2)}));
  if(op==='native'){const mode=$('#bNMode').value,ks=[...bNative];if(!ks.length&&mode!=='replace')return toast('请先点选技能',true);
    change(`${nm} 固有技能${mode==='add'?'添加':mode==='replace'?'替换':'移除'} ${ks.length} 项`,keys,()=>is.forEach(i=>{const p=P(i),old=p._skills||[];p._skills=mode==='add'?[...new Set([...old,...ks])]:mode==='replace'?ks.slice():old.filter(k=>!bNative.has(k));syncFlags(p,mode!=='add')}))}
  if(op==='addl'){const rep=$('#bAsReplace').checked;if(!bAddl.length&&!rep)return toast('请先点选附加技能',true);let full=0;
    change(`${nm} 附加技能${rep?'替换':'添加'}`,keys,()=>is.forEach(i=>{const p=P(i),a=(p.additional_skill_id||[]).slice();while(a.length<5)a.push(0);if(rep)for(let k=0;k<5;k++)a[k]=0;
      for(const id of bAddl){if(a.slice(0,5).map(N).includes(id))continue;const s=a.slice(0,5).findIndex(x=>!N(x));if(s<0){full++;break}a[s]=id}const orig=p.additional_skill_id||[];p.additional_skill_id=a.slice(0,5).some(N)||orig.length?a:[]}));if(full)toast(`${full} 名球员槽位已满，部分技能未写入（可勾选替换模式）`,true)}
  if(op==='delete'){const names=cards.slice(0,10).map(c=>nameOf(IDX.byCard.get(c).i)).join('、')+(cards.length>10?' 等':'');if(!(await confirmDlg(`确定删除 ${cards.length} 名球员？\n\n${names}\n\n会同时清理阵容、站位、健康、关系与世界数据里的引用。保存前可用 Ctrl+Z 撤销。`)))return;const n=removePlayers(cards);render();return toast(`已删除 ${n} 名球员`)}
  render();if(op!=='addl')toast('已应用到 '+nm+'，可 Ctrl+Z 撤销');
}

/* ================= 视图：批量添加球员（多站） ================= */

function addAttr(r,ix){const v=(r.attrs||{})[ix];return v==null?null:N(v)}
function addKey6(r){const gk=POS[r.pos]==='GK'||r.pos===0;const avg=ix=>{const a=ix.map(i=>addAttr(r,i)).filter(v=>v!=null);return a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):'—'};
  return gk?[['意识',avg([16])],['接球',avg([29])],['扑救',avg([30])],['反应',avg([31])],['覆盖',avg([32])],['速度',avg([34,38])]]
  :[['速度',avg([34,38])],['射门',avg([20,37])],['传球',avg([21,22])],['盘带',avg([17,18,19])],['防守',avg([15,24,26])],['身体',avg([35,36,40])]]}
function addImgHTML(r,cls){const ini=esc(String(r.name||'?').split(/[\s·.]+/).filter(Boolean).map(w=>[...w][0]).join('').slice(0,2));return `<span>${ini}</span><img src="${esc(r.img||cardImgUrl(r.card))}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">`}
function addCardsHTML(have){
  const tiles=addRecs.map((r,k)=>{if(!r.ok)return '';const h=have.has(r.card),t=r.type||cardTypeOf(r.card);
    return `<div class="acard${h?' have':r.sel?'':' off'}"><button class="aimg" data-addopen="${k}" title="查看完整数据">${addImgHTML(r)}<span class="aovr">${esc(r.ovr??'—')}<small>${esc(POS[r.pos]||r.pos||'')}</small></span></button>
    <input class="asel" type="checkbox" data-addsel="${k}"${r.sel&&!h?' checked':''}${h?' disabled':''} title="添加这名球员">
    <div class="abody"><div class="aname" title="${esc(r.name)}">${esc(r.name||'#'+r.card)}</div>
    <div class="row" style="gap:4px;flex-wrap:wrap">${typeTag(t)}${r.nat?`<span class="tag">${natLabelZ(r.nat)}</span>`:'<span class="tag warn">国籍缺</span>'}${h?'<span class="tag">已在存档</span>':''}</div>
    <div class="astat">${addKey6(r).map(([a,v])=>`<span>${a}<b>${v}</b></span>`).join('')}</div>
    <div class="hint" style="font-size:11px">能力 ${Object.keys(r.attrs||{}).length}/26 · 技能 ${(r.skills||[]).length}${r.h?` · ${esc(r.h)}cm`:''}</div></div></div>`}).join('');
  const fails=addRecs.filter(r=>!r.ok);
  return `<div class="acgrid">${tiles}</div>${fails.length?`<div class="hint" style="margin-top:10px;color:var(--bad)">读取失败 ${fails.length} 条：${fails.map(r=>esc(r.src)+'（'+esc(r.err)+'）').join('；')}</div>`:''}${addDetailHTML()}`}
function addDetailHTML(){const r=addRecs[addOpen];if(!r||!r.ok)return '';const t=r.type||cardTypeOf(r.card);
  return `<div class="card" style="margin:14px 0 0;border-color:var(--ac)"><h2>${esc(r.name||'#'+r.card)} <span class="r"><button class="sm" data-addopen="-1">收起</button></span></h2>
  <div class="adet"><div class="aimg">${addImgHTML(r)}</div><div style="display:flex;flex-direction:column;gap:10px;min-width:0">
   <div class="row" style="gap:6px">${posChip(POS[r.pos])}${typeTag(t)}<span class="chip">OVR <b>${esc(r.ovr??'—')}</b></span><span class="chip">${r.nat?natLabelZ(r.nat):'国籍未知'}</span>${r.h?`<span class="chip">${esc(r.h)} cm / ${esc(r.w||'—')} kg</span>`:''}<span class="chip mono">#${esc(r.card)}</span></div>
   <div class="hint">风格：${r.ps1||r.ps2?esc((PS1[r.ps1]||'')+(r.ps2?' / '+(PS2[r.ps2]||r.ps2):'')):'未读到'} · 来源：${esc(String(r.src||'').slice(0,80))}</div>
   ${ATTR_GROUPS.map(([g,list])=>`<div><div style="font-weight:700;margin-bottom:4px">${g}</div><div class="agrp">${list.map(([ix,nm])=>{const v=addAttr(r,ix);return `<div><span>${nm}</span><b style="color:${v==null?'var(--mut)':v>=90?'#3ecf8e':v>=80?'#ffd166':'inherit'}">${v??'—'}</b></div>`}).join('')}</div></div>`).join('')}
   <div><div style="font-weight:700;margin-bottom:4px">技能（${(r.skills||[]).length}）</div><div class="row" style="gap:4px;flex-wrap:wrap">${(r.skills||[]).map(k=>`<span class="tag">${esc(SKN[k]||k)}</span>`).join('')||'<span class="hint">没有读到技能</span>'}</div></div>
  </div></div></div>`}


/* ================= eFootBase 在线搜索（只在用户点击搜索时请求一次，不缓存整库） ================= */
let efbQ='',efbPage=1,efbRes=[],efbBusy=false,efbMsg='',efbMore=false;
const EFB_ATTR={14:['offensive_awareness','attacking_awareness'],15:['defensive_awareness'],16:['gk_awareness','goalkeeping'],17:['dribbling'],18:['ball_control'],19:['tight_possession'],20:['finishing'],21:['low_pass'],22:['lofted_pass'],23:['heading','header'],24:['tackling','tackle'],25:['aggression'],26:['defensive_engagement'],27:['set_piece_taking','place_kicking'],28:['curl','curve'],29:['gk_catching'],30:['gk_parrying','gk_clearing'],31:['gk_reflexes'],32:['gk_reach'],34:['speed'],35:['physical_contact'],36:['balance'],37:['kicking_power'],38:['acceleration'],39:['jumping','jump'],40:['stamina']};
const efbSkill=(()=>{let M=null;return raw=>{if(!M){M={};for(const k in SKN){const a=[nz(k),nz(SKN[k])];a.forEach(x=>{M[x]=k;M[x.replace(/s$/,'')]=k;M[x.replace(/skill$/,'')]=k})}}const x=nz(raw);return M[x]||M[x.replace(/s$/,'')]||M[x+'s']||M[x+'skill']||null}})();
function efbType(d){const f=String(d.featured||'');for(const [re,t] of [[/big\s*time/i,'Big Time'],[/show\s*time/i,'Show Time'],[/epic/i,'Epic'],[/highlight/i,'Highlight'],[/potw|trending|player of the week/i,'Trending'],[/legend/i,'Legend']])if(re.test(f))return t;return guessType(String(d.id))||(f?f.split(/\s+/).slice(0,2).join(' '):'')}
function efbRecord(d){const card=String(d.id);if(!/^\d{4,16}$/.test(card))throw Error('卡号无效');const pos=N(d.pos);if(!(pos>=0&&pos<POS.length))throw Error('位置无效');
  const attrs={};for(const ix in EFB_ATTR){const k=EFB_ATTR[ix].find(k=>Number.isFinite(+d[k])&&d[k]!==null);if(k!=null)attrs[ix]=+d[k]}
  const skills=[],seen=new Set();for(const k in d){if(/^s_/.test(k)&&+d[k]>0){const sk=efbSkill(k.slice(2));if(sk&&!seen.has(sk)){seen.add(sk);skills.push(sk)}}}
  const posLv={};POS.forEach(p=>{const v=+d[p.toLowerCase()];if(v===1||v===2)posLv[p]=v});
  const img=(d.card_images&&(d.card_images.dynamic||d.card_images.transparent))||autoImg(card);
  return {card,name:String(d.name_zh||d.name||'').trim()||('#'+card),nameEn:d.name,pos,attrs,nat:NATEN[nz(d.nationality||'')]||null,natText:d.nationality,h:d.height,w:d.weight,ovr:d.overall_rating,ovrMax:d.overall_at_max_level,maxLv:d.max_level,type:efbType(d),img,skills,skillCount:skills.length,ps1:(+d.playing_style in PS1)?+d.playing_style:0,ps2:(+d.playing_style_2&&(+d.playing_style_2 in PS2))?+d.playing_style_2:((+d.playing_style&&(+d.playing_style in PS2))?+d.playing_style:0),posLv,team:d.team_name,src:'eFootBase 搜索'}}
async function efbSearch(page){const q=(($('#efbQ')||{}).value||'').trim();if(!q)return toast('请输入球员名字',true);efbQ=q;efbPage=page||1;efbBusy=true;efbMsg='正在搜索…';if(efbPage===1)efbRes=[];render();
  const url='https://efootbase.com/api/players/search?limit=24&page='+efbPage+'&q='+encodeURIComponent(q);
  try{const j=JSON.parse(await fetchText(url,true));const arr=Array.isArray(j)?j:(j.data||j.players||j.results||[]);let bad=0;
    for(const d of arr){try{const r=efbRecord(d);if(!efbRes.some(x=>x.card===r.card))efbRes.push(r)}catch(e){bad++}}
    efbMore=arr.length>=24;efbMsg=`找到 ${efbRes.length} 张卡${bad?`（${bad} 张数据不完整已跳过）`:''}${efbMore?'，还有更多':''}`}
  catch(e){efbMsg='搜索失败：'+(e.message||e)+(/401|403/.test(String(e.message||e))?'。eFootBase 不允许其他网页直接调用它的搜索，请改用下方说明的方法。':'。可能是网络问题，稍后再试或改用下方粘贴的方式。')}
  efbBusy=false;render()}
function efbAdd(list){let n=0;for(const r of list){if(addRecs.some(x=>x.ok&&x.card===r.card))continue;addRecs.push(Object.assign({ok:true,sel:true},r));n++}addView='card';render();toast(n?`已加入预览 ${n} 张卡，在下方「预览」里勾选后添加`:'这些卡已经在预览里了')}
function efbHTML(){const have=S?new Set(S.tables.gameplayers.rows.map(r=>K(r[0]))):new Set(),inPrev=new Set(addRecs.filter(r=>r.ok).map(r=>r.card));
  return `<div class="card"><h2>在线搜索 eFootBase <span class="r hint">只在点搜索时查询，数据实时读取，不存进修改器</span></h2>
  <p class="hint" style="margin:0 0 8px">如果搜索提示 401/403（网站不让其他网页直接调用）：在 eFootBase 网站上正常搜索，用下方「73ML 收集球员链接」书签复制结果页的链接粘过来；或者在开发者工具 Network 里把搜索接口返回的 JSON 整段复制，直接粘到下面的框里，同样能读出全部能力和技能。</p>
  <div class="row" style="gap:8px"><input id="efbQ" placeholder="输入球员名字（中/英/日都行），例如 messi、梅西" value="${esc(efbQ)}" style="flex:1;min-width:200px"><button class="pri" data-add="efb"${efbBusy?' disabled':''}>搜索</button>${efbRes.length?`<button data-add="efball">全部加入预览（${efbRes.filter(r=>!have.has(r.card)&&!inPrev.has(r.card)).length}）</button>`:''}<span class="hint">${esc(efbMsg)}</span></div>
  ${efbRes.length?`<div class="acgrid" style="margin-top:12px">${efbRes.map((r,k)=>{const h=have.has(r.card),p=inPrev.has(r.card);
    return `<div class="acard${h?' have':''}"><div class="aimg" style="cursor:default">${addImgHTML(r)}<span class="aovr">${esc(r.ovr??'—')}<small>${esc(POS[r.pos]||'')}</small></span></div>
    <div class="abody"><div class="aname" title="${esc(r.nameEn||r.name)}">${esc(r.name)}</div>
    <div class="row" style="gap:4px;flex-wrap:wrap">${typeTag(r.type)}<span class="tag">${r.nat?natLabelZ(r.nat):esc(r.natText||'国籍?')}</span>${r.ovrMax?`<span class="tag">满级 ${esc(r.ovrMax)}</span>`:''}</div>
    <div class="astat">${addKey6(r).map(([a,v])=>`<span>${a}<b>${v}</b></span>`).join('')}</div>
    <div class="hint" style="font-size:11px">${esc(r.team||'')} · 技能 ${r.skills.length} · #${esc(r.card)}</div>
    ${h?'<span class="tag">已在存档</span>':p?'<span class="tag ok">已在预览</span>':`<button class="sm pri" data-efbadd="${k}">加入预览</button>`}</div></div>`}).join('')}</div>
  ${efbMore?`<div class="row" style="margin-top:10px"><button data-add="efbmore"${efbBusy?' disabled':''}>加载更多</button></div>`:''}`:''}</div>`}


const SITES=[['efb','eFootBase','https://efootbase.com/zh-CN/players','数据最全，有中文名，卡图清晰'],['pesdata','PESDATA','https://pesdata.net/player/list','中文站，可按卡片类型、联赛、球队筛选'],['pts','PlayToStar','https://playtostar.com/efootball/','修改器按卡号读取数据就是走它']];
let siteTab='';
function siteHTML(){const cur=SITES.find(x=>x[0]===siteTab);
  return `<div class="card"><h2>球员数据网站 <span class="r hint">在修改器里直接打开网站，找到球员后把链接粘到下面</span></h2>
  <div class="row" style="gap:8px;flex-wrap:wrap">${SITES.map(([k,n])=>`<button class="${siteTab===k?'pri':''}" data-sitetab="${k}">${n}</button>`).join('')}${cur?`<button class="sm" data-sitetab="">收起网页</button><button class="sm" data-site="${cur[0]}">在新窗口打开 ↗</button>`:''}<span class="hint">${cur?esc(cur[3]):'点一个网站，在这里直接浏览和搜索'}</span></div>
  ${cur?`<iframe src="${esc(cur[2])}" style="width:100%;height:72vh;margin-top:12px;border:1px solid var(--line2);border-radius:12px;background:#fff" referrerpolicy="no-referrer-when-downgrade" allow="clipboard-write"></iframe>
  <p class="hint" style="margin:8px 0 0;line-height:1.7">找到球员后：在球员卡上<b>右键 →「复制链接地址」</b>，粘到下面的「批量添加」框里（一行一个），再点「读取并预览」。<br>如果这里一片空白或提示「拒绝连接」，说明这个网站不允许被嵌入，请点「在新窗口打开」，在那边用「73ML 收集球员链接」书签一次复制整页链接。</p>`:''}</div>`}

const ADD_BM='javascript:'+encodeURIComponent("(function(){var re=/(pesdata\\.net\\/player\\/detail\\/|efootbase\\.com\\/(?:[a-z-]+\\/)?players\\/\\d+\\/|pesdb\\.net\\/efootball\\/players\\/[\\w-]*?-?|playtostar\\.com\\/(?:[\\w-]+\\/)*player\\/)(\\d{4,16}|[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12})/i,s={},o=[];[].forEach.call(document.querySelectorAll('a[href]'),function(a){var m=a.href.match(re);if(m&&!s[m[2]]){s[m[2]]=1;o.push(a.href.split('#')[0])}});if(!o.length){alert('这一页没找到球员链接');return}var t=o.join('\\n');function done(){alert('已复制 '+o.length+' 条球员链接，回到 X-Ray 粘贴到批量添加框（可多页追加）')}if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(t).then(done,function(){prompt('复制下面的内容',t)});else prompt('复制下面的内容',t)})()");
let addRecs=[],addLog=[],addBusy=false,addHalt=false,addRaw='',addView='card',addOpen=-1;
const CLASSIC=[["皇马","银河战舰 2002-03",[["Iker Casillas","iker-casillas-87962272400212"],["Roberto Carlos","roberto-carlos-89073595321804"],["Claude Makelele","claude-makelele-89064200084194"],["Luis Figo","luis-figo-87963614711221"],["Guti","guti-87962272534031"],["Raul","raul-89065542187382"],["Steve McManaman","steve-mcmanaman-88039850246968"],["Fernando Morientes","fernando-morientes-87962272533946"],["David Beckham","david-beckham-89060441984433"]],["Michel Salgado","Fernando Hierro","Ivan Helguera","Zinedine Zidane","Ronaldo","Santiago Solari"]],["皇马","欧冠三连冠 2016-18",[["Keylor Navas","keylor-navas-105561706240865"],["Dani Carvajal","dani-carvajal-106764297101321"],["Sergio Ramos","sergio-ramos-70374381329569"],["Raphael Varane","raphael-varane-88039850289220"],["Marcelo","marcelo-88041997764700"],["Casemiro","casemiro-89131308852909"],["Luka Modric","luka-modric-70377334146354"],["Toni Kroos","toni-kroos-70380555374498"],["Isco","isco-106753559668284"],["Gareth Bale","gareth-bale-89133724764840"],["Karim Benzema","karim-benzema-89061515600624"],["Cristiano Ronaldo","cristiano-ronaldo-89135066911146"],["Marco Asensio","marco-asensio-106757049390076"],["Lucas Vazquez","lucas-vazquez-105590428898288"],["Pepe","pepe-88038776513453"]],[]],["皇马","双冠王 2023-24",[["Thibaut Courtois","thibaut-courtois-70377334156639"],["Dani Carvajal","dani-carvajal-106764297101321"],["Antonio Rudiger","antonio-rudiger-70373844556005"],["Nacho","nacho-105578349242234"],["Ferland Mendy","ferland-mendy-105556874470769"],["Aurelien Tchouameni","aurelien-tchouameni-70376528925670"],["Federico Valverde","federico-valverde-70379213274359"],["Toni Kroos","toni-kroos-70380555374498"],["Luka Modric","luka-modric-70377334146354"],["Eduardo Camavinga","eduardo-camavinga-70379213288526"],["Jude Bellingham","jude-bellingham-89138556700485"],["Vinicius Junior","vinicius-junior-70373307697463"],["Rodrygo","rodrygo-70379213279425"],["Brahim Diaz","brahim-diaz-106749533208454"],["Joselu","joselu-105590428903956"]],[]],["皇马","2026-27 现役",[["Thibaut Courtois","thibaut-courtois-70377334156639"],["Andriy Lunin","andriy-lunin-105719814807796"],["Kylian Mbappé","kylian-mbappe-89068226588798"],["Vinícius Júnior","vinicius-junior-70373307697463"],["Jude Bellingham","jude-bellingham-89138556700485"],["Federico Valverde","federico-valverde-70379213274359"],["Antonio Rüdiger","antonio-rudiger-70373844556005"],["Aurélien Tchouaméni","aurelien-tchouameni-70376528925670"],["Marc Cucurella","marc-cucurella-106763223418719"],["Rodrygo","rodrygo-118977"],["Éder Militão","eder-militao-70379213273973"],["T. Alexander-Arnold","t-alexander-arnold-369436712352509"],["Bernardo Silva","bernardo-silva-70377065781026"],["Dean Huijsen","dean-huijsen-106766981558114"],["Arda Güler","arda-guler-106737990510858"],["Ibrahima Konaté","ibrahima-konate-106758928449823"],["Yan Diomande","yan-diomande-106815299956712"],["Álvaro Carreras","alvaro-carreras-105785044655466"]],[]],["巴萨","梦一队 1991-94",[["Albert Ferrer","albert-ferrer-87963346275803"],["Ronald Koeman","ronald-koeman-88038776506699"],["Sergi Barjuan","sergi-barjuan-88038776638902"],["Pep Guardiola","pep-guardiola-87962272533943"],["Hristo Stoichkov","hristo-stoichkov-89064468384045"],["Romario","romario-89060978855375"]],["Andoni Zubizarreta","Miguel Angel Nadal","Jose Mari Bakero","Michael Laudrup","Txiki Begiristain","Julio Salinas","Guillermo Amor"]],["巴萨","小罗时代 2005-06",[["Juliano Belletti","belletti-87963614711307"],["Carles Puyol","carles-puyol-87960930356665"],["Rafael Marquez","rafael-marquez-88039044941334"],["Giovanni van Bronckhorst","g-van-bronckhorst-88037702826110"],["Edmilson","edmilson-87963883146764"],["Deco","deco-87960930356735"],["Mark van Bommel","mark-van-bommel-88038776506440"],["Xavi","xavi-87963614577506"],["Andres Iniesta","andres-iniesta-89138288136169"],["Ronaldinho Gaucho","ronaldinho-gaucho-89067152870864"],["Samuel Eto'o","samuel-eto-o-89066347431386"],["Ludovic Giuly","ludovic-giuly-88032334187967"],["Lionel Messi","lionel-messi-370537029180759"]],["Victor Valdes","Henrik Larsson"]],["巴萨","梦二队 2008-11",[["Dani Alves","dani-alves-70375186635920"],["Gerard Pique","gerard-pique-88036897464767"],["Carles Puyol","carles-puyol-87960930356665"],["Sergio Busquets","sergio-busquets-88033407833768"],["Xavi","xavi-87963614577506"],["Andres Iniesta","andres-iniesta-89138288136169"],["Lionel Messi","lionel-messi-370537029180759"],["David Villa","david-villa-89062857776404"],["Samuel Eto'o","samuel-eto-o-89066347431386"],["Thierry Henry","thierry-henry-89139361874801"]],["Victor Valdes","Eric Abidal","Pedro","Javier Mascherano","Seydou Keita"]],["巴萨","MSN 三冠王 2014-15",[["Marc-Andre ter Stegen","marc-ter-stegen-70375186690280"],["Claudio Bravo","claudio-bravo-52871584294239"],["Dani Alves","dani-alves-70375186635920"],["Gerard Pique","gerard-pique-88036897464767"],["Jordi Alba","jordi-alba-88033407835625"],["Sergio Busquets","sergio-busquets-88033407833768"],["Ivan Rakitic","ivan-rakitic-70372233875217"],["Andres Iniesta","andres-iniesta-89138288136169"],["Xavi","xavi-87963614577506"],["Lionel Messi","lionel-messi-370537029180759"],["Luis Suarez","luis-suarez-89134261635137"],["Neymar Jr","neymar-jr-370536760778144"]],["Javier Mascherano","Pedro"]],["巴萨","2026-27 现役",[["Joan García","joan-garcia-106777987393262"],["Dominik Livaković","dominik-livakovic-106728058371004"],["Lamine Yamal","lamine-yamal-89135067068738"],["Pedri","pedri-133157"],["Rodrigo","rodrigo-110815"],["Raphinha","raphinha-110644"],["Pau Cubarsí","pau-cubarsi-106759465371456"],["Frenkie de Jong","frenkie-de-jong-89129966741622"],["Fermín López","fermin-lopez-106769129043724"],["Anthony Gordon","anthony-gordon-106802683434011"],["Dani Olmo","dani-olmo-106731548029238"],["Jules Koundé","jules-kounde-106742553882816"],["Karim Adeyemi","karim-adeyemi-106799730668598"],["Eric García","eric-garcia-105580765244801"],["Gerard Martín","gerard-martin-105765180414919"],["Gavi","gavi-147235"],["Alejandro Balde","alejandro-balde-106772887125793"],["João Cancelo","joao-cancelo-70377065724587"]],[]],["马竞","西蒙尼巅峰 2013-14",[["Thibaut Courtois","thibaut-courtois-70377334156639"],["Diego Godin","diego-godin-105561974671019"],["Koke","koke-70379481636986"],["Diego Costa","diego-costa-88045487427597"],["David Villa","david-villa-89062857776404"],["Antoine Griezmann","antoine-griezmann-89132919465292"]],["Juanfran","Miranda","Filipe Luis","Gabi","Tiago","Arda Turan","Raul Garcia"]],["马竞","2026-27 现役",[["Jan Oblak","jan-oblak-70379481640008"],["Juan Musso","juan-musso-105580496743246"],["Julián Alvarez","julian-alvarez-106735037705888"],["Álex Baena","alex-baena-105665859292774"],["Cristian Romero","cristian-romero-70374112998064"],["Marcos Llorente","marcos-llorente-70379481698912"],["Marc Pubill","marc-pubill-105827994325287"],["Giuliano Simeone","giuliano-simeone-106798388494170"],["Morten Hjulmand","morten-hjulmand-105719814827500"],["Lee Kang-In","lee-kang-in-106770471185881"],["Dávid Hancko","david-hancko-105788265852062"],["Robin Le Normand","robin-le-normand-105553653249417"],["Ademola Lookman","ademola-lookman-106727521497095"],["Alejandro Grimaldo","alejandro-grimaldo-105719814785730"],["Koke","koke-41082"],["Pablo Barrios","pablo-barrios-105725183546700"],["Johnny Cardoso","johnny-cardoso-105717130462936"],["Alexander Sørloth","alexander-sorloth-106726716190966"]],[]],["AC米兰","萨基王朝 1988-90",[["Alessandro Costacurta","a-costacurta-88029918136423"],["Franco Baresi","franco-baresi-88029649833457"],["Paolo Maldini","paolo-maldini-89067421306306"],["Roberto Donadoni","roberto-donadoni-87963614583789"],["Frank Rijkaard","frank-rijkaard-89064736951784"],["Ruud Gullit","ruud-gullit-87963346275818"],["Marco van Basten","marco-van-basten-89074132192745"],["Daniele Massaro","daniele-massaro-88033407929873"]],["Giovanni Galli","Mauro Tassotti","Carlo Ancelotti","Alberigo Evani"]],["AC米兰","安切洛蒂时代 2003-07",[["Dida","dida-87962272533963"],["Cafu","cafu-87960930356685"],["Alessandro Nesta","alessandro-nesta-87962272515241"],["Jaap Stam","jaap-stam-88040655690467"],["Paolo Maldini","paolo-maldini-89067421306306"],["Gennaro Gattuso","gennaro-gattuso-88035555342464"],["Andrea Pirlo","andrea-pirlo-87962272533984"],["Clarence Seedorf","clarence-seedorf-87960930223005"],["Kaka","kaka-87963346144942"],["Andriy Shevchenko","andriy-shevchenko-88029649836778"],["Filippo Inzaghi","filippo-inzaghi-89074400628164"],["Rui Costa","rui-costa-88029918272221"],["Massimo Ambrosini","massimo-ambrosini-87963614577617"],["Alessandro Costacurta","a-costacurta-88029918136423"]],["Hernan Crespo"]],["AC米兰","卡佩罗时代 1992-94",[["Alessandro Costacurta","a-costacurta-88029918136423"],["Franco Baresi","franco-baresi-88029649833457"],["Paolo Maldini","paolo-maldini-89067421306306"],["Marcel Desailly","marcel-desailly-89138288270047"],["Demetrio Albertini","demetrio-albertini-88031797183431"],["Roberto Donadoni","roberto-donadoni-87963614583789"],["Daniele Massaro","daniele-massaro-88033407929873"]],["Sebastiano Rossi","Mauro Tassotti","Zvonimir Boban","Dejan Savicevic","Jean-Pierre Papin","Marco Simone"]],["AC米兰","2026-27 现役",[["Mike Maignan","mike-maignan-70379750091807"],["Pietro Terracciano","pietro-terracciano-55067923230705"],["Gonçalo Ramos","goncalo-ramos-106782282354314"],["Christian Pulišić","christian-pulisic-70377334224360"],["Adrien Rabiot","adrien-rabiot-106787114104779"],["Luka Modrić","luka-modric-70377334146354"],["Fikayo Tomori","fikayo-tomori-89131308923305"],["Alexis Saelemaekers","alexis-saelemaekers-105638210428312"],["Strahinja Pavlović","strahinja-pavlovic-105719546387608"],["Mario Gila","mario-gila-105821015003935"],["Samuel Chukwueze","samuel-chukwueze-105628546756690"],["Matteo Gabbia","matteo-gabbia-105719546365927"],["Pervis Estupiñán","pervis-estupinan-105573517471024"],["Diego Moreira","diego-moreira-52904870434359"],["Koni De Winter","koni-de-winter-105803835123870"],["Yunus Musah","yunus-musah-105641700107308"],["Ruben Loftus-Cheek","ruben-loftus-cheek-105631767959826"],["Davide Bartesaghi","davide-bartesaghi-105712030213622"]],[]],["国际米兰","三冠王 2009-10",[["Julio Cesar","julio-cesar-87963614581408"],["Maicon","maicon-87964151454624"],["Javier Zanetti","javier-zanetti-88033139494357"],["Esteban Cambiasso","esteban-cambiasso-89073058450936"],["Wesley Sneijder","wesley-sneijder-89066615870262"],["Samuel Eto'o","samuel-eto-o-89066347431386"],["Diego Milito","diego-milito-88030455011956"],["Mario Balotelli","mario-balotelli-105646800277946"]],["Lucio","Walter Samuel","Cristian Chivu","Thiago Motta","Dejan Stankovic","Goran Pandev"]],["国际米兰","罗纳尔多时代 1997-98",[["Javier Zanetti","javier-zanetti-88033139494357"],["Giuseppe Bergomi","giuseppe-bergomi-88030455139826"],["Ivan Zamorano","ivan-zamorano-87963614711250"]],["Gianluca Pagliuca","Taribo West","Francesco Colonnese","Diego Simeone","Aron Winter","Youri Djorkaeff","Ronaldo","Alvaro Recoba","Benoit Cauet"]],["国际米兰","2026-27 现役",[["Ivan Provedel","ivan-provedel-106795972530896"],["Josep Martínez","josep-martinez-105824504626467"],["Lautaro Martínez","lautaro-martinez-89069300328561"],["Alessandro Bastoni","alessandro-bastoni-106654238621670"],["Marcus Thuram","marcus-thuram-106744164492837"],["Federico Dimarco","federico-dimarco-89138019804326"],["Manuel Akanji","manuel-akanji-106780671715908"],["Nicolò Barella","nicolo-barella-70380018570502"],["Hakan Çalhanoğlu","hakan-calhanoglu-89131308911337"],["John Stones","john-stones-70378139466409"],["Djed Spence","djed-spence-105793097690985"],["Yann Aurel Bisseck","yann-aurel-bisseck-105666396166694"],["Benjamin Pavard","benjamin-pavard-70375455168816"],["Henrikh Mkhitaryan","henrikh-mkhitaryan-89131308850176"],["Ange-Yoan Bonny","ange-yoan-bonny-105871212422988"],["Carlos Augusto","carlos-augusto-105640089476947"],["Piotr Zieliński","piotr-zielinski-105559827200270"],["Luis Henrique","luis-henrique-105715788281816"]],[]],["尤文图斯","内德维德时代 2002-03",[["Gianluigi Buffon","gianluigi-buffon-89138288133079"],["Lilian Thuram","lilian-thuram-88031797320416"],["Gianluca Zambrotta","gianluca-zambrotta-88044413760689"],["Edgar Davids","edgar-davids-87962272400283"],["Pavel Nedved","pavel-nedved-87962272533957"],["Alessandro Del Piero","alessandro-del-piero-89139630444046"],["Marcelo Salas","marcelo-salas-87963614711249"]],["Paolo Montero","Mark Iuliano","Mauro Camoranesi","Alessio Tacchinardi","David Trezeguet","Ciro Ferrara"]],["尤文图斯","意甲九连冠 2014-17",[["Gianluigi Buffon","gianluigi-buffon-89138288133079"],["Leonardo Bonucci","leonardo-bonucci-88038776537399"],["Giorgio Chiellini","giorgio-chiellini-88033407804051"],["Andrea Pirlo","andrea-pirlo-87962272533984"],["Arturo Vidal","arturo-vidal-105589891960682"],["Paul Pogba","paul-pogba-70376260415455"],["Carlos Tevez","carlos-tevez-88038776508032"],["Alvaro Morata","alvaro-morata-106722958026838"],["Paulo Dybala","paulo-dybala-89069568702539"]],["Stephan Lichtsteiner","Andrea Barzagli","Patrice Evra","Claudio Marchisio","Gonzalo Higuain","Mario Mandzukic"]],["尤文图斯","2026-27 现役",[["Kamil Grabara","kamil-grabara-117948"],["Guglielmo Vicario","guglielmo-vicario-105573785913090"],["Bremer","bremer-114593"],["Kenan Yıldız","kenan-yildiz-106739064275997"],["Nick Woltemade","nick-woltemade-106763491879812"],["Randal Kolo Muani","randal-kolo-muani-106737453613622"],["Manuel Locatelli","manuel-locatelli-70372770817453"],["Pierre Kalulu","pierre-kalulu-105554458579277"],["Jhon Lucumí","jhon-lucumi-105709077386354"],["Teun Koopmeiners","teun-koopmeiners-105565732851244"],["Nicolás González","nicolas-gonzalez-105623983343421"],["Lloyd Kelly","lloyd-kelly-105744779297017"],["Federico Gatti","federico-gatti-105712030203524"],["Francisco Conceição","francisco-conceicao-106799193796011"],["Andrea Cambiaso","andrea-cambiaso-105666396169666"],["Khéphren Thuram","khephren-thuram-105586670825882"],["Edon Zhegrova","edon-zhegrova-105727599432589"],["Weston McKennie","weston-mckennie-106799193770861"]],[]],["那不勒斯","斯帕莱蒂夺冠 2022-23",[["Alex Meret","alex-meret-105559827257381"],["Giovanni Di Lorenzo","giovanni-di-lorenzo-106721884358890"],["Amir Rrahmani","amir-rrahmani-105687870976059"],["Kim Min-jae","kim-min-jae-106654507064924"],["Mario Rui","mario-rui-105587207672174"],["Stanislav Lobotka","stanislav-lobotka-105575128090142"],["Piotr Zielinski","piotr-zielinski-105559827200270"],["Matteo Politano","matteo-politano-105561169430796"],["Victor Osimhen","victor-osimhen-89135067033519"],["Hirving Lozano","hirving-lozano-105575128086222"],["Giacomo Raspadori","giacomo-raspadori-105559827275612"],["Eljif Elmas","eljif-elmas-105580496803365"]],["Andre-Frank Zambo Anguissa","Khvicha Kvaratskhelia"]],["那不勒斯","2026-27 现役",[["V. Milinković-Savić","v-milinkovic-savic-106744164503008"],["Alex Meret","alex-meret-105559827257381"],["Giovanni Di Lorenzo","giovanni-di-lorenzo-106721884358890"],["Scott McTominay","scott-mctominay-89135067023229"],["Amir Rrahmani","amir-rrahmani-105687870976059"],["Frank Zambo Anguissa","frank-zambo-anguissa-105559827261298"],["Matteo Politano","matteo-politano-105561169430796"],["Kevin De Bruyne","kevin-de-bruyne-70377065721179"],["Stanislav Lobotka","stanislav-lobotka-105575128090142"],["A. Buongiorno","a-buongiorno-105643310694810"],["Rasmus Højlund","rasmus-hojlund-105582912743333"],["Sam Beukema","sam-beukema-105666396159615"],["Noa Lang","noa-lang-105652974378856"],["David Neres","david-neres-105649216274077"],["Mathías Olivera","mathias-olivera-105561974746393"],["Leonardo Spinazzola","leonardo-spinazzola-105577543993622"],["Lorenzo Lucca","lorenzo-lucca-105706393059444"],["Benoît Badiashile","benoit-badiashile-70376528933094"]],[]],["罗马","托蒂夺冠 2000-01",[["Cafu","cafu-87960930356685"],["Aldair","aldair-87963614714608"],["Vincent Candela","vincent-candela-87963614577526"],["Francesco Totti","francesco-totti-89067689741763"],["Gabriel Batistuta","gabriel-batistuta-87963077840342"]],["Francesco Antonioli","Walter Samuel","Damiano Tommasi","Emerson","Cristiano Zanetti","Vincenzo Montella","Marco Delvecchio","Hidetoshi Nakata"]],["罗马","2026-27 现役",[["Mile Svilar","mile-svilar-105662906485373"],["Devis Vásquez","devis-vasquez-120137"],["Manu Koné","manu-kone-106803757184338"],["Evan Ndicka","evan-ndicka-105622641163990"],["Matìas Soulè","matias-soule-105656195629549"],["Donyell Malen","donyell-malen-106801341254828"],["Paulo Dybala","paulo-dybala-89069568702539"],["Marten de Roon","marten-de-roon-105628278241042"],["Mario Hermoso","mario-hermoso-105575933390253"],["Lorenzo Pellegrini","lorenzo-pellegrini-89131845789248"],["Gianluca Mancini","gianluca-mancini-70376797348015"],["Bryan Cristante","bryan-cristante-89131845744672"],["Wesley","wesley-151794"],["Leonardo Balerdi","leonardo-balerdi-105820746538825"],["Nahuel Molina","nahuel-molina-105556606038520"],["Santiago Castro","santiago-castro-144278"],["Rodrigo Mora","rodrigo-mora-105767864802007"],["Devyne Rensch","devyne-rensch-105835510506038"]],[]],["拉齐奥","意甲冠军 1999-2000",[["Alessandro Nesta","alessandro-nesta-87962272515241"],["Juan Sebastian Veron","juan-sebastian-veron-88032065619658"],["Pavel Nedved","pavel-nedved-87962272533957"],["Marcelo Salas","marcelo-salas-87963614711249"]],["Luca Marchegiani","Giuseppe Pancaro","Sinisa Mihajlovic","Fernando Couto","Diego Simeone","Matias Almeyda","Dejan Stankovic","Sergio Conceicao","Roberto Mancini","Simone Inzaghi","Alen Boksic"]],["拉齐奥","2026-27 现役",[["Christos Mandas","christos-mandas-165734"],["Edoardo Motta","edoardo-motta-165712"],["Mattia Zaccagni","mattia-zaccagni-105573785905871"],["Josip Šutalo","josip-sutalo-105698339981942"],["Nuno Tavares","nuno-tavares-105737263121928"],["Albert Guðmundsson","albert-gudmundsson-105736726235110"],["Davide Frattesi","davide-frattesi-105573785911443"],["Andrea Pinamonti","andrea-pinamonti-105753100794895"],["Diogo Leite","diogo-leite-126593"],["Kenneth Taylor","kenneth-taylor-105819404371638"],["Nicolò Rovella","nicolo-rovella-105634452338142"],["Alfonso Pedraza","alfonso-pedraza-52851451733852"],["Adam Marušić","adam-marusic-105636599800953"],["Danilo Cataldi","danilo-cataldi-105699145254672"],["Danilho Doekhi","danilho-doekhi-111265"],["Tijjani Noslin","tijjani-noslin-105896176926765"],["Luca Pellegrini","luca-pellegrini-105835510481111"],["Matteo Cancellieri","matteo-cancellieri-105818062202555"]],[]],["亚特兰大","欧联冠军 2023-24",[["Juan Musso","juan-musso-105580496743246"],["Berat Djimsiti","berat-djimsiti-105712030167098"],["Isak Hien","isak-hien-105782628739319"],["Sead Kolasinac","sead-kolasinac-105698071459898"],["Davide Zappacosta","davide-zappacosta-105824504612940"],["Matteo Ruggeri","matteo-ruggeri-52896280487327"],["Marten de Roon","marten-de-roon-105628278241042"],["Teun Koopmeiners","teun-koopmeiners-105565732851244"],["Mario Pasalic","mario-pasalic-105564927488280"],["Charles De Ketelaere","charles-de-ketelaere-106782550788446"],["Ademola Lookman","ademola-lookman-106727521497095"],["Gianluca Scamacca","gianluca-scamacca-105553384817069"]],[]],["亚特兰大","2026-27 现役",[["Marco Carnesecchi","marco-carnesecchi-105636599821333"],["Marco Sportiello","marco-sportiello-60466"],["Giorgio Scalvini","giorgio-scalvini-105569222535348"],["Charles De Ketelaere","charles-de-ketelaere-106782550788446"],["Éderson","ederson-126517"],["Raoul Bellanova","raoul-bellanova-105656195600751"],["Franck Kessié","franck-kessie-106765454779807"],["Odilon Kossounou","odilon-kossounou-105783165584350"],["Lazar Samardžić","lazar-samardzic-105638210448263"],["Nicola Zalewski","nicola-zalewski-105573785937148"],["Giacomo Raspadori","giacomo-raspadori-105559827275612"],["Gianluca Scamacca","gianluca-scamacca-105553384817069"],["Mario Pašalić","mario-pasalic-105564927488280"],["Sead Kolašinac","sead-kolasinac-105698071459898"],["Isak Hien","isak-hien-105782628739319"],["Thomas Kristensen","thomas-kristensen-140770"],["Davide Zappacosta","davide-zappacosta-105824504612940"],["Jonathan Rowe","jonathan-rowe-52874000355633"]],[]],["曼联","三冠王 1998-99",[["Peter Schmeichel","peter-schmeichel-87962272537319"],["Jaap Stam","jaap-stam-88040655690467"],["Denis Irwin","denis-irwin-87962272533976"],["David Beckham","david-beckham-89060441984433"],["Paul Scholes","paul-scholes-87963077840306"],["Ryan Giggs","ryan-giggs-17592186178992"],["Dwight Yorke","dwight-yorke-87960930356697"],["Andy Cole","andy-cole-87960930356659"]],["Gary Neville","Ronny Johnsen","Roy Keane","Ole Gunnar Solskjaer","Teddy Sheringham","Nicky Butt"]],["曼联","欧冠冠军 2007-08",[["Edwin van der Sar","edwin-van-der-sar-88038776505238"],["Rio Ferdinand","rio-ferdinand-88038776505140"],["Cristiano Ronaldo","cristiano-ronaldo-89135066911146"],["Paul Scholes","paul-scholes-87963077840306"],["Ryan Giggs","ryan-giggs-17592186178992"],["Wayne Rooney","wayne-rooney-88037702766648"],["Carlos Tevez","carlos-tevez-88038776508032"],["Park Ji-sung","park-ji-sung-87963077840302"],["Nani","nani-105641968435039"]],["Wes Brown","Nemanja Vidic","Patrice Evra","Michael Carrick","Owen Hargreaves"]],["曼联","2026-27 现役",[["Senne Lammens","senne-lammens-105804908859155"],["Karl Darlow","karl-darlow-100527"],["Bruno Fernandes","bruno-fernandes-89138019757152"],["Matheus Cunha","matheus-cunha-106759196889835"],["Bryan Mbeumo","bryan-mbeumo-106760002199005"],["Lisandro Martínez","lisandro-martinez-70373576133665"],["Matthijs de Ligt","matthijs-de-ligt-70373576129977"],["Marcus Rashford","marcus-rashford-89070105636910"],["Carlos Baleba","carlos-baleba-105693776598907"],["Benjamin Šeško","benjamin-sesko-106760002221112"],["Harry Maguire","harry-maguire-70376260479761"],["Youri Tielemans","youri-tielemans-106799730583961"],["Kobbie Mainoo","kobbie-mainoo-106732084947988"],["Luke Shaw","luke-shaw-70376260417502"],["Patrick Dorgu","patrick-dorgu-105761422345278"],["Andrey Santos","andrey-santos-105750416470223"],["Leny Yoro","leny-yoro-105693508164873"],["Manuel Ugarte","manuel-ugarte-105567075052618"]],[]],["曼城","三冠王 2022-23",[["Ederson","ederson-moraes-70377065723615"],["Kyle Walker","kyle-walker-106732084830367"],["Ruben Dias","ruben-dias-70377065788600"],["John Stones","john-stones-70378139466409"],["Manuel Akanji","manuel-akanji-106780671715908"],["Nathan Ake","nathan-ake-106792751262070"],["Rodri","rodrigo-89138556678367"],["Kevin De Bruyne","kevin-de-bruyne-70377065721179"],["Ilkay Gundogan","ilkay-gundogan-70377065722745"],["Bernardo Silva","bernardo-silva-70377065781026"],["Jack Grealish","jack-grealish-106767786806011"],["Phil Foden","phil-foden-70377065791608"],["Riyad Mahrez","riyad-mahrez-70377334173981"],["Erling Haaland","erling-haaland-89138556701095"],["Julian Alvarez","julian-alvarez-106735037705888"]],[]],["曼城","2026-27 现役",[["Gianluigi Donnarumma","gianluigi-donnarumma-106727789930231"],["Gerónimo Rulli","geronimo-rulli-70378944785051"],["Erling Haaland","erling-haaland-89138556701095"],["Enzo Fernández","enzo-fernandez-106722421241113"],["Antoine Semenyo","antoine-semenyo-89138019820906"],["Rúben Dias","ruben-dias-70377065788600"],["Marc Guéhi","marc-guehi-106798388478166"],["Elliot Anderson","elliot-anderson-106773423990288"],["Joško Gvardiol","josko-gvardiol-89068495045728"],["Jérémy Doku","jeremy-doku-106750875398684"],["Phil Foden","phil-foden-70377065791608"],["Abdukodir Khusanov","abdukodir-khusanov-106746899235852"],["Rayan Cherki","rayan-cherki-106759465339413"],["Nico O'Reilly","nico-o-reilly-106780940205246"],["Iliman Ndiaye","iliman-ndiaye-106801072844286"],["Matheus Nunes","matheus-nunes-105587476142855"],["Rayan Aït-Nouri","rayan-ait-nouri-106765454795104"],["Mateo Kovačić","mateo-kovacic-70373844494463"]],[]],["利物浦","伊斯坦布尔奇迹 2004-05",[["Xabi Alonso","xabi-alonso-87960930356733"],["Steven Gerrard","steven-gerrard-89065273822644"],["Luis Garcia","luis-garcia-88030455139856"]],["Jerzy Dudek","Steve Finnan","Jamie Carragher","Sami Hyypia","Djimi Traore","Dietmar Hamann","John Arne Riise","Milan Baros","Harry Kewell","Vladimir Smicer","Djibril Cisse"]],["利物浦","克洛普巅峰 2018-20",[["Alisson","alisson-becker-70374649821170"],["Trent Alexander-Arnold","t-alexander-arnold-369436712352509"],["Virgil van Dijk","virgil-van-dijk-89135066951464"],["Joel Matip","joel-matip-70377871024303"],["Joe Gomez","joe-gomez-105572980594577"],["Andrew Robertson","andrew-robertson-70377871084196"],["Fabinho","fabinho-70377871046775"],["Jordan Henderson","jordan-henderson-70377871023463"],["Georginio Wijnaldum","georginio-wijnaldum-105690286820800"],["James Milner","james-milner-105708540400402"],["Mohamed Salah","mohamed-salah-89135066963747"],["Roberto Firmino","roberto-firmino-106734786026053"],["Sadio Mane","sadio-mane-89137029898200"],["Divock Origi","divock-origi-105577812376236"]],[]],["利物浦","2026-27 现役",[["Alisson Becker","alisson-becker-70374649821170"],["Giorgi Mamardashvili","giorgi-mamardashvili-105706124621334"],["Virgil van Dijk","virgil-van-dijk-89135066951464"],["Alexander Isak","alexander-isak-106743090758023"],["Dominik Szoboszlai","dominik-szoboszlai-106722421243151"],["Hugo Ekitiké","hugo-ekitike-106762686570911"],["Florian Wirtz","florian-wirtz-70372770847428"],["Ryan Gravenberch","ryan-gravenberch-106743359205469"],["Alexis Mac Allister","alexis-mac-allister-106738258921279"],["Bradley Barcola","bradley-barcola-106735574598131"],["Cody Gakpo","cody-gakpo-106735037701276"],["Ronald Araújo","ronald-araujo-89129966765504"],["Milos Kerkez","milos-kerkez-105586670845146"],["Jeremie Frimpong","jeremie-frimpong-105649484728794"],["Federico Chiesa","federico-chiesa-17592723029563"],["Jérémy Jacquet","jeremy-jacquet-106819058036472"],["Joe Gomez","joe-gomez-105572980594577"],["Endo Wataru","endo-wataru-106752217464922"]],[]],["阿森纳","不败赛季 2003-04",[["Sol Campbell","sol-campbell-88046292831716"],["Fredrik Ljungberg","freddie-ljungberg-87960930356754"],["Patrick Vieira","patrick-vieira-89065005387197"],["Gilberto Silva","gilberto-silva-87963883146746"],["Robert Pires","robert-pires-87960930356749"],["Dennis Bergkamp","dennis-bergkamp-87960930356698"],["Thierry Henry","thierry-henry-89139361874801"]],["Jens Lehmann","Lauren","Kolo Toure","Ashley Cole","Jose Antonio Reyes","Edu","Sylvain Wiltord"]],["阿森纳","2026-27 现役",[["David Raya","david-raya-106778524224656"],["Kepa Arrizabalaga","kepa-arrizabalaga-105570564618378"],["William Saliba","william-saliba-70373576142561"],["Gabriel Magalhães","gabriel-magalhaes-89138019807847"],["Declan Rice","declan-rice-89138019805599"],["Bukayo Saka","bukayo-saka-70374918320696"],["Bruno Guimarães","bruno-guimaraes-106799730641209"],["Jurriën Timber","jurrien-timber-106769665885243"],["Kai Havertz","kai-havertz-89131577360202"],["Mikel Merino","mikel-merino-106785503548605"],["Martin Ødegaard","martin-odegaard-70374918296556"],["Martín Zubimendi","martin-zubimendi-105625862405274"],["Viktor Gyökeres","viktor-gyokeres-106745238253510"],["Piero Hincapié","piero-hincapie-105555800761107"],["Cristhian Mosquera","cristhian-mosquera-105727599460905"],["Riccardo Calafiori","riccardo-calafiori-106731011181102"],["Eberechi Eze","eberechi-eze-106765907771610"],["Ezri Konsa","ezri-konsa-105690018459850"]],[]],["切尔西","穆里尼奥 2004-06",[["Petr Cech","petr-cech-87963346144375"],["Claude Makelele","claude-makelele-89064200084194"],["Frank Lampard","frank-lampard-89072790015452"],["Didier Drogba","didier-drogba-87963346275841"]],["Paulo Ferreira","Ricardo Carvalho","John Terry","William Gallas","Michael Essien","Arjen Robben","Damien Duff","Joe Cole","Eidur Gudjohnsen","Hernan Crespo"]],["切尔西","欧冠冠军 2011-12",[["Petr Cech","petr-cech-87963346144375"],["Gary Cahill","gary-cahill-88045487423105"],["Frank Lampard","frank-lampard-89072790015452"],["Juan Mata","juan-mata-16813982"],["Didier Drogba","didier-drogba-87963346275841"],["Fernando Torres","fernando-torres-87963077709936"],["David Luiz","david-luiz-35207"]],["Branislav Ivanovic","John Terry","Ashley Cole","John Obi Mikel","Ramires","Salomon Kalou"]],["切尔西","2026-27 现役",[["Emiliano Martínez","emiliano-martinez-70374381423316"],["Mike Penders","mike-penders-151751"],["Moisés Caicedo","moises-caicedo-106758928478044"],["Cole Palmer","cole-palmer-89135067044780"],["João Pedro","joao-pedro-106745506689835"],["Morgan Rogers","morgan-rogers-106763760299981"],["Reece James","reece-james-70373844577374"],["Pedro Neto","pedro-neto-106762686548319"],["Levi Colwill","levi-colwill-105632036437580"],["Danny Welbeck","danny-welbeck-106789530015184"],["Maxence Lacroix","maxence-lacroix-70373576141674"],["Jamie Gittens","jamie-gittens-105808935430156"],["Estêvão","estevao-167167"],["Roméo Lavia","romeo-lavia-105729478509052"],["Emanuel Emegha","emanuel-emegha-105861280309819"],["Jorrel Hato","jorrel-hato-105663711833769"],["Valentín Barco","valentin-barco-105839537044213"],["Malo Gusto","malo-gusto-105760348579468"]],[]],["热刺","欧冠亚军 2018-19",[["Hugo Lloris","hugo-lloris-88035823722878"],["Kieran Trippier","kieran-trippier-106653701736395"],["Toby Alderweireld","toby-alderweireld-105561706239884"],["Jan Vertonghen","jan-vertonghen-105566269638745"],["Davinson Sanchez","davinson-sanchez-106756512520356"],["Ben Davies","ben-davies-105571638358094"],["Moussa Sissoko","moussa-sissoko-105584254816427"],["Harry Winks","harry-winks-107691"],["Christian Eriksen","christian-eriksen-89131308851111"],["Son Heung-min","son-heung-min-70374112929847"],["Harry Kane","harry-kane-88043876825271"],["Lucas Moura","lucas-moura-70374649800594"]],["Danny Rose","Dele Alli","Fernando Llorente"]],["热刺","2026-27 现役",[["Martin Dúbravka","martin-dubravka-105902082466438"],["Antonín Kinský","antonin-kinsky-147504"],["Omar Marmoush","omar-marmoush-106745238268680"],["Micky van de Ven","micky-van-de-ven-106730205877240"],["Sandro Tonali","sandro-tonali-70380018584987"],["Destiny Udogie","destiny-udogie-105651363783957"],["Sávio","savio-138662"],["Xavi Simons","xavi-simons-106726447781672"],["Jan Paul van Hecke","jan-paul-van-hecke-106786308878577"],["Dejan Kuluševski","dejan-kulusevski-70374113010505"],["Mateus Fernandes","mateus-fernandes-105807056365515"],["Conor Gallagher","conor-gallagher-70379750163088"],["Mohammed Kudus","mohammed-kudus-105567075036822"],["Pedro Porro","pedro-porro-105686797243412"],["James Maddison","james-maddison-106785235123572"],["Marcos Senesi","marcos-senesi-105852690346465"],["Rodrigo Bentancur","rodrigo-bentancur-70374112992081"],["Dominic Solanke","dominic-solanke-105710151112936"]],[]],["纽卡斯尔","2026-27 现役",[["Nick Pope","nick-pope-105556069160342"],["Lukáš Horníček","lukas-hornicek-52905944162844"],["Malick Thiaw","malick-thiaw-105631767991148"],["Sven Botman","sven-botman-105556069181914"],["Harvey Barnes","harvey-barnes-105554995429543"],["Dan Burn","dan-burn-106741211655929"],["Fabian Schär","fabian-schar-105686797183070"],["Anthony Elanga","anthony-elanga-105666933040100"],["Yoane Wissa","yoane-wissa-105656464030558"],["Joelinton","joelinton-106636"],["Lewis Hall","lewis-hall-105764643557695"],["Tino Livramento","tino-livramento-105806251046082"],["Jacob Murphy","jacob-murphy-105736726178197"],["Nico González","nico-gonzalez-105761153892130"],["Amar Dedić","amar-dedic-144430"],["M. Fernandez-Pardo","m-fernandez-pardo-105737263154155"],["Jacob Ramsey","jacob-ramsey-105718741071542"],["Joe Willock","joe-willock-105556069174429"]],[]],["阿斯顿维拉","2026-27 现役",[["Suzuki Zion","suzuki-zion-106762418131391"],["Marco Bizot","marco-bizot-52845814523435"],["Boubacar Kamara","boubacar-kamara-105582375846080"],["Amadou Onana","amadou-onana-105570296283138"],["John McGinn","john-mcginn-105653779674566"],["Leon Goretzka","leon-goretzka-70375455124444"],["Nicolas Jackson","nicolas-jackson-106797935502918"],["João Gomes","joao-gomes-105808935391102"],["Pau Torres","pau-torres-70378944839902"],["Matty Cash","matty-cash-105649484709229"],["Johan Manzambi","johan-manzambi-106788456409199"],["Tammy Abraham","tammy-abraham-89131845794218"],["Victor Lindelöf","victor-lindelof-105629352045123"],["Alejandro Garnacho","alejandro-garnacho-105627741478127"],["Matteo Ruggeri","matteo-ruggeri-52896280487327"],["Aaron Wan-Bissaka","aaron-wan-bissaka-89131308925116"],["Emiliano Buendía","emiliano-buendia-105826383668783"],["Ian Maatsen","ian-maatsen-105699413722402"]],[]],["拜仁","三冠王 2012-13",[["Manuel Neuer","manuel-neuer-70375455097249"],["Philipp Lahm","philipp-lahm-89138288138433"],["Dante","dante-105568953966214"],["David Alaba","david-alaba-70379750072484"],["Bastian Schweinsteiger","b-schweinsteiger-88044413653830"],["Thomas Muller","thomas-muller-89130771980042"],["Franck Ribery","franck-ribery-88029649707945"],["Toni Kroos","toni-kroos-70380555374498"]],["Jerome Boateng","Javi Martinez","Arjen Robben","Mario Mandzukic","Mario Gomez"]],["拜仁","六冠王 2019-20",[["Manuel Neuer","manuel-neuer-70375455097249"],["Benjamin Pavard","benjamin-pavard-70375455168816"],["David Alaba","david-alaba-70379750072484"],["Alphonso Davies","alphonso-davies-89130772069289"],["Joshua Kimmich","joshua-kimmich-89130772048333"],["Leon Goretzka","leon-goretzka-70375455124444"],["Thiago Alcantara","thiago-alcantara-88039850287270"],["Thomas Muller","thomas-muller-89130771980042"],["Serge Gnabry","serge-gnabry-70375455124948"],["Kingsley Coman","kingsley-coman-89069837151262"],["Robert Lewandowski","robert-lewandowski-70373039184962"],["Ivan Perisic","ivan-perisic-105553384740391"],["Philippe Coutinho","philippe-coutinho-70374649800337"]],["Jerome Boateng"]],["拜仁","贝肯鲍尔时代 1974-76",[["Franz Beckenbauer","franz-beckenbauer-87963346275820"],["Uli Hoeness","uli-hoeness-87960930370105"],["Gerd Muller","gerd-muller-88040655554922"],["Karl-Heinz Rummenigge","k-heinz-rummenigge-89073863757293"]],["Sepp Maier","Georg Schwarzenbeck","Paul Breitner","Franz Roth"]],["拜仁","欧冠冠军 2000-01",[["Oliver Kahn","oliver-kahn-87960930356679"],["Bixente Lizarazu","bixente-lizarazu-87960930356667"],["Hasan Salihamidzic","hasan-salihamidzic-87963614723237"],["Giovane Elber","giovane-elber-87963614711266"],["Paulo Sergio","paulo-sergio-87964151582229"],["Lothar Matthaus","lothar-matthaus-89063663209957"]],["Willy Sagnol","Samuel Kuffour","Patrik Andersson","Stefan Effenberg","Owen Hargreaves","Mehmet Scholl","Carsten Jancker"]],["拜仁","2026-27 现役",[["Manuel Neuer","manuel-neuer-70375455097249"],["Joshua Kimmich","joshua-kimmich-89130772048333"],["Dayot Upamecano","dayot-upamecano-17592723031983"],["Jonathan Tah","jonathan-tah-106734500820728"],["Kim Min-jae","kim-min-jae-106654507064924"],["Alphonso Davies","alphonso-davies-89130772069289"],["Konrad Laimer","konrad-laimer-105590697348102"],["Josip Stanisic","josip-stanisic-105702098088678"],["Hiroki Ito","ito-hiroki-106783356085451"],["Aleksandar Pavlovic","aleksandar-pavlovic-105702098106739"],["Leon Goretzka","leon-goretzka-70375455124444"],["Jamal Musiala","jamal-musiala-89130772077328"],["Michael Olise","michael-olise-106731011176793"],["Serge Gnabry","serge-gnabry-70375455124948"],["Luis Diaz","luis-diaz-70378676409443"],["Harry Kane","harry-kane-88043876825271"]],["Jonas Urbig","Tom Bischof","Lennart Karl"]],["多特蒙德","克洛普时代 2012-13",[["Mats Hummels","mats-hummels-105712030093217"],["Ilkay Gundogan","ilkay-gundogan-70377065722745"],["Marco Reus","marco-reus-88035823760248"],["Mario Gotze","mario-gotze-88044413691936"],["Robert Lewandowski","robert-lewandowski-70373039184962"]],["Roman Weidenfeller","Lukasz Piszczek","Neven Subotic","Marcel Schmelzer","Sven Bender","Jakub Blaszczykowski","Kevin Grosskreutz"]],["多特蒙德","2026-27 现役",[["Gregor Kobel","gregor-kobel-106785503587053"],["Alexander Meyer","alexander-meyer-174084"],["Nico Schlotterbeck","nico-schlotterbeck-106769934330781"],["Serhou Guirassy","serhou-guirassy-106769397419872"],["Felix Nmecha","felix-nmecha-106781477040769"],["Waldemar Anton","waldemar-anton-105753906129647"],["Julian Ryerson","julian-ryerson-105719814826908"],["Marcel Sabitzer","marcel-sabitzer-105571906850942"],["Ramy Bensebaïni","ramy-bensebaini-105837926394004"],["Joey Veerman","joey-veerman-105579959928114"],["Maximilian Beier","maximilian-beier-105699682167631"],["Emre Can","emre-can-105804640335593"],["Fábio Silva","fabio-silva-105745047750510"],["Jobe Bellingham","jobe-bellingham-106753291337609"],["Daniel Svensson","daniel-svensson-105802492943562"],["Carney Chukwuemeka","carney-chukwuemeka-106796241006650"],["K. Karetsas","k-karetsas-105881144553668"],["Ethan Nwaneri","ethan-nwaneri-105750684920680"]],[]],["勒沃库森","不败双冠 2023-24",[["Lukas Hradecky","lukas-hradecky-105555800664471"],["Jeremie Frimpong","jeremie-frimpong-105649484728794"],["Jonathan Tah","jonathan-tah-106734500820728"],["Edmond Tapsoba","edmond-tapsoba-105749074277801"],["Odilon Kossounou","odilon-kossounou-105783165584350"],["Piero Hincapie","piero-hincapie-105555800761107"],["Alejandro Grimaldo","alejandro-grimaldo-105719814785730"],["Granit Xhaka","granit-xhaka-105566806517176"],["Exequiel Palacios","exequiel-palacios-105759543242768"],["Robert Andrich","robert-andrich-105555800763294"],["Florian Wirtz","florian-wirtz-70372770847428"],["Jonas Hofmann","jonas-hofmann-105563853795563"],["Amine Adli","amine-adli-105743974008735"],["Victor Boniface","victor-boniface-157836"],["Patrik Schick","patrik-schick-70373039247679"]],[]],["勒沃库森","2026-27 现役",[["Mark Flekken","mark-flekken-105716593601328"],["Janis Blaswich","janis-blaswich-52895475147060"],["Edmond Tapsoba","edmond-tapsoba-105749074277801"],["Patrik Schick","patrik-schick-70373039247679"],["Victor Boniface","victor-boniface-157836"],["Aleix García","aleix-garcia-105587744549421"],["Robert Andrich","robert-andrich-105555800763294"],["Moussa Diaby","moussa-diaby-105555800743048"],["Loïc Badé","loic-bade-105663711808780"],["Malik Tillman","malik-tillman-105733505027796"],["Miguel Gutiérrez","miguel-gutierrez-105821014984476"],["Facundo Medina","facundo-medina-56163408396319"],["Lucas Vázquez","lucas-vazquez-105590428898288"],["Ibrahim Maza","ibrahim-maza-106797935535829"],["Martin Terrier","martin-terrier-70380287016288"],["Eliesse Ben Seghir","eliesse-ben-seghir-105733505050561"],["Jarell Quansah","jarell-quansah-105760348590341"],["Ezequiel Fernández","ezequiel-fernandez-105638747317265"]],[]],["大巴黎","MMN 2021-23",[["Gianluigi Donnarumma","gianluigi-donnarumma-106727789930231"],["Achraf Hakimi","achraf-hakimi-106743896063272"],["Marquinhos","marquinhos-70374649803689"],["Sergio Ramos","sergio-ramos-70374381329569"],["Presnel Kimpembe","presnel-kimpembe-70374649860902"],["Nuno Mendes","nuno-mendes-106748459484820"],["Marco Verratti","marco-verratti-70374649803699"],["Vitinha","vitinha-88040118816667"],["Leandro Paredes","leandro-paredes-70374381367596"],["Lionel Messi","lionel-messi-370537029180759"],["Neymar Jr","neymar-jr-370536760778144"],["Kylian Mbappe","kylian-mbappe-89068226588798"],["Angel Di Maria","angel-di-maria-70374381359346"]],[]],["大巴黎","欧冠冠军 2024-25",[["Gianluigi Donnarumma","gianluigi-donnarumma-106727789930231"],["Achraf Hakimi","achraf-hakimi-106743896063272"],["Marquinhos","marquinhos-70374649803689"],["Willian Pacho","willian-pacho-106776376791946"],["Nuno Mendes","nuno-mendes-106748459484820"],["Lucas Hernandez","lucas-hernandez-105557948209421"],["Vitinha","vitinha-88040118816667"],["Joao Neves","joao-neves-106759465365080"],["Fabian Ruiz","fabian-ruiz-105684112877263"],["Warren Zaire-Emery","warren-zaire-emery-106735843042971"],["Ousmane Dembele","ousmane-dembele-89135067017250"],["Desire Doue","desire-doue-106746580456800"],["Bradley Barcola","bradley-barcola-106735574598131"],["Goncalo Ramos","goncalo-ramos-106782282354314"]],["Khvicha Kvaratskhelia"]],["大巴黎","2026-27 现役",[["Matvei Safonov","matvei-safonov-122128"],["Lucas Chevalier","lucas-chevalier-105727062581882"],["Vitinha","vitinha-135067"],["K. Kvaratskhelia","k-kvaratskhelia-89135067035344"],["Ousmane Dembélé","ousmane-dembele-89135067017250"],["João Neves","joao-neves-106759465365080"],["Willian Pacho","willian-pacho-106776376791946"],["Nuno Mendes","nuno-mendes-106748459484820"],["Marquinhos","marquinhos-45993"],["Désiré Doué","desire-doue-106746580456800"],["Achraf Hakimi","achraf-hakimi-106743896063272"],["Fabián Ruiz","fabian-ruiz-105684112877263"],["Ferran Torres","ferran-torres-106787651045391"],["Warren Zaïre-Emery","warren-zaire-emery-106735843042971"],["Lucas Hernández","lucas-hernandez-105557948209421"],["Mika Godts","mika-godts-105736726277604"],["Maghnes Akliouche","maghnes-akliouche-106786040464076"],["Lucas Beraldo","lucas-beraldo-106749264802276"]],[]],["马赛","2026-27 现役",[["Jeffrey de Lange","jeffrey-de-lange-130763"],["Ibrahim Gomis","ibrahim-gomis-184184"],["Nayef Aguerd","nayef-aguerd-105717130455946"],["Pierre Højbjerg","pierre-hojbjerg-70374112946331"],["Igor Paixão","igor-paixao-105727599442939"],["Amine Gouiri","amine-gouiri-105576201833822"],["Timothy Weah","timothy-weah-105709614255179"],["Geoffrey Kondogbia","geoffrey-kondogbia-105593113192515"],["Derek Cornelius","derek-cornelius-142950"],["Himad Abdelli","himad-abdelli-126772"],["Angel Gomes","angel-gomes-105685723499323"],["Emerson Palmieri","emerson-palmieri-59993"],["CJ Egan-Riley","cj-egan-riley-148012"],["Amine Harit","amine-harit-114191"],["Ulisses Garcia","ulisses-garcia-105896176881795"],["Neal Maupay","neal-maupay-47429"],["Bamo Meïté","bamo-meite-147427"],["Faris Moumbagna","faris-moumbagna-148110"]],[]],["摩纳哥","2026-27 现役",[["Lukáš Hradecký","lukas-hradecky-105555800664471"],["Philipp Köhn","philipp-kohn-52893864545285"],["Lamine Camara","lamine-camara-105766522615283"],["Folarin Balogun","folarin-balogun-105584254912943"],["Denis Zakaria","denis-zakaria-106727789935290"],["Aleksandr Golovin","aleksandr-golovin-112062"],["Eric Dier","eric-dier-70374112934215"],["Matthis Abline","matthis-abline-105870675555564"],["Vanderson","vanderson-141619"],["Ansu Fati","ansu-fati-89129966766175"],["Mohammed Salisu","mohammed-salisu-126820"],["Jordan Teze","jordan-teze-105653779688676"],["Minamino Takumi","minamino-takumi-105563316830624"],["Mika Biereth","mika-biereth-105767864783369"],["Christian Mawissa","christian-mawissa-105826652154737"],["Mamadou Coulibaly","mamadou-coulibaly-162670"],["Paris Brunner","paris-brunner-172249"],["Sadibou Sané","sadibou-sane-164877"]],[]],["阿贾克斯","欧冠冠军 1994-95",[["Edwin van der Sar","edwin-van-der-sar-88038776505238"],["Frank Rijkaard","frank-rijkaard-89064736951784"],["Clarence Seedorf","clarence-seedorf-87960930223005"],["Edgar Davids","edgar-davids-87962272400283"],["Patrick Kluivert","patrick-kluivert-87963614711232"],["Nwankwo Kanu","nwankwo-kanu-88039045077740"]],["Michael Reiziger","Danny Blind","Frank de Boer","Ronald de Boer","Jari Litmanen","Finidi George","Marc Overmars"]],["阿贾克斯","2026-27 现役",[["Marc ter Stegen","marc-ter-stegen-70375186690280"],["Maarten Paes","maarten-paes-106740456734704"],["Julian Brandt","julian-brandt-105625593900544"],["Simon Adingra","simon-adingra-105679817944994"],["Thilo Kehrer","thilo-kehrer-52874805623428"],["Yves Bissouma","yves-bissouma-105569490941530"],["Sofyan Amrabat","sofyan-amrabat-106737453603113"],["Marcos Leonardo","marcos-leonardo-139680"],["Caio Henrique","caio-henrique-105585865506097"],["Kasper Dolberg","kasper-dolberg-113707"],["Viktor Tsygankov","viktor-tsygankov-105639821025562"],["Oscar Gloukh","oscar-gloukh-105819672843196"],["Youri Baas","youri-baas-105752027086308"],["Tolu Arokodare","tolu-arokodare-142230"],["Steven Berghuis","steven-berghuis-105565732777777"],["Daley Blind","daley-blind-105571906787213"],["Oliver Edvardsen","oliver-edvardsen-157353"],["Anton Gaaei","anton-gaaei-52894669879940"]],[]],["PSV","2026-27 现役",[["Matěj Kovář","matej-kovar-105806251028182"],["Nick Olij","nick-olij-104805"],["Mauro Júnior","mauro-junior-105748000526283"],["Lutsharel Geertruida","lutsharel-geertruida-105622104297336"],["Guus Til","guus-til-105627204566462"],["Jerdy Schouten","jerdy-schouten-105730283781167"],["Ivan Perišić","ivan-perisic-105553384740391"],["Alassane Pléa","alassane-plea-105807056253277"],["Ryan Flamingo","ryan-flamingo-105765985740481"],["Ricardo Pepi","ricardo-pepi-52850378026174"],["Sergiño Dest","sergino-dest-105567075042361"],["Dennis Man","dennis-man-105690823772820"],["Sano Kodai","sano-kodai-106762955019322"],["Sven Mijnans","sven-mijnans-52902991363734"],["Filip Kostić","filip-kostic-105556605974288"],["Paul Wanner","paul-wanner-105819941261863"],["Yarek Gąsiorowski","yarek-gasiorowski-105805982632234"],["Ruben van Bommel","ruben-van-bommel-162314"]],[]],["费耶诺德","2026-27 现役",[["Tjark Ernst","tjark-ernst-184832"],["Florian Kastenmeier","florian-kastenmeier-186516"],["Anis Hadj Moussa","anis-hadj-moussa-105839805501844"],["Watanabe Tsuyoshi","watanabe-tsuyoshi-106783356088205"],["Luciano Valente","luciano-valente-105895908488510"],["Mika Mármol","mika-marmol-105895640046646"],["Givairo Read","givairo-read-105896713807926"],["Sem Steijn","sem-steijn-105733505019562"],["Reiss Nelson","reiss-nelson-105897519074484"],["Jerry St. Juste","jerry-st-juste-107085"],["Thomas Beelen","thomas-beelen-147537"],["Oussama Targhalline","oussama-targhalline-143247"],["Charles Vanhoutte","charles-vanhoutte-123483"],["Gjivai Zechiël","gjivai-zechiel-52912655073911"],["Jordan Bos","jordan-bos-105868259646549"],["Jakub Moder","jakub-moder-142353"],["Nacho Ferri","nacho-ferri-170369"],["Gonçalo Borges","goncalo-borges-151805"]],[]],["本菲卡","2026-27 现役",[["Anatolii Trubin","anatolii-trubin-105695118751508"],["Samuel Soares","samuel-soares-141478"],["Vangelis Pavlidis","vangelis-pavlidis-105666127721494"],["Tomás Araújo","tomas-araujo-105752027091247"],["Jhon Durán","jhon-duran-105733505021391"],["João Palhinha","joao-palhinha-105573517470692"],["Rafa Silva","rafa-silva-70373307640807"],["Dodi Lukébakio","dodi-lukebakio-105636868243225"],["Fredrik Aursnes","fredrik-aursnes-105726525717468"],["Heorhii Sudakov","heorhii-sudakov-105819941250622"],["Andreas Schjelderup","andreas-schjelderup-105807056351139"],["Clément Lenglet","clement-lenglet-105748000511970"],["Enzo Barrenechea","enzo-barrenechea-105666396162629"],["Alexander Bah","alexander-bah-52875074070263"],["Jakub Kamiński","jakub-kaminski-105763032936523"],["Leandro Barreiro","leandro-barreiro-105757932648518"],["Gianluca Prestianni","gianluca-prestianni-153488"],["Alessandro Circati","alessandro-circati-151687"]],[]],["波尔图","欧冠冠军 2003-04",[["Vitor Baia","vitor-baia-87963614711291"],["Costinha","costinha-105901814049901"],["Deco","deco-87960930356735"],["Pedro Mendes","pedro-mendes-133466"],["Carlos Alberto","carlos-alberto-134478"]],["Paulo Ferreira","Ricardo Carvalho","Jorge Costa","Nuno Valente","Maniche","Dmitri Alenichev","Derlei","Benni McCarthy"]],["波尔图","2026-27 现役",[["Diogo Costa","diogo-costa-106740406415422"],["Cláudio Ramos","claudio-ramos-106531"],["Jakub Kiwior","jakub-kiwior-105659685290234"],["Samu Aghehowa","samu-aghehowa-105715788318084"],["Chris Smalling","chris-smalling-89131845721409"],["Alan Varela","alan-varela-105727599453203"],["Pepê","pepe-120322"],["Seko Fofana","seko-fofana-105579959919577"],["Victor Froholdt","victor-froholdt-166196"],["Nehuén Pérez","nehuen-perez-105634452328803"],["Jan Bednarek","jan-bednarek-105857253755853"],["André Silva","andre-silva-105810814413599"],["Gabri Veiga","gabri-veiga-105581033694253"],["Francisco Moura","francisco-moura-137267"],["Santiago Giménez","santiago-gimenez-105688139419608"],["Martim Fernandes","martim-fernandes-105845711080004"],["Borja Sainz","borja-sainz-105931073521719"],["Hwang In-Beom","hwang-in-beom-105713691131167"]],[]],["葡萄牙体育","2026-27 现役",[["Rui Silva","rui-silva-105554726926447"],["Kaique","kaique-151795"],["Gonçalo Inácio","goncalo-inacio-105727062580468"],["Maxi Araújo","maxi-araujo-105623178068407"],["Rodrigo Zalazar","rodrigo-zalazar-105895908490584"],["Eduardo Quaresma","eduardo-quaresma-105845711046290"],["Luis Suárez","luis-suarez-123749"],["Geny Catamo","geny-catamo-105816720032005"],["Zeno Debast","zeno-debast-105694045024296"],["Nuno Santos","nuno-santos-52867826297346"],["Nestory Irankunda","nestory-irankunda-170370"],["Sergi Altimira","sergi-altimira-105785044655780"],["Fotis Ioannidis","fotis-ioannidis-105839268602522"],["Luís Guilherme","luis-guilherme-105809472287911"],["Ibrahima Ba","ibrahima-ba-166545"],["Iván Fresneda","ivan-fresneda-151958"],["Mateo Tanlongo","mateo-tanlongo-141353"],["Georgios Vagiannidis","georgios-vagiannidis-133242"]],[]],["加拉塔萨雷","2026-27 现役",[["Uğurcan Çakır","ugurcan-cakir-106725105588480"],["Günay Güvenç","gunay-guvenc-53977806912067"],["Victor Osimhen","victor-osimhen-89135067033519"],["Rafael Leão","rafael-leao-89069031903601"],["Lucas Torreira","lucas-torreira-106798656890465"],["Davinson Sánchez","davinson-sanchez-106756512520356"],["Leroy Sané","leroy-sane-351845063168501"],["Barış Alper Yılmaz","baris-alper-yilmaz-106735574597166"],["Wilfried Singo","wilfried-singo-106779329558490"],["Yunus Akgün","yunus-akgun-106742822333706"],["Abdülkerim Bardakcı","abdulkerim-bardakci-105635526077219"],["Gabriel Sara","gabriel-sara-106793288192357"],["Mario Lemina","mario-lemina-105746121407146"],["İlkay Gündoğan","ilkay-gundogan-70377065722745"],["Aleksey Batrakov","aleksey-batrakov-173746"],["Ismail Jakobs","ismail-jakobs-105721962310542"],["Lesley Ugochukwu","lesley-ugochukwu-141475"],["Eren Elmalı","eren-elmali-105622372744961"]],[]],["费内巴切","2026-27 现役",[["Ederson Moraes","ederson-moraes-70377065723615"],["Mert Günok","mert-gunok-106742822244713"],["N'Golo Kanté","n-golo-kante-70373844552662"],["Mason Greenwood","mason-greenwood-106776376765788"],["Matteo Guendouzi","matteo-guendouzi-106779061108686"],["Milan Škriniar","milan-skriniar-106756512526918"],["Marco Asensio","marco-asensio-106757049390076"],["Vedat Muriqi","vedat-muriqi-106793288194328"],["Nathan Aké","nathan-ake-106792751262070"],["Romelu Lukaku","romelu-lukaku-106754901843130"],["Kerem Aktürkoğlu","kerem-akturkoglu-70375992075206"],["İsmail Yüksek","ismail-yuksek-105635526091457"],["Jayden Oosterwolde","jayden-oosterwolde-105712835502773"],["Néné Dorgeles","nene-dorgeles-105805177317196"],["İrfan Can Kahveci","irfan-can-kahveci-106792482887854"],["Nélson Semedo","nelson-semedo-106757049395352"],["Archie Brown","archie-brown-106798656929345"],["Mert Müldür","mert-muldur-105683307595895"]],[]],["凯尔特人","2026-27 现役",[["Sam Johnstone","sam-johnstone-105820478087097"],["Viljami Sinisalo","viljami-sinisalo-147596"],["Benjamin Nygren","benjamin-nygren-105836047369187"],["Kieran Tierney","kieran-tierney-70374918305221"],["C. Carter-Vickers","c-carter-vickers-70375723610294"],["Callum McGregor","callum-mcgregor-70375723603079"],["Alistair Johnston","alistair-johnston-143089"],["Auston Trusty","auston-trusty-52905407294775"],["Camilo Durán","camilo-duran-105931073573277"],["Liam Scales","liam-scales-147647"],["Jota","jota-128435"],["A.Oxlade Chamberlain","a-oxlade-chamberlain-105630962593862"],["Mika Baur","mika-baur-186108"],["Sebastian Tounekti","sebastian-tounekti-144894"],["Yang Hyun-Jun","yang-hyun-jun-52882053432338"],["Haissem Hassan","haissem-hassan-105898055952506"],["Anthony Ralston","anthony-ralston-70375723620946"],["Jordan Lotomba","jordan-lotomba-117804"]],[]],["博卡青年","2026-27 现役",[["Agustín Marchesín","agustin-marchesin-41546"],["Leandro Brey","leandro-brey-152717"],["Leandro Paredes","leandro-paredes-70374381367596"],["Miguel Merentiel","miguel-merentiel-52886885223821"],["Lautaro Di Lollo","lautaro-di-lollo-105826920588803"],["Lautaro Blanco","lautaro-blanco-141350"],["Santiago Ascacíbar","santiago-ascacibar-111074"],["Alan Velasco","alan-velasco-128960"],["Leandro Lozano","leandro-lozano-174613"],["Milton Delgado","milton-delgado-168983"],["Ayrton Costa","ayrton-costa-141098"],["Williams Alarcón","williams-alarcon-125022"],["Sebastián Villa","sebastian-villa-109637"],["Rodrigo Battaglia","rodrigo-battaglia-60687"],["Adam Bareiro","adam-bareiro-109739"],["Carlos Palacios","carlos-palacios-118699"],["Milton Giménez","milton-gimenez-143374"],["Marco Pellegrino","marco-pellegrino-136394"]],[]],["河床","解放者杯冠军 2018",[["Franco Armani","franco-armani-45674"],["Gonzalo Montiel","gonzalo-montiel-105692434378680"],["Milton Casco","milton-casco-47834"],["Enzo Perez","enzo-perez-186125"],["Exequiel Palacios","exequiel-palacios-105759543242768"],["Ignacio Fernandez","ignacio-fernandez-52782732209035"],["Lucas Pratto","lucas-pratto-40661"]],["Javier Pinola","Lucas Martinez Quarta","Leonardo Ponzio","Gonzalo Martinez","Juan Fernando Quintero","Rafael Santos Borre"]],["河床","2026-27 现役",[["Ezequiel Centurión","ezequiel-centurion-115651"],["Santiago Beltrán","santiago-beltran-160834"],["Nicolás Otamendi","nicolas-otamendi-105562511548181"],["Thiago Almada","thiago-almada-105745584614797"],["Ángel Correa","angel-correa-105639820978952"],["Mauro Arámbarri","mauro-arambarri-105807324704855"],["Aníbal Moreno","anibal-moreno-53971632912319"],["Gonzalo Montiel","gonzalo-montiel-105692434378680"],["L. Martínez Quarta","l-martinez-quarta-105579959920765"],["Sebastián Driussi","sebastian-driussi-53878217305707"],["Lautaro Rivero","lautaro-rivero-168964"],["Lucas Beltrán","lucas-beltran-105647605674207"],["Rafael Borré","rafael-borre-105690823759965"],["Marcos Acuña","marcos-acuna-105638478844821"],["Francisco Ortega","francisco-ortega-119793"],["Giovanni González","giovanni-gonzalez-104585"],["Tomás Galván","tomas-galvan-144664"],["Juan Portillo","juan-portillo-141145"]],[]],["弗拉门戈","解放者杯冠军 2019",[["Pablo Mari","pablo-mari-16884109"],["Willian Arao","willian-arao-106787382539421"],["Gerson","gerson-106793825048655"],["Everton Ribeiro","everton-ribeiro-106755438720293"],["Bruno Henrique","bruno-henrique-105661564251496"],["Gabriel Barbosa","gabriel-barbosa-106755975603591"]],["Diego Alves","Rafinha","Rodrigo Caio","Filipe Luis","Giorgian de Arrascaeta"]],["弗拉门戈","2026-27 现役",[["Agustín Rossi","agustin-rossi-105816451554136"],["Andrew","andrew-126883"],["G. de Arrascaeta","g-de-arrascaeta-89136946016341"],["Danilo","danilo-43989"],["Léo Pereira","leo-pereira-106787382554398"],["Samuel Lino","samuel-lino-106793825077033"],["Léo Ortiz","leo-ortiz-106755170353522"],["Lucas Paquetá","lucas-paqueta-70377602659516"],["Pedro","pedro-111408"],["Bruno Henrique","bruno-henrique-105661564251496"],["Jorginho","jorginho-59458"],["Alex Sandro","alex-sandro-105859401165777"],["Nicolás de la Cruz","nicolas-de-la-cruz-106755975663185"],["Emerson Royal","emerson-royal-106794361929632"],["Luiz Araújo","luiz-araujo-106755438787299"],["Ayrton Lucas","ayrton-lucas-105637941981067"],["Saúl Ñíguez","saul-niguez-105693508073481"],["Erick Pulgar","erick-pulgar-106794093438763"]],[]],["帕尔梅拉斯","2026-27 现役",[["Marcelo Lomba","marcelo-lomba-42274"],["Carlos Miguel","carlos-miguel-106787382621270"],["Gustavo Gómez","gustavo-gomez-106755707155132"],["Lucas Evangelista","lucas-evangelista-105628815123853"],["Marlon Freitas","marlon-freitas-106793825057470"],["Flaco López","flaco-lopez-106755975686702"],["Vitor Roque","vitor-roque-106744432971741"],["Paulinho","paulinho-117539"],["Andreas Pereira","andreas-pereira-105665322391597"],["Murilo","murilo-115061"],["Joaquín Piquerez","joaquin-piquerez-106755438820479"],["Jhon Arias","jhon-arias-106793556628791"],["Ramón Sosa","ramon-sosa-105839268615214"],["Mauricio","mauricio-132043"],["Felipe Anderson","felipe-anderson-106746043477580"],["Khellven","khellven-129511"],["Bruno Fuchs","bruno-fuchs-105842221380311"],["Emiliano Martínez","emiliano-martinez-147686"]],[]],["利雅得新月","2026-27 现役",[["Yassine Bounou","yassine-bounou-70380555394861"],["Mohammed Al Owais","mohammed-al-owais-105646330538469"],["Théo Hernández","theo-hernandez-70380018578068"],["Ollie Watkins","ollie-watkins-105579959930138"],["Rúben Neves","ruben-neves-106727253055244"],["S. Milinković-Savić","s-milinkovic-savic-70380018576191"],["Kalidou Koulibaly","kalidou-koulibaly-70373576118629"],["Gabriel Martinelli","gabriel-martinelli-89131577378214"],["C. Summerville","c-summerville-105710151140408"],["Salem Al Dawsari","salem-al-dawsari-106746899117047"],["Yusuf Akçiçek","yusuf-akcicek-106741748631921"],["Hassan Al Tambakti","hassan-al-tambakti-105646330623637"],["Mohamed Kanno","mohamed-kanno-105646330601026"],["Nasser Al Dawsari","nasser-al-dawsari-16892735"],["Mohammed Mahzari","mohammed-mahzari-16948447"],["Mohamed Meïté","mohamed-meite-16950554"],["Sultan Mandash","sultan-mandash-16907642"],["Moteb Al Harbi","moteb-al-harbi-16931592"]],[]],["利雅得胜利","2026-27 现役",[["Bento","bento-16906726"],["Nawaf Al Aqidi","nawaf-al-aqidi-16912943"],["Cristiano Ronaldo","cristiano-ronaldo-89135066911146"],["João Félix","joao-felix-70380555464064"],["Kingsley Coman","kingsley-coman-89069837151262"],["Iñigo Martínez","inigo-martinez-105592844759274"],["Mohamed Simakan","mohamed-simakan-16903935"],["Sadio Mané","sadio-mane-89137029898200"],["Samú Costa","samu-costa-105744510882009"],["Sultan Al Ghannam","sultan-al-ghannam-105735434402489"],["Ângelo","angelo-16918387"],["Abdulelah Al Amri","abdulelah-al-amri-105646330614320"],["Nawaf Boushal","nawaf-boushal-16940451"],["Ayman Yahya","ayman-yahya-16912948"],["Abdulrahman Ghareeb","abdulrahman-ghareeb-105646330601173"],["Sami Al Naji","sami-al-naji-16888946"],["Abdullah Al Hamddan","abdullah-al-hamddan-16913997"],["Abdullah Al Khaibari","abdullah-al-khaibari-16900351"]],[]],["迈阿密国际","2026-27 现役",[["Dayne St. Clair","dayne-st-clair-143025"],["Luis Barraza","luis-barraza-142708"],["Lionel Messi","lionel-messi-370537029180759"],["Rodrigo De Paul","rodrigo-de-paul-70374381382481"],["Casemiro","casemiro-42669"],["Germán Berterame","german-berterame-105623178031931"],["Luis Suárez","luis-suarez-89134261635137"],["Mateo Silvetti","mateo-silvetti-170765"],["Micael","micael-143528"],["Facundo Mura","facundo-mura-129364"],["Sergio Reguilón","sergio-reguilon-112523"],["Telasco Segovia","telasco-segovia-157971"],["David Ayala","david-ayala-132749"],["Yannick Bright","yannick-bright-168129"],["Tadeo Allende","tadeo-allende-105768670090055"],["Matías Galarza","matias-galarza-56162871554253"],["Maximiliano Falcón","maximiliano-falcon-109842"],["Gonzalo Luján","gonzalo-lujan-143641"]],[]],["巴西","五星巴西 2002",[["Cafu","cafu-87960930356685"],["Edmilson","edmilson-87963883146764"],["Roberto Carlos","roberto-carlos-89073595321804"],["Gilberto Silva","gilberto-silva-87963883146746"],["Ronaldinho Gaucho","ronaldinho-gaucho-89067152870864"],["Rivaldo","rivaldo-89072253144526"],["Kaka","kaka-87963346144942"],["Denilson","denilson-87963077840392"]],["Marcos","Lucio","Roque Junior","Kleberson","Ronaldo"]],["西班牙","世界杯冠军 2010",[["Iker Casillas","iker-casillas-87962272400212"],["Sergio Ramos","sergio-ramos-70374381329569"],["Gerard Pique","gerard-pique-88036897464767"],["Carles Puyol","carles-puyol-87960930356665"],["Sergio Busquets","sergio-busquets-88033407833768"],["Xabi Alonso","xabi-alonso-87960930356733"],["Xavi","xavi-87963614577506"],["Andres Iniesta","andres-iniesta-89138288136169"],["David Villa","david-villa-89062857776404"],["Fernando Torres","fernando-torres-87963077709936"],["Jesus Navas","jesus-navas-105581033561247"]],["Joan Capdevila","Pedro","Cesc Fabregas"]],["法国","世界杯冠军 1998",[["Lilian Thuram","lilian-thuram-88031797320416"],["Marcel Desailly","marcel-desailly-89138288270047"],["Bixente Lizarazu","bixente-lizarazu-87960930356667"],["Emmanuel Petit","emmanuel-petit-87963883146684"],["Christian Karembeu","christian-karembeu-88040655555524"],["Thierry Henry","thierry-henry-89139361874801"],["Robert Pires","robert-pires-87960930356749"]],["Fabien Barthez","Laurent Blanc","Didier Deschamps","Zinedine Zidane","Youri Djorkaeff","Stephane Guivarc'h","David Trezeguet"]],["阿根廷","世界杯冠军 2022",[["Emiliano Martinez","emiliano-martinez-70374381423316"],["Nahuel Molina","nahuel-molina-105556606038520"],["Cristian Romero","cristian-romero-70374112998064"],["Nicolas Otamendi","nicolas-otamendi-105562511548181"],["Nicolas Tagliafico","nicolas-tagliafico-105556605969020"],["Rodrigo De Paul","rodrigo-de-paul-70374381382481"],["Enzo Fernandez","enzo-fernandez-106722421241113"],["Alexis Mac Allister","alexis-mac-allister-106738258921279"],["Angel Di Maria","angel-di-maria-70374381359346"],["Lionel Messi","lionel-messi-370537029180759"],["Julian Alvarez","julian-alvarez-106735037705888"],["Lautaro Martinez","lautaro-martinez-89069300328561"],["Lisandro Martinez","lisandro-martinez-70373576133665"]],[]]];
/* 经典阵容：点选后把这些球员的 PESDB 链接填进批量添加框并自动读取 */
let clSel=new Set(),clClub='',clKind='';
function classicHTML(){
  const clubs=[...new Set(CLASSIC.map(x=>x[0]))],isNow=x=>x[1].includes('现役'),L=CLASSIC.map((x,k)=>[x,k]).filter(([x])=>(!clClub||x[0]===clClub)&&(!clKind||(clKind==='now')===isNow(x)));
  const nSel=[...clSel].reduce((a,k)=>a+CLASSIC[k][2].length,0);
  return `<div class="card"><h2>经典阵容 <span class="r hint">点选阵容（可多选），再点下方按钮自动填入链接并读取</span></h2>
  <div class="row" style="gap:6px;margin-bottom:8px">${[['','全部阵容'],['peak','巅峰 / 经典'],['now','2026-27 现役']].map(([k,l])=>`<button class="sm${clKind===k?' pri':''}" data-clkind="${k}">${l}</button>`).join('')}<span class="hint">共 ${CLASSIC.length} 套</span></div><div class="row" style="gap:6px;max-height:150px;overflow:auto"><button class="sm${clClub?'':' pri'}" data-clclub="">全部俱乐部</button>${clubs.map(c=>`<button class="sm${clClub===c?' pri':''}" data-clclub="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:8px;margin-top:10px;max-height:46vh;overflow:auto">${L.map(([x,k])=>{const on=clSel.has(k);return `<button data-clpick="${k}" style="white-space:normal;height:auto;line-height:1.5;text-align:left;align-items:flex-start;display:flex;flex-direction:column;gap:4px;padding:10px;border-radius:10px;border:1px solid ${on?'var(--ac)':'var(--line)'};background:${on?'color-mix(in srgb,var(--ac) 16%,transparent)':'transparent'}"><b>${on?'✓ ':''}${esc(x[0])} · ${esc(x[1])}</b><span class="hint">${x[2].length} 人：${esc(x[2].map(p=>p[0]).join('、'))}</span>${x[3].length?`<span class="hint" style="opacity:.7">没找到卡：${esc(x[3].join('、'))}</span>`:''}</button>`}).join('')}</div>
  <div class="row" style="margin-top:10px"><button class="pri" data-clgo${nSel&&!addBusy?'':' disabled'}>填入所选阵容并读取（${clSel.size} 套 / ${nSel} 人）</button><button class="sm" data-clclear${clSel.size?'':' disabled'}>清空选择</button><label class="hint" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="clAppend"> 追加到输入框（不勾选则替换）</label></div>
  <p class="hint" style="margin:8px 0 0">每名球员自动选 PESDB 上等级最高的卡（Big Time → Epic → Legendary → …，没有高级卡就用普通卡）。“2026-27 现役”取自 PESDB 当前名单，按能力选 2 名门将 + 16 名球员（拜仁在游戏里没有授权，按真实名单匹配）。“没找到卡”的球员在 PESDB 里查不到对应的卡（大多是 eFootball 没有授权），或者同名球员太多、无法确认是本人，所以没有放进去。</p></div>`}
function classicGo(){
  const seen=new Set(),lines=[];[...clSel].sort((a,b)=>a-b).forEach(k=>{const x=CLASSIC[k];lines.push(`# 【${x[0]} ${x[1]}】`);x[2].forEach(([n,u])=>{if(seen.has(u))return;seen.add(u);lines.push(`https://pesdb.net/efootball/players/${u}  # ${n}`)})});
  const ta=$('#addRaw'),app=($('#clAppend')||{}).checked;addRaw=(app&&ta&&ta.value.trim()?ta.value.trim()+'\n':'')+lines.join('\n');if(ta)ta.value=addRaw;(formMem.add=formMem.add||{}).addRaw=addRaw;
  toast(`已填入 ${seen.size} 名球员的链接，正在读取…`);return addScan()}
function vAdd(){
  const ok=addRecs.filter(r=>r.ok),have=new Set(S.tables.gameplayers.rows.map(r=>K(r[0])));
  return siteHTML()+classicHTML()+`<div class="card"><h2>批量添加球员 <span class="r hint">沿用原修改器的多站导入规则</span></h2>
  <p class="hint" style="margin-top:0">每行一条，可混合粘贴：<b>PESDATA / eFootBase / PlayToStar</b> 详情链接或纯数字卡号（经 PlayToStar 接口查询）、<b>PESDB 球员链接</b>（直接读取页面，失败时自动换用公共代理）、PlayToStar 详情 <b>JSON</b>，或直接粘贴一整页 <b>PESDB 文本</b>。只把卡号/链接发给这些网站，存档不会上传。</p>
  <textarea id="addRaw" style="min-height:150px" spellcheck="false" placeholder="https://pesdata.net/player/detail/106804025634652&#10;https://efootbase.com/players/7511/89138556575063&#10;https://pesdb.net/efootball/players/lionel-messi-89138556575063&#10;89138019805599">${esc(addRaw)}</textarea>
  <div class="row" style="margin-top:10px"><input type="file" id="addFile" multiple accept=".txt,.json"><button class="pri" data-add="scan"${addBusy?' disabled':''}>读取并预览</button><button data-add="stop"${addBusy?'':' disabled'}>停止</button><span class="hint" id="addStatus">${esc(addStatusText())}</span></div>
  <div class="hint" style="margin-top:12px;padding:10px 12px;border:1px dashed var(--line2);border-radius:10px;line-height:1.7"><b>一次收集一整页的链接：</b>把这个按钮拖到浏览器书签栏 → <a href="${ADD_BM}" class="tag ok" style="text-decoration:none;font-weight:700" onclick="event.preventDefault();alert('请把它拖到书签栏，在 PESDATA / eFootBase / PESDB 的球员列表页点一下使用')">73ML 收集球员链接</a><br>在 PESDATA、eFootBase 或 PESDB 的球员列表页（先按条件筛好）点一下这个书签，当前页所有球员链接就会复制好，粘到上面的框里。翻页后再点一次、接着往下粘就能多页累积，重复的卡会自动去掉。</div></div>
  ${addRecs.length?`<div class="card"><h2>预览 <span class="r hint">可添加 ${ok.filter(r=>r.sel&&!have.has(r.card)).length} 名</span></h2>
  <div class="row" style="margin:0 0 10px;gap:6px"><button class="sm${addView==='card'?' pri':''}" data-addview="card">卡面</button><button class="sm${addView==='table'?' pri':''}" data-addview="table">表格</button><span class="hint">点卡面图片看完整能力和技能；右上角勾选决定是否添加</span></div>
  ${addView==='card'?addCardsHTML(have):''}
  <div class="tbl" style="max-height:48vh;${addView==='card'?'display:none':''}"><table><thead><tr><th style="width:34px"></th><th>球员</th><th>位置</th><th>卡号</th><th class="n">OVR</th><th class="n">能力</th><th class="n">技能</th><th>国籍</th><th>风格</th><th>说明</th></tr></thead><tbody>
  ${addRecs.map((r,k)=>r.ok?`<tr><td><input type="checkbox" data-addsel="${k}"${r.sel&&!have.has(r.card)?' checked':''}${have.has(r.card)?' disabled':''}></td><td>${esc(r.name)}</td><td>${posChip(POS[r.pos])}</td><td class="mono">${esc(r.card)}</td><td class="n">${esc(r.ovr??'—')}</td><td class="n">${Object.keys(r.attrs||{}).length}/26</td><td class="n">${(r.skills||[]).length}${r.skillCount?'/'+r.skillCount:''}</td><td>${r.nat?esc(NAT[r.nat]||r.nat):'<span class="tag warn">缺</span>'}</td><td>${r.ps1||r.ps2?esc((PS1[r.ps1]||'')+(r.ps2?' / '+(PS2[r.ps2]||r.ps2):'')):'<span class="tag warn">缺</span>'}</td><td>${have.has(r.card)?'<span class="tag">已在存档</span>':'<span class="tag ok">可添加</span>'}</td></tr>`:`<tr><td></td><td colspan="8" class="muted">${esc(r.src)}</td><td><span class="tag bad">${esc(r.err)}</span></td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>新球员设置</h2><div class="f2">
   <div><label>CA</label><input type="number" id="addCa" value="180"></div><div><label>PA</label><input type="number" id="addPa" value="200"></div>
   <div><label>年龄（留空=沿用模板球员）</label><input type="number" id="addAge" placeholder="沿用"></div><div><label>周薪（千欧）</label><input type="number" id="addWage" value="20"></div><div><label>合同（年）</label><input type="number" id="addUntil" value="3"></div></div>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="addSquad" checked> 有空位时加入阵容名单（替补席），否则作为名单外预备</label>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="addMessi"> 显示拉满：OVR=255，26 项能力提到 120（实测游戏显示约 263）</label>
   <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="addAutoSave"> 添加完成后立即导出存档</label>
   <p class="hint">按卡号去重；以同位置（门将用门将、其他用非门将）的现有球员卡为模板克隆结构，再写入导入的能力、位置熟练度、技能（含标志位）、身高体重、国籍和风格；同时创建世界数据记录、关系与健康记录。全部操作可一次 Ctrl+Z 撤销。</p>
   <button class="pri" data-add="commit"${ok.some(r=>r.sel&&!have.has(r.card))?'':' disabled'} style="width:100%;padding:12px">添加所选球员</button></div>`:''}
  ${addLog.length?`<div class="card"><h2>日志</h2><pre class="mono hint" style="white-space:pre-wrap;max-height:30vh;overflow:auto;margin:0">${esc(addLog.join('\n'))}</pre></div>`:''}`;
}
let addStatus='等待读取';function addStatusText(){return addStatus}
function setAddStatus(t){addStatus=t;const el=$('#addStatus');if(el)el.textContent=t}
async function fetchText(url,proxy){const targets=proxy?[url,'https://api.allorigins.win/raw?url='+encodeURIComponent(url),'https://corsproxy.io/?url='+encodeURIComponent(url)]:[url];let last;
  for(const t of targets){try{const r=await fetch(t,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});if(r.ok)return await r.text();last=Error('HTTP '+r.status)}catch(e){last=e}}throw last||Error('无法读取')}
async function pesdbRecord(url){const m=url.match(/-(\d{4,16})(?:[/?#]|$)/)||url.match(/[?&]id=(\d{4,16})/);if(!m)throw Error('链接里没有卡号');const card=m[1];
  const html=await fetchText(url,true);if(!/<html|<!doctype|Player/i.test(html))throw Error('返回内容不是 PESDB 页面');
  const title=(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'';if(/\bdummy\b|\[\[NOT\s*USE\]\]/i.test(title))throw Error('测试占位卡，已跳过');
  const r=parsePesdb(pesdbText(html,card)),ex=pesdbExtra(html,card,url);
  const links=[...new DOMParser().parseFromString(html,'text/html').querySelectorAll('a[href]')].map(a=>{try{return new URL(a.getAttribute('href'),url).href}catch(e){return ''}});
  const posIds=links.map(u=>{const q=u.match(/[?&]pos(?:%5B0%5D|\[0\])=(\d+)/i);return q?Number(q[1]):null}).filter(v=>Number.isInteger(v)&&v>=0&&v<POS.length);
  if(!Number.isInteger(r.pos)&&posIds.length)r.pos=posIds[0];if(!r.secondary&&posIds.length>1)r.secondary=[...new Set(posIds.slice(1).map(v=>POS[v]))];
  const nl=links.map(u=>u.match(/[?&]nationality_id=(\d+)/i)).find(Boolean);if(r.nat==null&&nl)r.nat=+nl[1];
  const s1=links.map(u=>u.match(/[?&]playing_style(?:%5B0%5D|\[0\])=(\d+)/i)).find(Boolean),s2=links.map(u=>u.match(/[?&]playing_style_2(?:%5B0%5D|\[0\])=(\d+)/i)).find(Boolean);if(!r.ps1&&s1)r.ps1=+s1[1];if(!r.ps2&&s2)r.ps2=+s2[1];
  r.card=card;{const slug=decodeURIComponent(url.split(/[?#]/)[0].split('/').pop().replace(/-?\d{4,16}$/,'')).replace(/-/g,' ').trim().replace(/\b\w/g,c=>c.toUpperCase());r.name=(ex.name||'').trim()||slug||r.name}r.type=r.type||ex.type;
  if(Object.keys(r.attrs||{}).length<20)throw Error('能力字段不足 '+Object.keys(r.attrs||{}).length+'/26');if(!Number.isInteger(r.pos)||r.pos<0)throw Error('没读到主位置');return r}
async function addScan(){
  const raw=(($('#addRaw')||{}).value||'').trim();addRaw=raw;if(!raw)return toast('请先粘贴链接、卡号或 JSON',true);
  addRecs=[];addLog=[];addOpen=-1;addBusy=true;addHalt=false;render();
  const push=(r)=>{addRecs.push(r)},fail=(src,e)=>{push({ok:false,src:String(src).slice(0,140),err:e.message||String(e)})};
  const accept=(m,src)=>{if(addRecs.some(x=>x.ok&&x.card===String(m.card))){addLog.push('重复 '+m.card);return}push(Object.assign({ok:true,sel:true,src},m,{card:String(m.card)}))};
  try{
    if(/^[{\[]/.test(raw)){let data;try{data=[JSON.parse(raw)]}catch(e){data=raw.split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x))}const isEfb=d=>d&&typeof d==='object'&&('overall_rating' in d||'base_id' in d);for(const d0 of data.flat()){const list=d0&&Array.isArray(d0.data)?d0.data:(d0&&d0.data&&isEfb(d0.data)?[d0.data]:[d0]);for(const d of list)try{accept(isEfb(d)?efbRecord(d):multiRecord(d),isEfb(d)?'eFootBase JSON':'JSON')}catch(e){fail(d&&(d.playerId||d.id),e)}}}
    else{const toks=[...new Set(raw.split(/\r?\n/).map(l=>l.replace(/(^|\s)#.*$/,'').replace(/^\s*(=|【).*$/,'')).join('\n').split(/[\s,，;；]+/).filter(Boolean))];const looksText=toks.filter(t=>/^https?:|^\d{4,16}$/.test(t)).length<Math.min(3,toks.length*0.5)&&/Attacking|Offensive|Finishing|Low Pass/i.test(raw);
      if(looksText){const r=parsePesdb(raw);if(r.card&&Number.isInteger(r.pos)&&Object.keys(r.attrs).length>=20)accept(r,'粘贴文本');else fail('粘贴文本',Error('从文本里没读全卡号/位置/能力'))}
      else{const jobs=[];for(const t of toks){let pk='';if(/pesdb\.net\//i.test(t)){const m=t.match(/-(\d{4,16})(?:[/?#]|$)/)||t.match(/[?&]id=(\d{4,16})/)||t.match(/players\/(\d{4,16})(?:[/?#]|$)/);pk=m?m[1]:''}if(pk)jobs.push({kind:'pts',src:t,k:pk,pesdb:true});else if(/pesdb\.net\/efootball\/players\//i.test(t))jobs.push({kind:'pesdb',src:t});else{let k='';try{k=multiKey(t)}catch(e){}if(k)jobs.push({kind:'pts',src:t,k});else fail(t,Error('无法识别（需要详情链接或卡号）'))}}
        let i=0,done=0;const worker=async()=>{while(!addHalt&&i<jobs.length){const j=jobs[i++];setAddStatus(`正在读取 ${done}/${jobs.length}…`);
          try{if(j.kind==='pesdb')accept(await pesdbRecord(j.src),j.src);else{try{const r=await fetch('https://playtostar.com/api/players/'+j.k,{signal:AbortSignal.timeout(16000),credentials:'omit'});if(!r.ok)throw Error('PlayToStar HTTP '+r.status);accept(multiRecord(await r.json(),j.k),j.src)}catch(e1){if(j.pesdb)accept(await pesdbRecord(j.src),j.src);else throw e1}}}catch(e){fail(j.src,e)}done++}};
        await Promise.all([worker(),worker(),worker()]);if(addHalt)addLog.push(`已停止，未读取 ${jobs.length-done} 条`)}}
  }catch(e){fail('读取',e)}
  addBusy=false;const ok=addRecs.filter(r=>r.ok).length;setAddStatus(`读取完成：成功 ${ok} · 失败 ${addRecs.length-ok}`);render();
}
async function addCommit(){
  const have=new Set(S.tables.gameplayers.rows.map(r=>K(r[0])));const recs=addRecs.filter(r=>r.ok&&r.sel&&!have.has(r.card));if(!recs.length)return;
  const opt={ca:clampInt(bNumv('addCa',180),0,1e6),pa:clampInt(bNumv('addPa',200),0,1e6),age:bNumv('addAge',null),wage:clampInt(bNumv('addWage',20),0,1e6),until:clampInt(bNumv('addUntil',3),0,10),squad:$('#addSquad').checked,messi:$('#addMessi').checked};
  const auto=$('#addAutoSave').checked;
  if(!(await confirmDlg(`确定添加 ${recs.length} 名球员？\n\n${recs.slice(0,12).map(r=>r.name+' · '+POS[r.pos]).join('\n')}${recs.length>12?'\n…':''}`)))return;
  const res=addPlayers(recs,opt);addLog.push(`新增 ${res.added} 名，跳过 ${res.skipped} 名`,...(res.report||[]));render();toast(`已添加 ${res.added} 名球员，可 Ctrl+Z 一次撤销`);if(auto&&res.added)await saveFile();
}
function bNumv(id,d){const v=($('#'+id)||{}).value;return v===''||v==null?d:Number(v)}


/* ================= 事件 ================= */
function openPicker(){$('#file').click()}
document.addEventListener('click',async e=>{
  const t=e.target.closest('button,[data-open],[data-wedit],[data-wsort],tr.click,[data-tab]');if(!t)return;
  if(t.id==='btnOpen'||t.id==='btnOpen2')return openPicker();
  if(t.id==='btnSave')return saveFile();
  if(t.id==='btnUndo')return undo();
  if(!S)return;
  if(t.dataset.tab){tab=t.dataset.tab;closePlayer();render();window.scrollTo(0,0);return}
  if(t.dataset.close!==undefined)return closePlayer();
  if(t.dataset.open){return openPlayer(t.dataset.open)}
  if(t.dataset.fix){const f=fixMap.get(t.dataset.fix);if(f)f();return}
  if(t.dataset.fixall!==undefined){const iss=diagnose().filter(x=>x.fix&&x.sev!=='info');if(!iss.length)return;if(!(await confirmDlg('将依次执行以下修复：\n\n'+iss.map(x=>'• '+x.title+' → '+x.fix[0].label).join('\n')+'\n\n每一步都可以撤销。继续？')))return;iss.forEach(x=>{try{x.fix[0].fn()}catch(err){console.error(err)}});render();return toast(`已执行 ${iss.length} 项修复`)}
  if(t.dataset.bulk){const b=t.dataset.bulk,cards=IDX.cards;
    if(b==='formA')change('全队状态 A',['m:iml_form_v1'],()=>{const F=M('iml_form_v1');F.x=F.x||{};cards.forEach(c=>{F.x[c.card]=FORMV.A})});
    if(b==='heal')fixHealth(true,true);
    if(b==='morale')fixMorale(cards.map(c=>c.card),100);
    if(b==='pafix'){const is=cards.filter(c=>N(P(c.i)._iml_ca.pa)<N(P(c.i)._iml_ca.ca)).map(c=>c.i);if(!is.length)return toast('没有 PA 低于 CA 的球员');fixPaLow(is)}
    if(b==='contract')change('合同全部续到 5 年',cards.map(c=>'p'+c.i),()=>cards.forEach(c=>{P(c.i)._iml_contract.until=Math.max(5,N(P(c.i)._iml_contract.until))}));
    render();return}
  if(t.dataset.pdir!==undefined||t.id==='pdir'){pdesc=!pdesc;return render()}
  if(t.dataset.form&&curCard){const g=t.dataset.form;change(`${nameOf(IDX.byCard.get(curCard).i)} 状态 → ${g}`,['m:iml_form_v1'],()=>{const F=M('iml_form_v1');(F.x=F.x||{})[curCard]=FORMV[g]});return openPlayer(curCard,true)}
  if(t.dataset.heal!==undefined&&curCard){const card=curCard;change(`${nameOf(IDX.byCard.get(card).i)} 恢复体能`,['m:iml_health_v1'],()=>{const h=healthOf(card);if(h){h.fatigue=0;h.injury=null}});return render()}
  if(t.dataset.wsync!==undefined&&curCard){fixWorldSync([{c:IDX.byCard.get(curCard)}]);return}
  if(t.dataset.fitset&&curCard){const c=IDX.byCard.get(curCard),ps=t.dataset.fitset,ix=PFI[ps];change(`${nameOf(c.i)} ${ps} 熟练度`,['p'+c.i],()=>{const p=P(c.i),v=(N(p.parameters[ix])+1)%3;p.parameters[ix]=v;const B=p._careerplan_base_parameters;if(Array.isArray(B))B[ix]=v});return openPlayer(curCard,true)}
  if(t.dataset.cb&&curCard){const c=IDX.byCard.get(curCard),kind=t.dataset.cb,sc=$('#cbScope').value,list=(sc==='all'?ATTRS:ATTR_GROUPS.find(g=>g[0]===sc)[1]).map(x=>x[0]);
    const bm=$('#cbBMode').value,bv=Math.round(Number($('#cbBVal').value)||0),keep=$('#cbBKeep').value,dm=$('#cbDMode').value,dv=Math.round(Number($('#cbDVal').value)||0);
    const label={base:`基础值${bm==='set'?'设为':'增减'} ${bv}`,diff:`当前−基础${dm==='set'?'设为':'增减'} ${dv}`,zero:'差值清零',b2c:'基础值=当前值'}[kind];
    change(`${nameOf(c.i)} ${sc==='all'?'全部':sc+'类'}${label}`,['p'+c.i],()=>{const p=P(c.i),B=p._careerplan_base_parameters;if(!Array.isArray(B))throw Error('这名球员没有成长基础数组');
      for(const ix of list){const b0=N(B[ix]),c0=N(p.parameters[ix]),d0=c0-b0;
        if(kind==='base'){const nb=LA(p,bm==='set'?bv:b0+bv);B[ix]=nb;if(keep==='diff')p.parameters[ix]=LA(p,nb+d0)}
        else if(kind==='diff'){p.parameters[ix]=LA(p,b0+(dm==='set'?dv:d0+dv))}
        else if(kind==='zero'){p.parameters[ix]=LA(p,b0)}
        else if(kind==='b2c'){B[ix]=c0}}});
    return openPlayer(curCard,true)}
  if(t.dataset.setall&&curCard){const c=IDX.byCard.get(curCard),v=Math.round(+$('#setAllV').value||0),add=t.dataset.setall==='add',sync=$('#syncBase')?.checked;
    change(`${nameOf(c.i)} 全部能力${add?'+':'='}${v}`,['p'+c.i],()=>{const p=P(c.i),B=p._careerplan_base_parameters;ATTRS.forEach(([ix])=>{const old=N(p.parameters[ix]),nv=LA(p,add?old+v:v);p.parameters[ix]=nv;if(sync&&Array.isArray(B))B[ix]=Math.max(0,N(B[ix])+nv-old)})});return openPlayer(curCard,true)}
  if(t.dataset.bake!==undefined&&curCard){const c=IDX.byCard.get(curCard);change(`${nameOf(c.i)} 训练加成转永久`,['p'+c.i],()=>{const p=P(c.i),perm=p._iml_perm=p._iml_perm||{},B=p._careerplan_base_parameters;for(const m of p._iml_mods||[]){const key='xray-bake-'+(m.id||'mod')+'-'+Date.now().toString(36);perm[key]=m.deltas||{}}p._iml_mods=[];});toast('已把临时加成登记为永久变化，当前能力值不变');return openPlayer(curCard,true)}
  if(t.dataset.rmode){rmode=t.dataset.rmode;return render()}
  if(t.dataset.bsel){const V=bVisible().map(x=>x.c.card),m=t.dataset.bsel;if(m==='vis'){const all=V.length&&V.every(c=>bSel.has(c));V.forEach(c=>all?bSel.delete(c):bSel.add(c))}else if(m==='all')IDX.cards.forEach(c=>bSel.add(c.card));else if(m==='inv')V.forEach(c=>bSel.has(c)?bSel.delete(c):bSel.add(c));else bSel.clear();return render()}
  if(t.dataset.bselg){playerRows().forEach(x=>{if(PGRP(x.pos)===t.dataset.bselg)bSel.add(x.c.card)});return render()}
  if(t.dataset.bpreset)return presetApply(t.dataset.bpreset);
  if(t.dataset.bpdel)return presetDel(t.dataset.bpdel);
  if(t.dataset.bpsave!==undefined)return presetSave();
  if(t.dataset.bpedit)return presetFill(presetsMine().find(x=>x.id===t.dataset.bpedit));
  if(t.dataset.bpnew!==undefined)return presetFill(null);
  if(t.dataset.bop)return batchOp(t.dataset.bop);
  if(t.dataset.bnk){const k=t.dataset.bnk;bNative.has(k)?bNative.delete(k):bNative.add(k);return render()}
  if(t.dataset.bnat){if(t.dataset.bnat==='none')bNative.clear();else $$('[data-bnk]').forEach(b=>bNative.add(b.dataset.bnk));return render()}
  if(t.dataset.bas){const id=+t.dataset.bas,j=bAddl.indexOf(id);if(j>=0)bAddl.splice(j,1);else if(bAddl.length>=5)return toast('附加技能最多 5 项',true);else bAddl.push(id);return render()}
  if(t.dataset.basClear!==undefined){bAddl=[];return render()}
  if(t.dataset.addview){addView=t.dataset.addview;return render()}
  if(t.dataset.addopen!==undefined){addOpen=+t.dataset.addopen;return render()}
  if(t.dataset.sitetab!==undefined){siteTab=t.dataset.sitetab;return render()}
  if(t.dataset.site){const st=SITES.find(x=>x[0]===t.dataset.site);const q=(($('#siteQ')||{}).value||'').trim();efbQ=q;if(q&&navigator.clipboard)navigator.clipboard.writeText(q).catch(()=>{});window.open(st[2],'_blank','noopener');if(q)toast(`已复制「${q}」，在 ${st[1]} 的搜索框里粘贴即可`);return}
  if(t.dataset.add==='efb')return efbSearch(1);
  if(t.dataset.add==='efbmore')return efbSearch(efbPage+1);
  if(t.dataset.add==='efball'){const have=new Set(S.tables.gameplayers.rows.map(r=>K(r[0])));return efbAdd(efbRes.filter(r=>!have.has(r.card)))}
  if(t.dataset.efbadd!==undefined)return efbAdd([efbRes[+t.dataset.efbadd]]);
  if(t.dataset.add==='scan')return addScan();
  if(t.dataset.clpick){const k=+t.dataset.clpick;clSel.has(k)?clSel.delete(k):clSel.add(k);return render()}
  if(t.dataset.clclub!==undefined){clClub=t.dataset.clclub;return render()}
  if(t.dataset.clkind!==undefined){clKind=t.dataset.clkind;return render()}
  if(t.dataset.clgo!==undefined)return classicGo();
  if(t.dataset.clclear!==undefined){clSel.clear();return render()}
  if(t.dataset.add==='stop'){addHalt=true;return}
  if(t.dataset.add==='commit')return addCommit();
  if(t.dataset.wsort){const k=t.dataset.wsort;if(wq.sort===k)wq.desc=!wq.desc;else{wq.sort=k;wq.desc=!['name','club','age'].includes(k)}return render()}
  if(t.dataset.wpage){wq.page=Math.max(0,wq.page+(+t.dataset.wpage));render();return window.scrollTo(0,0)}
  if(t.dataset.wpreset){if(t.dataset.wpreset==='gem')Object.assign(wq,{maxAge:'21',minPa:'180',sort:'pa',desc:true,page:0});else Object.assign(wq,{q:'',lg:'',grp:'',minPa:'',maxAge:'',sort:'pa',desc:true,page:0});return render()}
  if(t.dataset.wedit){const [k,pid]=t.dataset.wedit.split('|');return editWorld(k,pid)}
  if(t.dataset.sptAll!==undefined){change('全部主罚设为队长',['sq'],()=>{const ms=SQ().squad_data.squad_gameplan.match_plan_settings;ms.set_piece_taker=(ms.set_piece_taker||[]).map(()=>N(ms.captain))});return render()}
  if(t.dataset.prune!==undefined){if(await confirmDlg('确定删除其他生涯的逐场评分、评分轮次和比赛遥测？\n\n当前生涯 '+IDX.scope+' 的数据会完整保留。保存前可以撤销。'))prune();return}
  if(t.dataset.rawfmt!==undefined){const ta=$('#rawTxt');if(!ta)return;try{ta.value=JSON.stringify(parseX(ta.value),null,1);$('#rawInfo').textContent='✓ JSON 格式正确'}catch(err){$('#rawInfo').textContent='✗ '+err.message}return}
  if(t.dataset.rawapply!==undefined){const ta=$('#rawTxt');if(!ta)return;let o;try{o=parseX(ta.value)}catch(err){return toast('JSON 格式错误：'+err.message,true)}const k=rawKey;change('原始 JSON 编辑：'+k,[k],()=>{cache.set(k,o)});if(k==='sq'||k.startsWith('m:iml_world')||k==='m:iml_finance_v1')buildIdx();worldCache=null;ratingsIdx=null;render();return toast('已应用到 '+k)}
});
document.addEventListener('change',e=>{const t=e.target;if(!S)return;
  if(t.closest('#psheet')&&curCard&&(t.dataset.attr||t.dataset.base||t.dataset.diff||t.dataset.pf||t.dataset.pp||t.dataset.rel||t.dataset.num!==undefined||t.dataset.mainpos!==undefined))return editPlayerField(curCard,t);
  if(t.id==='psort'){psort=t.value;pdesc=!['name','num','slot','pos'].includes(psort);return render()}
  if(t.id==='wlg'){wq.lg=t.value;wq.page=0;return render()}
  if(t.id==='wgrp'){wq.grp=t.value;wq.page=0;return render()}
  if(t.id==='wminpa'){wq.minPa=t.value;wq.page=0;return render()}
  if(t.id==='wmaxage'){wq.maxAge=t.value;wq.page=0;return render()}
  if(t.id==='limToggle'){limOn=t.checked;try{localStorage.setItem('xray_lim_v3',limOn?'1':'0')}catch(e){}toast(limOn?'已开启数值限制':'已关闭数值限制，写入超范围数值可能导致游戏显示异常',!limOn);return render()}
  if(t.id==='rawSel'){rawKey=t.value;return render()}
  if(t.dataset.bpick){t.checked?bSel.add(t.dataset.bpick):bSel.delete(t.dataset.bpick);return render()}
  if(t.dataset.bselall!==undefined){bVisible().forEach(x=>t.checked?bSel.add(x.c.card):bSel.delete(x.c.card));return render()}
  if(t.id==='bgrp'){bgrp=t.value;return render()}
  if(t.id==='bscope'){bscope=t.value;return render()}
  if(t.dataset.addsel){addRecs[+t.dataset.addsel].sel=t.checked;return render()}
  if(t.id==='addFile'){Promise.all([...t.files].map(f=>f.text())).then(a=>{addRaw=a.join('\n');const ta=$('#addRaw');if(ta)ta.value=addRaw;(formMem.add||{}).addRaw=addRaw}).catch(err=>toast(err.message,true));return}
  if(t.dataset.cap!==undefined){const v=+t.value;change('设置队长 → 槽位 '+v,['sq'],()=>{SQ().squad_data.squad_gameplan.match_plan_settings.captain=v});return render()}
  if(t.dataset.spt!==undefined){const k=+t.dataset.spt,v=+t.value;change(`${SPT_LABEL[k]} → 槽位 ${v}`,['sq'],()=>{SQ().squad_data.squad_gameplan.match_plan_settings.set_piece_taker[k]=v});return render()}
});
let sT=0;document.addEventListener('input',e=>{const t=e.target;if(t.id==='addRaw')addRaw=t.value;if(e.isComposing)return;
  if(t.id==='pq'||t.id==='wq'||t.id==='bq'||t.id==='bNq'){clearTimeout(sT);const id=t.id;sT=setTimeout(()=>{const el=document.getElementById(id);if(!el)return;if(id==='pq')pq=el.value;else if(id==='bq')bq=el.value;else if(id==='bNq')bNq=el.value;else{wq.q=el.value;wq.page=0}const a=el.selectionStart;render();const n=document.getElementById(id);if(n){n.focus();try{n.setSelectionRange(a,a)}catch(x){}}},160)}});
document.addEventListener('compositionend',e=>{if(/^(pq|wq|bq|bNq)$/.test(e.target.id))e.target.dispatchEvent(new Event('input',{bubbles:true}))});
$('#file').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)loadFile(f)});
document.addEventListener('keydown',e=>{const mod=e.ctrlKey||e.metaKey,k=(e.key||'').toLowerCase();if(document.querySelector('.dlg'))return;
  if(e.target&&e.target.id==='efbQ'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();return efbSearch(1)}
  if(mod&&k==='s'){e.preventDefault();return saveFile()}if(mod&&k==='o'){e.preventDefault();return openPicker()}
  if(mod&&k==='z'&&!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName||'')){e.preventDefault();return undo()}
  if(e.key==='Escape'&&curCard)return closePlayer();
  if(e.altKey&&!mod&&/^[1-9]$/.test(e.key)&&S){e.preventDefault();tab=TABS[+e.key-1][0];closePlayer();render()}});
{let n=0;const isF=e=>[...((e.dataTransfer||{}).types||[])].includes('Files');
document.addEventListener('dragenter',e=>{if(!isF(e))return;e.preventDefault();n++;document.body.classList.add('dragging')});
document.addEventListener('dragleave',e=>{if(!isF(e))return;n=Math.max(0,n-1);if(!n)document.body.classList.remove('dragging')});
document.addEventListener('dragover',e=>{if(isF(e))e.preventDefault()});
document.addEventListener('drop',e=>{if(!isF(e))return;e.preventDefault();n=0;document.body.classList.remove('dragging');const f=[...e.dataTransfer.files].find(x=>/\.imlsave$/i.test(x.name))||e.dataTransfer.files[0];if(f)loadFile(f)});}
window.addEventListener('beforeunload',e=>{if(S&&dirty.size&&editSeq!==savedSeq){e.preventDefault();e.returnValue=''}});
$('#toast').addEventListener('click',()=>$('#toast').className='');
render();
window.__xray={get S(){return S},P,M,SQ,IDX:()=>IDX,diagnose,removePlayers,render,toast,confirmDlg,K,buildIdx};
})();

;
/*ML73_V141*/
/* ===== 73ML X-Ray 轻壳层：玻璃 UI / 景深 / 弹幕 / 交流群 / 反馈 / 导入提示 ===== */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function copyText(t) {
    var b = bridge();
    if (b && typeof b.copyText === 'function') { try { b.copyText(t); return true; } catch (e) { } }
    try { if (navigator.clipboard) { navigator.clipboard.writeText(t); return true; } } catch (e) { }
    return false;
  }
  function openUrl(u) {
    var b = bridge();
    if (b && typeof b.openInApp === 'function') { try { b.openInApp(u); return; } catch (e) { } }
    if (b && typeof b.openExternal === 'function') { try { b.openExternal(u); return; } catch (e) { } }
    try { W.open(u, '_blank'); } catch (e) { }
  }

  var QQ1 = '1136614140', QQ2 = '1139610167', MAIL = '551567790@qq.com';
  var QQ1_LINK = 'https://qun.qq.com/universal-share/share?ac=1&authKey=fB67aHxDI6B2%2F4jeMs6YjjzQro7iCKtOmVcMlmLuIRxj4txWCCF2y15OcQUzTtGK&busi_data=eyJncm91cENvZGUiOiIxMTM2NjE0MTQwIiwidG9rZW4iOiJuOGFad2NpQXQ5dGNYZTFYcGFobytUbzhnSHd3Ynd0aWlNVGFBUk8vMlpOQk9oNkV1bDFEWUEwTThaYm5tK0I1IiwidWluIjoiNTUxNTY3NzkwIn0%3D&data=ujSydH1Y4ffM3RIdmTHV7hi3qt3BYFnyOt52vdIZ894adjVGYfmUswwIZFSzu5QcWEW01tZenrgJNVBz_0ZHlg&svctype=4&tempid=h5_group_info';
  var QQ2_LINK = 'https://qun.qq.com/universal-share/share?ac=1&authKey=UOQa1UY8CESMvcCevG%2FJZBC491ynLwG0QouwEGJVF%2BNAJkdVTg83s0PwC%2FTUNUiP&busi_data=eyJncm91cENvZGUiOiIxMTM5NjEwMTY3IiwidG9rZW4iOiJ1QTl6Sk4rZnpQaEJ2WlhpTFl6bXBYc3hNQzc2WWxKMnJUSnpienhKNjByeXF5RUF4ek4rSWVKcC9jQ012N0toIiwidWluIjoiNTUxNTY3NzkwIn0%3D&data=kMmzujqhGc97k4Y8SKaY1bu5b627DFDT4vWZaUMjALyi_tkeNueieCp5GgLjLOC_D0lPVZGIc4B1siEzk3EYww&svctype=4&tempid=h5_group_info';
  var NOTICE = '本软件仅供学习交流使用，请勿用于商业用途，倒狗 sm！发现倒狗请谴责他';
  var LOAD_TIP = '数值固好，请勿入魔，小心炸档，欲哭无泪';

  function css() {
    if ($('ml73ShellCss')) return;
    var st = document.createElement('style');
    st.id = 'ml73ShellCss';
    st.textContent =
      '#ml73Splash{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;flex-direction:column;' +
      'background:radial-gradient(circle at 50% 40%,#1a2340,#07090f 70%);animation:ml73Splash 2.6s ease forwards;pointer-events:none}' +
      '#ml73Splash b{font-size:40px;letter-spacing:6px;color:#eaf1ff;text-shadow:0 0 22px rgba(110,160,255,.65)}' +
      '#ml73Splash span{margin-top:10px;font-size:12.5px;color:#8fa6c8;letter-spacing:2px}' +
      '@keyframes ml73Splash{0%{opacity:0;transform:scale(.9)}25%{opacity:1;transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:scale(1.06)}}' +
      '#ml73Marquee{position:fixed;left:0;right:0;bottom:calc(56px + env(safe-area-inset-bottom,0px));z-index:9990;overflow:hidden;' +
      'background:linear-gradient(90deg,rgba(20,26,40,.92),rgba(10,14,22,.92));border-top:1px solid rgba(120,150,200,.25);' +
      'padding:5px 0;pointer-events:none;backdrop-filter:blur(12px)}' +
      '#ml73Marquee div{display:inline-block;white-space:nowrap;font-size:12px;color:#ffd479;animation:ml73Mq 26s linear infinite}' +
      '#ml73Marquee span{padding:0 40px}' +
      '#ml73Marquee .ml73-red{color:#ff5d5d;font-weight:700;text-shadow:0 0 8px rgba(255,80,80,.35)}' +
      '@keyframes ml73Mq{from{transform:translateX(0)}to{transform:translateX(-50%)}}' +
      // 右下角悬浮按钮
      '#ml73Fab{position:fixed;right:12px;bottom:calc(110px + env(safe-area-inset-bottom,0px));z-index:9995;' +
      'width:46px;height:46px;border-radius:50%;border:1px solid rgba(140,180,255,.35);' +
      'background:rgba(16,22,34,.85);backdrop-filter:blur(12px);color:#9fd8ff;font-size:20px;line-height:44px;text-align:center;' +
      'box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer}' +
      // 面板
      '#ml73Panel{position:fixed;inset:0;z-index:100000;background:rgba(4,7,12,.72);backdrop-filter:blur(6px);' +
      'display:none;align-items:center;justify-content:center;padding:18px}' +
      '#ml73Panel.on{display:flex}' +
      '#ml73Panel .box{width:100%;max-width:360px;max-height:88vh;overflow:auto;background:linear-gradient(160deg,#18202f,#0d1320);' +
      'border:1px solid rgba(140,180,255,.2);border-radius:18px;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,.55)}' +
      '#ml73Panel h3{margin:0 0 10px;font-size:16px;color:#e8f0ff}' +
      '#ml73Panel .row{display:flex;gap:8px;align-items:center;margin:8px 0}' +
      '#ml73Panel .row b{flex:1;font-size:16px;color:#7fd1ff;letter-spacing:1px}' +
      '#ml73Panel button{padding:9px 12px;border-radius:10px;border:1px solid rgba(140,180,255,.25);' +
      'background:rgba(255,255,255,.08);color:#e8f0ff;font-size:13px;cursor:pointer}' +
      '#ml73Panel button.primary{background:linear-gradient(145deg,#00d97e,#08a76a);color:#04241a;border:0;font-weight:700}' +
      '#ml73Panel .note{font-size:12.5px;color:#8fa0b6;line-height:1.6;margin-top:10px}' +
      '#ml73Panel .warn{padding:10px;border-radius:12px;background:rgba(255,90,90,.1);border:1px solid rgba(255,120,120,.35);' +
      'color:#ffb3b3;font-size:12px;margin-top:12px}' +
      '#ml73LoadTip{position:fixed;inset:0;z-index:100002;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(4,7,12,.74);backdrop-filter:blur(6px);padding:22px}' +
      '#ml73LoadTip .box{max-width:340px;width:100%;background:linear-gradient(160deg,#1a2233,#0e1420);' +
      'border:1px solid rgba(255,180,72,.35);border-radius:18px;padding:20px 18px;box-shadow:0 18px 50px rgba(0,0,0,.5)}' +
      '#ml73LoadTip h3{margin:0 0 10px;font-size:16px;color:#ffcf85}' +
      '#ml73LoadTip p{margin:0;font-size:14.5px;line-height:1.75;color:#ffe6c2}' +
      '#ml73LoadTip button{margin-top:16px;width:100%;padding:12px;border-radius:12px;border:0;' +
      'background:#ffb648;color:#241703;font-size:15px;font-weight:700}' +
      // 景深模式：把页面卡片改成半透明毛玻璃
      'body.ml73-dof .card,body.ml73-dof .panel,body.ml73-dof .box{' +
      'background:rgba(8,12,20,.34)!important;backdrop-filter:blur(22px) saturate(150%)!important;' +
      '-webkit-backdrop-filter:blur(22px) saturate(150%)!important;border-color:rgba(140,180,255,.16)!important;' +
      'box-shadow:0 12px 34px rgba(0,0,0,.4)!important}' +
      'body.ml73-dof .card h3,body.ml73-dof .card .note,body.ml73-dof p,body.ml73-dof span,body.ml73-dof label,' +
      'body.ml73-dof td,body.ml73-dof th{text-shadow:0 1px 2px rgba(0,0,0,.6)}' +
      'body.ml73-dof input,body.ml73-dof select,body.ml73-dof textarea{background:rgba(10,16,26,.5)!important}' +
      'body{padding-bottom:calc(120px + env(safe-area-inset-bottom,0px))!important}';
    document.head.appendChild(st);
  }

  function splash() {
    if ($('ml73Splash')) return;
    var d = document.createElement('div');
    d.id = 'ml73Splash';
    d.innerHTML = '<b>73ML</b><span>存档透视修改器 · X-Ray</span>';
    document.body.appendChild(d);
    setTimeout(function () { try { d.remove(); } catch (e) { } }, 3000);
  }

  function marquee() {
    if ($('ml73Marquee')) return;
    var d = document.createElement('div');
    d.id = 'ml73Marquee';
    var one = '<span>' + LOAD_TIP + '</span><span class="ml73-red">' + NOTICE + '</span>' +
      '<span>QQ群 1：' + QQ1 + '</span><span>QQ群 2：' + QQ2 + '</span><span>反馈邮箱：' + MAIL + '</span>';
    d.innerHTML = '<div>' + one + one + '</div>';
    document.body.appendChild(d);
  }


  function keepSquadOnly() {
    var xr = W.__xray;
    if (!xr || !xr.S || !xr.S.tables) { toast('先打开一个存档'); return; }
    try {
      var sq = xr.SQ();
      var list = ((sq && sq.squad_data && sq.squad_data.player_list) || []);
      var keep = {};
      list.forEach(function (e) { try { keep[xr.K(e.gameplayer_id.id)] = 1; } catch (err) { } });
      var rows = (xr.S.tables.gameplayers || {}).rows || [];
      var del = [];
      rows.forEach(function (r) { if (!keep[xr.K(r[0])]) del.push(xr.K(r[0])); });
      if (!del.length) { toast('没有需要删除的球员'); return; }
      var msg = '确定只保留大名单（' + list.length + ' 人），删除其余 ' + del.length + ' 名球员吗？\n\n会同时清理他们的阵容引用、世界名单、关系与健康记录。\n删除后可用「撤销」恢复。';
      var go = function (ok) {
        if (!ok) return;
        try {
          var n = xr.removePlayers(del);
          xr.render();
          toast('已删除 ' + n + ' 名非大名单球员');
        } catch (e) { toast('删除失败：' + (e.message || e)); }
      };
      var ret = xr.confirmDlg(msg);
      if (ret && ret.then) ret.then(go); else go(!!ret);
    } catch (e) { toast('操作异常：' + (e.message || e)); }
  }

  function panel() {
    if ($('ml73Panel')) return;
    var fab = document.createElement('button');
    fab.id = 'ml73Fab';
    fab.type = 'button';
    fab.textContent = '⋯';
    document.body.appendChild(fab);

    var p = document.createElement('div');
    p.id = 'ml73Panel';
    p.innerHTML = '<div class="box"><h3>👥 加入交流群 / 反馈</h3>' +
      '<div class="note" style="margin-top:14px"><b style="color:#e8f0ff">存档清理</b></div>' +
      '<div class="row"><button id="ml73KeepSquad" type="button" style="flex:1">只保留本阵容球员</button></div>' +
      '<div class="note">会删除本阵容名单以外的所有球员（阵容、世界名单、关系、健康记录一并清理）。' +
      '删之前先确认，删错了可用左上角「↶ 撤销」。</div>' +
      '<div class="row"><span>一群</span><b>' + QQ1 + '</b>' +
      '<button class="primary" data-join="1" type="button">加入</button>' +
      '<button data-copy="' + QQ1 + '" type="button">复制</button></div>' +
      '<div class="row"><span>二群</span><b>' + QQ2 + '</b>' +
      '<button class="primary" data-join="2" type="button">加入</button>' +
      '<button data-copy="' + QQ2 + '" type="button">复制</button></div>' +
      '<div class="note">问题反馈：<b>' + MAIL + '</b><br>点下面按钮用邮件 App 打开，收件人已填好。</div>' +
      '<div class="row" style="margin-top:10px">' +
      '<button class="primary" id="ml73MailBtn" type="button" style="flex:1">写邮件反馈</button>' +
      '<button data-copy="' + MAIL + '" type="button">复制邮箱</button></div>' +
      '<div class="row"><button id="ml73DofBtn" type="button" style="flex:1">景深：开</button></div>' +
      '<div class="warn">' + NOTICE + '</div>' +
      '<div class="row" style="margin-top:10px"><button id="ml73PanelClose" type="button" style="flex:1">关闭</button></div>' +
      '</div>';
    document.body.appendChild(p);

    fab.addEventListener('click', function () { p.classList.add('on'); });
    p.addEventListener('click', function (e) { if (e.target === p) p.classList.remove('on'); });
    $('ml73PanelClose').addEventListener('click', function () { p.classList.remove('on'); });
    [].forEach.call(p.querySelectorAll('[data-copy]'), function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-copy');
        toast(copyText(v) ? ('已复制 ' + v) : ('复制失败：' + v));
      });
    });
    [].forEach.call(p.querySelectorAll('[data-join]'), function (b) {
      b.addEventListener('click', function () {
        openUrl(b.getAttribute('data-join') === '1' ? QQ1_LINK : QQ2_LINK);
      });
    });
    var keepBtn = $('ml73KeepSquad');
    if (keepBtn) keepBtn.addEventListener('click', function () { keepSquadOnly(); });
    $('ml73MailBtn').addEventListener('click', function () {
      var url = 'mailto:' + MAIL + '?subject=' + encodeURIComponent('73ML 问题反馈') + '&body=' + encodeURIComponent('（在这里写问题：哪一步 / 哪个存档 / 看到什么）');
      var b = bridge();
      if (b && typeof b.openExternal === 'function') { try { b.openExternal(url); return; } catch (e) { } }
      if (b && typeof b.shareMail === 'function') { try { b.shareMail(MAIL, '73ML 问题反馈', '（在这里写问题）'); return; } catch (e) { } }
      toast('请手动发到 ' + MAIL);
    });
    var dofOn = true;
    try { dofOn = localStorage.getItem('73ml.dofOn') !== '0'; } catch (e) { }
    function paint() {
      document.body.classList.toggle('ml73-dof', dofOn);
      $('ml73DofBtn').textContent = '景深：' + (dofOn ? '开' : '关');
    }
    $('ml73DofBtn').addEventListener('click', function () {
      dofOn = !dofOn;
      try { localStorage.setItem('73ml.dofOn', dofOn ? '1' : '0'); } catch (e) { }
      paint();
    });
    paint();
  }

  function importTip() {
    if ($('ml73LoadTip')) { try { $('ml73LoadTip').remove(); } catch (e) { } }
    var d = document.createElement('div');
    d.id = 'ml73LoadTip';
    d.innerHTML = '<div class="box"><h3>⚠️ 温馨提示</h3>' +
      '<p>' + LOAD_TIP + '</p>' +
      '<div style="margin-top:10px;font-size:12.5px;color:#8fa0b6">改得太猛游戏可能判存档无效，建议改完先核对再导出。</div>' +
      '<button id="ml73LoadTipOk" type="button">我知道了</button></div>';
    document.body.appendChild(d);
    $('ml73LoadTipOk').addEventListener('click', function () { try { d.remove(); } catch (e) { } });
  }

  function hookInputs() {
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.tagName === 'INPUT' && (t.type || '').toLowerCase() === 'file' && t.files && t.files[0]) {
        setTimeout(importTip, 600);
      }
    }, true);
  }


  function iosFileFix() {
    var inp = $('file'), btn = $('btnOpen');
    if (!inp) return;
    // iOS Safari 对 hidden 的文件框 + JS click() 支持不稳定：让真输入框直接盖在「打开」按钮上
    inp.removeAttribute('hidden');
    var host = btn && btn.parentNode;
    if (host) {
      try {
        if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
        inp.style.position = 'absolute';
        inp.style.left = btn.offsetLeft + 'px';
        inp.style.top = btn.offsetTop + 'px';
        inp.style.width = btn.offsetWidth + 'px';
        inp.style.height = btn.offsetHeight + 'px';
        inp.style.opacity = '0';
        inp.style.cursor = 'pointer';
        inp.style.zIndex = '60';
      } catch (e) { }
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.id === 'ml73KeepSquadInline') { e.preventDefault(); keepSquadOnly(); return; }
      t = t.parentNode;
    }
  }, true);

  function init() {
    try { css(); } catch (e) { }
    try { splash(); } catch (e) { }
    try { marquee(); } catch (e) { }
    try { panel(); } catch (e) { }
    try { hookInputs(); } catch (e) { }
    try { iosFileFix(); } catch (e) { }
    setTimeout(function () { try { iosFileFix(); } catch (e) { } }, 800);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

