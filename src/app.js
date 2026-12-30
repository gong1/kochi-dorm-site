import {addRecurringFee,stopRecurringFee,addOneTimeFee,groupNewReceipt,feeCents,normalizedName,voidReceipt,voidFee,isFeeVoided} from './recurring.js?v=6f4643f27c83';
import {FEES,calculateMonth,euros,monthBounds,shiftMonth,today,validateState} from './engine.js?v=6f4643f27c83';
import {confirmMonth,exampleState,id,newLocalState,paidFor,photoIds,recordPayment,suggestedMonth,validateBackup} from './model.js?v=6f4643f27c83';
import {getPhoto,loadLocal,saveWorkspace} from './storage.js?v=6f4643f27c83';
import {createCloudClient} from './cloud-client.js?v=6f4643f27c83';
import {CLOUD_CONFIG} from './cloud-config.js?v=6f4643f27c83';
import {createCloudWorkspace} from './cloud-workspace.js?v=6f4643f27c83';
import {legacyPaidFor,recordLegacyPayment,assertMonthOutsideLegacy,legacyNextMonth,confirmLegacyOccupancy} from './history.js?v=6f4643f27c83';
import {createMeterOcrSession,prepareMeterPhoto,usableMeterResult,METER_KINDS} from './meter-ocr.js?v=6f4643f27c83';
import {validateIntervalState} from './intervals.js?v=6f4643f27c83';
import {accountSummary,recordAccountPayment} from './accounts.js?v=6f4643f27c83';
import {receiptRows,homeView,peopleView,accountsView,settingsView} from './simple-view.js?v=6f4643f27c83';
import {meterGuideGallery,validateMeterProfiles,verifyMeterNumber,meterMatchLabel} from './meters.js?v=6f4643f27c83';
import {assertMovementDate,previewMovement,billingCheckpoint,validateMovementEvents,movementReadingForDate} from './movements.js?v=6f4643f27c83';
import {startMeterTaskPage} from './meter-task-page.js?v=6f4643f27c83';

const app=document.querySelector('#app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
  home:'M3 10 12 3l9 7v10H3Z M9 20v-7h6v7',
  people:'M15 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a4 4 0 0 1 0 7m2 3a4 4 0 0 1 4 4v2',
  meter:'M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  wallet:'M20 6H5a2 2 0 0 1 0-4h13v4M3 4v14q0 2 2 2h15V6m1 4h-5a3 3 0 0 0 0 6h5zM16 13h.5',
  settings:'M9 5V3h6v2l2 1 2-1 3 5-2 1v2l2 1-3 5-2-1-2 1v2H9v-2l-2-1-2 1-3-5 2-1v-2l-2-1 3-5 2 1 2-1ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  box:'M3 4h18v5H3z M5 9v11h14V9M10 13h4',
  refresh:'M2 12a10 10 0 0 1 17-7l2 2m0-5v5h-5M22 12a10 10 0 0 1-17 7l-2-2m0 5v-5h5',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4',
  menu:'M5 12h.2M12 12h.2M19 12h.2',
};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]||icons.home}"/></svg>`;
const pages=[['people','people','人员进出','入住或搬出，按步骤办清楚。'],['accounts','wallet','个人账本','看每个人欠多少，实际到账后登记。'],['settings','settings','设置与记录','抄表指引、费率与备份。'],['monthly','box','原有月结明细','保留已确认月结与计算依据。'],['dashboard','home','首页','在住、欠款和待办，一眼看清。'],['residents','people','住户与入住','按实际入住日期，计算每一天。'],['readings','meter','拍表','按位置指引拍电表和气表，核对后交给管理方。'],['rates','settings','合同费率','按生效月份管理，保留历史依据。'],['payments','wallet','月度收款','每笔实际到账，都有清楚的记录。'],['history','box','历史结算','保留已确认总账，逐笔记录实际收款。'],['backup','box','本机数据','备份住户、结算和原始抄表照片。']];
const workerMode=location.hash.startsWith('#/task');
const cloud=createCloudClient({config:workerMode?{}:CLOUD_CONFIG,ocrProvider:'Anthropic'}),cloudWorkspace=createCloudWorkspace(cloud);
let state,revision=0,month,editing=null,mode='cloud',busy=false,urls=[],renderToken=0,viewEpoch=0;
let ledgerScope='all',ledgerQuery='',displayedHash=location.hash,approvedHash=null;
let legacySelectedId=null,readingOcr=null,movement=null,accountSelected=null,ownerTasks=[],taskReview=null,taskLink='';
let cloudUser=null,cloudChoices=[],cloudSelected=null,cloudSavedAt=null,cloudLoading=false,cloudError='';
const cloudEnabled=Boolean(CLOUD_CONFIG.supabaseUrl&&CLOUD_CONFIG.supabasePublishableKey);
const modeName=()=>mode==='cloud'?'云端数据':mode==='demo'?'示例数据':'本机数据';
const pageLabel=(key,label)=>mode==='cloud'&&key==='backup'?'数据与备份':label;
function clearPrivateView(){approvedHash=null;ledgerQuery='';ledgerScope='all';readingOcr?.session.clear();readingOcr=null;legacySelectedId=null;movement=null;accountSelected=null;ownerTasks=[];taskReview=null;taskLink='';clearTimeout(notice.timer);const noticeEl=document.querySelector('#notice');noticeEl.textContent='';noticeEl.className='';urls.forEach(URL.revokeObjectURL);urls=[];renderToken++;document.querySelector('#print-root').replaceChildren();}
function readPhoto(key){return mode==='cloud'?cloudWorkspace.photo(key):getPhoto(key);}

// The shared website always opens the authenticated cloud entry; demo/local require an explicit choice.
const current=()=>pages.find(p=>p[0]===location.hash.slice(2))||pages.find(p=>p[0]==='dashboard');
const bill=()=>state?.bills.find(b=>b.month===month);
const legacySettlement=()=>state?.legacySettlements?.find(s=>s.id===legacySelectedId)||state?.legacySettlements?.[0];
function workspaceMonth(value){const first=legacyNextMonth(value),suggested=suggestedMonth(value);return first&&suggested<first?first:suggested;}
const badge=(text,tone='')=>`<span class="badge ${tone}">${esc(text)}</span>`;
const empty=(title,text,link,label)=>`<div class="empty"><div class="empty-symbol">${icon('home')}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${link?`<a class="button primary" href="#/${link}">${esc(label)}</a>`:''}</div>`;
const field=(label,name,value='',type='text',extra='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const check=(name,label,checked=false)=>`<label class="check"><input type="checkbox" name="${name}" ${checked?'checked':''}><span>${label}</span></label>`;
const option=(value,label,selected)=>`<option value="${esc(value)}" ${selected?'selected':''}>${esc(label)}</option>`;
const note=(text,tone='')=>`<div class="callout ${tone}">${text}</div>`;
const meterOcrProviderName=provider=>provider==='Anthropic'?'Anthropic（Claude）':provider==='OpenAI'?'OpenAI':'来源未记录';
const photo=(p,alt)=>p?`<img class="meter-photo" data-photo="${esc(p.id)}" alt="${esc(alt)}"><small>文件时间：${esc(p.fileDate||'未提供')} · 添加于 ${esc(p.addedAt?.slice(0,10)||'未知')}</small>${p.recognition?.result?`<small>AI原识别（${meterOcrProviderName(p.recognition.provider)}）：${esc(p.recognition.result.display||'未能读清')} · ${p.recognition.result.status==='ok'?'仍以人工核对值为准':'需要人工核对'}</small>`:''}`:'';
function notice(message,error=false){const el=document.querySelector('#notice');el.textContent=message;el.className=error?'show error':'show';clearTimeout(notice.timer);notice.timer=setTimeout(()=>el.className='',error?12000:4500);}

const authGateCodes=new Set(['AUTH_REQUIRED','AUTH_EXPIRED','UNAUTHORIZED','FORBIDDEN','MEMBER_REQUIRED','WORKSPACE_NOT_FOUND']);
function stale(){const e=new Error('数据来源已切换，本次结果不再显示。');e.code='STALE_OPERATION';return e;}
function checkView(epoch){if(epoch!==viewEpoch)throw stale();}
function gateFailure(error){
  if(error.code==='STALE_OPERATION')return;
  cloudError=error.message||'云端连接失败，请重试。';cloudLoading=false;
  if(authGateCodes.has(error.code)){
    viewEpoch++;busy=false;app.removeAttribute('aria-busy');clearPrivateView();cloudWorkspace.leave();state=undefined;cloudSelected=null;
    cloudUser=null;cloudChoices=[];cloudSavedAt=null;
  }
}
async function task(fn){
  if(busy)return;const epoch=viewEpoch;busy=true;app.setAttribute('aria-busy','true');
  app.querySelectorAll('button[type=submit]').forEach(b=>b.disabled=true);
  try{await fn(epoch);}catch(e){
    if(epoch===viewEpoch&&e.code!=='STALE_OPERATION'){
      if(mode==='cloud'&&authGateCodes.has(e.code)){gateFailure(e);render();}
      notice(e.message||'操作失败，请重试。',true);
    }
  }finally{
    if(epoch===viewEpoch){busy=false;app.removeAttribute('aria-busy');app.querySelectorAll('button[type=submit]').forEach(b=>b.disabled=Boolean(readingOcr?.runPending&&b.closest('#reading-form')));}
  }
}
async function commit(next,photos=[],expectedEpoch=viewEpoch){
  checkView(expectedEpoch);
  if(next.mode!==mode)throw new Error('数据区不一致，请刷新后重试。');
  validateState(next);validateIntervalState(next);validateMeterProfiles(next.meterProfiles);validateMovementEvents(next);const epoch=expectedEpoch;
  if(mode==='cloud'){
    const saved=await cloudWorkspace.save(next,revision,photos);checkView(epoch);
    state=saved.state;revision=saved.revision;cloudSavedAt=saved.savedAt;
  }else{const rev=await saveWorkspace(mode,next,revision,photos);checkView(epoch);state=next;revision=rev;}
  editing=null;render();notice(mode==='cloud'?'已保存到云端':'已保存到本机浏览器');
}
async function openMode(nextMode){
  if(!['demo','local'].includes(nextMode))throw new Error('无效的数据区。');
  const epoch=++viewEpoch;busy=false;app.removeAttribute('aria-busy');cloudWorkspace.leave();clearPrivateView();state=undefined;
  mode=nextMode;cloudSelected=null;cloudSavedAt=null;app.innerHTML='<p class="loading">正在打开本机数据…</p>';
  try{
  const saved=await loadLocal(nextMode);checkView(epoch);
  const nextState=saved?.state||(nextMode==='demo'?exampleState():newLocalState());
  validateState(nextState);if(nextState.mode!==nextMode)throw new Error('本机数据区标识不一致，请检查备份。');
  let nextRevision=saved?.revision||0;if(!saved)nextRevision=await saveWorkspace(nextMode,nextState,nextRevision);
  checkView(epoch);state=nextState;revision=nextRevision;month=workspaceMonth(state);editing=null;render();
  }catch(e){if(epoch!==viewEpoch||e.code==='STALE_OPERATION')return;busy=false;app.removeAttribute('aria-busy');app.innerHTML=`<section class="cloud-gate"><h1>本机数据未能打开</h1><p>${esc(e.message)}</p><button class="button secondary" data-action="open-cloud">打开云端登录</button><p>本机记录未被替换。请保留当前浏览器数据并刷新重试。</p></section>`;}
}
async function selectCloud(workspaceId){
  const epoch=++viewEpoch;busy=false;app.removeAttribute('aria-busy');clearPrivateView();state=undefined;cloudLoading=true;cloudError='';render();
  try{
    const saved=await cloudWorkspace.load(workspaceId);checkView(epoch);
    const next=saved.state||{...newLocalState(),mode:'cloud'};validateState(next);
    if(next.mode!=='cloud')throw new Error('云端返回的数据区不正确。');
    state=next;revision=saved.revision;cloudSelected=saved.workspace;cloudSavedAt=saved.savedAt;
    month=workspaceMonth(state);editing=null;cloudLoading=false;render();
  }catch(e){if(epoch!==viewEpoch||e.code==='STALE_OPERATION')return;gateFailure(e);render();}
}
async function openCloud(){
  const epoch=++viewEpoch;busy=false;app.removeAttribute('aria-busy');cloudWorkspace.leave();clearPrivateView();state=undefined;
  mode='cloud';cloudSelected=null;cloudSavedAt=null;cloudUser=null;cloudChoices=[];cloudError='';
  if(!cloudEnabled){cloudLoading=false;render();return;}
  if(!cloud.hasSession()){cloudLoading=false;render();return;}
  cloudLoading=true;render();
  try{
    const opened=await cloudWorkspace.open();checkView(epoch);cloudUser=opened.user;cloudChoices=opened.workspaces;
    cloudLoading=false;
    if(cloudChoices.length===1)await selectCloud(cloudChoices[0].id);else render();
  }catch(e){if(epoch!==viewEpoch||e.code==='STALE_OPERATION')return;gateFailure(e);render();}
}
async function signOutCloud(){
  const epoch=++viewEpoch;busy=false;app.removeAttribute('aria-busy');clearPrivateView();state=undefined;cloudSelected=null;cloudSavedAt=null;
  cloudUser=null;cloudChoices=[];cloudError='';cloudLoading=false;mode='cloud';render();
  try{await cloudWorkspace.signOut();}catch{}
  if(epoch===viewEpoch){render();notice('已退出云端登录');}
}
function releaseLabel(){const value=document.querySelector('meta[name="kochi-release"]')?.content;return value&&/^[a-f0-9]{12}$/.test(value)?'网页版本 '+value:'本机开发预览';}
// Small architectural motif shared by the welcome page and dashboard.
function cityscape(){
  return `<svg class="cityscape" aria-hidden="true" viewBox="0 0 360 184" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="266" cy="63" r="44" fill="#ffcc78"/>
    <path d="M37 67h42m66-38h43m-24 6h44m93 19h36" stroke="#f1faf0" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>
    <path d="M0 180Q68 112 131 129T243 118T360 110V184H0" fill="#75b899"/>
    <path d="M65 95V65l38-22 39 22v97H65" fill="#cfe9d5"/>
    <path d="M102 43l40 22v97h-40z" fill="#94c2ab"/>
    <path d="M57 69l46-28 47 28" stroke="#164e43" stroke-width="5" stroke-linejoin="round"/>
    <path d="M76 84h17v24H76zm0 38h17v24H76z" fill="#387a6a"/>
    <path d="M137 163V56l54-30 52 30v107z" fill="#fff6dc"/>
    <path d="M191 26l52 30v107h-52z" fill="#efd5a2"/>
    <path d="M231 163V86l37-21 35 21v77" fill="#e1edcb"/>
    <path d="M268 65l35 21v77h-35" fill="#adceaa"/>
    <path d="M127 60l64-37 63 36m-29 30 43-25 43 26" stroke="#174c41" stroke-width="6" stroke-linejoin="round"/>
    <g fill="#31695a"><path d="M153 69h22v24h-22zm0 38h22v24h-22zm52-38h22v24h-22zm0 38h22v24h-22zm-31 31h29v26h-29zm69-38h14v18h-14zm0 31h14v18h-14zm37-31h13v18h-13zm0 31h13v18h-13z"/></g>
    <path d="M156 71h8v20h-8zm10 0h7v20h-7zm41 38h8v20h-8zm10 0h8v20h-8zm65-7h9v14h-9z" fill="#ffd47d"/>
    <path d="M147 94h34m17 0h35m-86 38h34m17 0h35" stroke="#558673" stroke-width="4"/>
    <path d="M7 175c40-35 77-15 119-14h195l39 11v12H0" fill="#418a72"/>
    ${[[47,161,1],[115,172,.75],[317,166,.9],[339,177,.55]].map(([x,y,r])=>`<g transform="translate(${x} ${y}) scale(${r})">
      <path d="M0-82c-17 0-28 33-27 53 0 26 54 26 54-1C27-51 17-82 0-82" fill="#246756"/>
      <path d="M0 1v-60m0 37-14-14m14 4 11-11" stroke="#143f35" stroke-width="3" stroke-linecap="round"/>
    </g>`).join('')}
    <path d="M177 162h22l37 22h-93z" fill="#f3deb5"/>
    <path d="M27 180h77m133 0h61" stroke="#9cd7aa" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}
const kochiBrand=()=>`<a class="brand" href="#/dashboard"><span class="brand-mark">${icon('home')}</span><span>Kochi<span class="brand-sub">宿舍管理</span></span></a>`;
function headerTools(){
  const cloudMode=mode==='cloud',name=cloudMode?cloudSelected?.name:state.homeName;
  return `<header class="topbar">
    <div class="workspace-name"><span class="tiny-brand">${icon('home')}</span><strong>${esc(name||'员工宿舍')}</strong>
      <span class="source-tag ${mode}">${cloudMode?'云端':mode==='demo'?'示例':'本机'}</span>
    </div>
    <div class="top-actions">
      ${cloudMode?`<button class="top-tool refresh" data-action="cloud-refresh" aria-label="刷新云端" title="刷新云端">${icon('refresh')}</button>`:''}
      <a class="top-tool" href="#/settings" aria-label="设置">${icon('settings')}<span>设置</span></a>
      <details class="account-menu">
        <summary aria-label="账户与数据" title="账户与数据">${icon('menu')}</summary>
        <div class="menu-panel">
          <small>${esc(modeName())}</small>
          <a href="#/backup">数据与备份</a>
          ${cloudMode?`${cloudChoices.length>1?'<button data-action="open-cloud">切换宿舍</button>':''}<button data-action="cloud-sign-out">退出登录</button>`:`<button data-action="switch-mode">${mode==='demo'?'打开本机数据':'打开虚构示例'}</button><button data-action="open-cloud">返回正式云端</button>`}
        </div>
      </details>
    </div>
  </header>`;
}
function workspaceShell(view,title,content){
  const advanced=['monthly','history','backup','rates','payments'].includes(view);
  const titleText=({dashboard:'宿舍概览',monthly:'月结明细',residents:'人员进出',readings:'抄表与记录',settings:'设置与记录',backup:'数据与备份'})[view]||title;
  const day=new Intl.DateTimeFormat('zh-CN',{timeZone:'Europe/Berlin',year:'numeric',month:'long',day:'numeric',weekday:'short'}).format(new Date());
  const nav=['dashboard','people','readings','accounts'].map(key=>pages.find(p=>p[0]===key)).map(([key,i,label])=>
    `<a href="#/${key}" class="nav-item ${view===key?'active':''}" ${view===key?'aria-current="page"':''}>${icon(i)}<span>${pageLabel(key,label)}</span></a>`).join('');
  return `<a class="skip" href="#main">跳到主要内容</a>
    <aside class="sidebar">
      ${kochiBrand()}
      <nav aria-label="主要导航">${nav}</nav>
      <div class="sidebar-bottom">
        <a href="#/backup">${icon('box')}数据与备份</a>
        <div class="sync-state"><span class="local-dot"></span>${mode==='cloud'?'已连接宿舍云端':'数据仅存本机'}</div>
      </div>
    </aside>
    <div class="workspace">
      ${headerTools()}
      <main id="main" tabindex="-1" class="view-${view}">
        ${mode==='cloud'?'':`<div class="mode-note">${mode==='demo'?'示例演练中 · 仅含虚构资料':'本机数据区 · 仅保存在当前浏览器'}<button data-action="open-cloud">返回云端</button></div>`}
        ${advanced?'<a class="up-link" href="#/settings">← 设置与记录</a>':''}
        ${view==='accounts'&&accountSelected?'':`<div class="page-heading">
          <h1>${esc(titleText)}</h1>
          ${view==='dashboard'?`<span class="current-day">${icon('calendar')}${esc(day)}</span>`:['monthly','payments'].includes(view)?monthControl():''}
        </div>`}
        ${content}
        <footer>Kochi 宿舍管理<span>费用按已确认规则估分 · ${esc(releaseLabel())}</span></footer>
      </main>
    </div>`;
}
function loadVisiblePhotos(token){
  for(const el of app.querySelectorAll('[data-photo]')){
    if(el.dataset.requested||el.closest('details:not([open])'))continue;
    el.dataset.requested='yes';
    readPhoto(el.dataset.photo).then(blob=>{
      if(token!==renderToken||!el.isConnected)return;
      if(blob){const url=URL.createObjectURL(blob);urls.push(url);el.src=url;}
      else el.alt='原照片缺失，请检查备份';
    }).catch(error=>{
      if(token!==renderToken||!el.isConnected)return;
      if(mode==='cloud'&&authGateCodes.has(error.code)){gateFailure(error);render();}
      else el.alt='照片读取失败，请刷新核对登录状态';
    });
  }
}
app.addEventListener('toggle',event=>{
  if(!workerMode&&event.target.open&&event.target.querySelector?.('[data-photo]'))loadVisiblePhotos(renderToken);
},true);
function renderCloudGate(){
  clearPrivateView();
  let body;
  if(!cloudEnabled)body=note('云端连接正在准备。当前仍可使用独立的示例演练和本机数据；本机资料不会自动上传。');
  else if(cloudLoading)body='<p class="loading" role="status">正在连接宿舍云端…</p>';
  else if(cloudUser&&cloudChoices.length)body='<form id="cloud-workspace-form"><label class="field"><span>选择宿舍</span><select name="workspaceId">'+cloudChoices.map(w=>option(w.id,w.name,false)).join('')+'</select></label><button type="submit" class="button primary">打开云端宿舍</button></form>';
  else if(cloudUser)body=note('当前账号尚未开通宿舍访问。请由管理方添加成员权限后，再刷新连接。','warning');
  else body='<form id="cloud-login-form">'+field('管理方邮箱','email','','email','required autocomplete="username"')+field('密码','password','','password','required autocomplete="current-password"')+'<button type="submit" class="button primary">登录宿舍云端</button></form><p class="muted">仅已开通的管理方账号可访问，不提供公开注册。</p>';
  const account=cloud.hasSession()?'<button class="text-button" data-action="cloud-refresh">刷新连接</button><button class="text-button" data-action="cloud-sign-out">退出登录</button>':'';
  app.innerHTML=`<main class="cloud-gate" id="main">
    <div class="login-layout">
      <section class="login-art">${kochiBrand()}${cityscape()}</section>
      <section class="panel cloud-login">
        <h1>${cloudUser&&cloudChoices.length?'选择宿舍':'宿舍管理登录'}</h1>
        <p>${cloudUser?'选择本次要管理的数据区。':'使用管理方账号，查看住户和账本。'}</p>
        ${cloudError?`<div class="callout warning" role="alert">${esc(cloudError)}</div>`:''}
        ${body}
        <div class="cloud-gate-actions">${account}
          <details class="other-data"><summary>示例与本机数据入口</summary>
            <div><button class="text-button" data-action="open-demo">打开虚构示例</button><button class="text-button" data-action="open-local">打开本机数据</button></div>
            <small>示例、本机与云端数据相互独立。拍表识别仅在云端登录后可用，采用后仍须人工核对。</small>
          </details>
        </div>
      </section>
    </div>
    <small class="version-note" aria-label="网页版本">${esc(releaseLabel())}</small>
  </main>`;
}
function displayResult(){try{assertMonthOutsideLegacy(state,month);if(state.legacySettlements?.length&&!state.legacyOccupancyReviewedAt)throw new Error('历史人员当前入住状态尚待复核，请先在住户与入住核对并确认。');const b=bill();if(b)return {result:b.result,confirmed:true};return {result:calculateMonth({...state,month}),confirmed:false};}catch(e){return {error:e.message};}}
function monthControl(){const first=legacyNextMonth(state);return `<div class="month-picker"><button class="icon-button" data-action="prev" aria-label="上一个月" ${first&&month<=first?'disabled':''}>‹</button><label><span class="sr-only">结算月份</span><input id="month" type="month" value="${month}" ${first?`min="${first}"`:''} aria-label="结算月份"></label><button class="icon-button" data-action="next" aria-label="下一个月">›</button></div>`;}
function render(){
  displayedHash=location.hash;
  readingOcr?.session.clear();readingOcr=null;
  if(mode==='cloud'&&!state){renderCloudGate();return;}
  urls.forEach(URL.revokeObjectURL);urls=[];const token=++renderToken;
  const [view,,baseTitle]=current(),title=pageLabel(view,baseTitle);
  const views={dashboard:()=>homeView(state,cityscape()),people:peoplePage,accounts:()=>accountsView(state,accountSelected,{scope:ledgerScope,query:ledgerQuery}),settings:()=>settingsView(state),monthly:dashboard,residents:peoplePage,readings:readingsPage,rates,payments,history,backup};
  app.innerHTML=workspaceShell(view,title,views[view]());
  if(view==='accounts'&&!accountSelected)applyAccountFilter();
  if((view==='readings'||view==='people'&&movement?.stage==='reading')&&!taskReview)setupMeterOcr(token);
  if(view==='readings'||view==='people'&&movement?.stage==='reading')setupOwnerTasks(token);
  loadVisiblePhotos(token);
}
function meterGuide(kind){
 const p=state.meterProfiles?.[kind];
 return `<div class="meter-guide"><strong>${kind==='electric'?'电表':'气表'} · 表号 ${esc(p?.number||'待确认')}</strong>
   ${p?.location?'<p>'+esc(p.location)+'</p>':''}${p?.hint?'<p>'+esc(p.hint)+'</p>':''}
   ${p?.photos?.length?`<details class="simple-details"><summary>查看找表路线（${p.photos.length} 张图）</summary>${meterGuideGallery(p)}</details>`:''}
   </div>`;
}
function readingsPage(){
 if(taskReview)return taskReviewView();
 return readings();
}
function movementDraft({kind,date,stayId,personId,name}){
 assertMovementDate(state,date);
 if(kind==='out'){
  const stay=state.stays.find(s=>s.id===stayId);
  if(!stay||stay.end)throw new Error('请选择仍在住的员工，已搬出的人无需再次登记。');
  if(date<stay.start)throw new Error('搬出日期不能早于入住日 '+stay.start+'。');
  return {kind,date,stage:'reading',stayId,personId:stay.personId,name:stay.name};
 }
 if(kind!=='in')throw new Error('请选择办理入住或搬出。');
 const people=residentPeople(),existing=people.find(([key])=>key===personId);
 if(personId&&!existing)throw new Error('未找到该员工，请重新选择。');
 const displayName=existing?.[1]||String(name||'').trim();
 if(!normalizedName(displayName)||displayName.length>80)throw new Error('请填写员工姓名。');
 if(!existing&&people.some(([,known])=>normalizedName(known)===normalizedName(displayName)))throw new Error('已有同名员工，请在上方选择原姓名。如果已经在住，无需再次办理入住。');
 if(existing&&state.stays.some(s=>s.personId===personId&&(!s.end||s.end>=date)))throw new Error('该员工的入住日期与原记录重叠。已在住时无需重复办理，再次入住请选择搬出后的日期。');
 return {kind,date,stage:'reading',stayId:'',personId:personId||'',name:displayName};
}
function showMovementStep(){
 render();
 window.scrollTo({top:0,behavior:'instant'});
 document.querySelector('#main')?.focus?.({preventScroll:true});
}
function peoplePage(){
 if(!movement||movement.stage==='form')return peopleView(state,{movement});
 if(movement.stage==='reading'){
  const same=movementReadingForDate(state,movement.date),cut=billingCheckpoint(state);
  return `<section class="simple-panel"><div class="simple-step-title"><span>2 / 3</span><h2>${same?'核对当天已有的表数':'抄电表和气表'}</h2></div>
    <p>${esc(movement.name)} · ${movement.kind==='out'?'搬出':'入住'} ${esc(movement.date)}</p>
    ${cut&&movement.date<=cut.period?note('本次只记录实际进出和现场表数，不重复收费。'):''}
    ${same?note('当天已保存电表 '+esc(same.electric)+' kWh、气表 '+esc(same.gas)+' m³。多人同日进出共用这次记录，无需再拍。')+'<button class="button primary" data-action="movement-use-reading">使用当天已确认表数继续</button>':''}
    <button class="text-button" data-action="movement-back">← 修改人员和日期</button>
  </section>${same?'':readingsPage()}`;
 }
 const preview=movement.preview,next=preview.state,settled=(next.intervalBills||[]).find(b=>b.id===preview.settlementId),accounts=accountSummary(next),focus=accounts.find(a=>a.id===preview.personId);
 const reading=movementReadingForDate(next,movement.date);
 const ongoing=movement.kind==='out'?(next.recurringFees||[]).filter(f=>f.personId===preview.personId&&!isFeeVoided(next,'recurring',f.id)&&(!f.end||f.end>movement.date.slice(0,7))):[];
 const reviewSummary=`<div class="movement-meter-pair"><div><span>电表累计</span><strong>${esc(reading.electric)} kWh</strong></div><div><span>气表累计</span><strong>${esc(reading.gas)} m³</strong></div></div>
   ${ongoing.length?note('<strong>搬出后固定月费不会自动停收</strong><ul>'+ongoing.map(f=>`<li>${esc(f.label)} · ${euros(f.cents)} / 月 · ${esc(f.start)} 起${f.end?'至 '+esc(f.end):''}</li>`).join('')+'</ul>如需停收，请在个人账本中设置最后收费月。','warning'):''}`;
 const message=preview.reason==='baseline'?'这是起始抄表，建立基准，不产生之前的费用。':preview.reason==='covered'?'这个日期已在原有结算范围内，不重复收费。':preview.reason==='same-day'?'今天已结算过，本次共用表数，不再次计费。':'本次费用只算上一结算点之后，到本次抄表当天。';
 return `<div class="simple-page"><section class="simple-panel"><div class="simple-step-title"><span>3 / 3</span><h2>核对这段费用</h2></div><p>${esc(movement.name||focus?.name)} · ${movement.kind==='out'?'搬出':'入住'} ${esc(movement.date)}</p>${reviewSummary}${note(message)}${settled?`<p>${esc(settled.coverageStart)} 至 ${esc(settled.coverageEnd)} · 电 ${esc(Number(settled.result.electricKwh.toFixed(4)))} kWh · 气 ${esc(Number(settled.result.gasM3.toFixed(4)))} m³</p><div class="table-scroll"><table><thead><tr><th>本段在住人员</th><th>这次新增费用</th><th>累计未收</th></tr></thead><tbody>${settled.result.rows.map(row=>`<tr><td>${esc(row.name)}</td><td>${euros(row.total)}</td><td>${row.id==='__owner'?'管理方承担':euros(accounts.find(a=>a.id===row.id)?.balanceCents||0)}</td></tr>`).join('')}</tbody></table></div><details><summary>查看费用明细与估算说明</summary>${settled.result.rows.map(row=>'<p><strong>'+esc(row.name)+'</strong> '+FEES.map(([k,l])=>esc(l)+' '+euros(row[k])).join(' · ')+'</p>').join('')}${settled.result.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')}</details>`:''}${movement.kind==='out'&&focus?`<div class="simple-checkout-balance"><span>搬出时此人全部待收</span><strong>${euros(focus.balanceCents)}</strong><p>含原有未付费用。办理搬出不会自动清零，实际到账后再登记收款。</p></div>`:''}<form id="movement-confirm-form">${check('reviewed','我已核对人员、实际日期、两只表及本次全员费用。')}<div class="simple-actions"><button class="button primary" type="submit">${movement.kind==='out'?'确认结算与搬出':'确认结算与入住'}</button><button class="button secondary" type="button" data-action="movement-back">返回修改</button></div></form></section></div>`;
}
function taskLinkMatches(id){
 return Boolean(id&&taskLink.includes('#/task/'+id+'/'));
}
function ownerTasksView(){
 if(!CLOUD_CONFIG.meterTasksEnabled)return '';
 return `<section class="simple-panel delegate-panel">${taskDetails(Boolean(taskLink))}</section>`;
}
function taskDetails(isOpen){
 const ready=METER_KINDS.every(k=>state.meterProfiles?.[k]?.number?.trim()&&state.meterProfiles?.[k]?.location?.trim());
 return `<details class="delegate-details"${isOpen?' open':''}>
   <summary>让住户帮忙拍表 <span class="task-count"></span></summary>
   <p>住户只看找表指引和表号。交回资料由你核对，住户看不到人员和欠款。</p>
   ${!ready?'<p><a href="#/settings">先补齐两只表的表号和位置</a>，再生成限时链接。</p>':''}
   ${taskLink?`<div class="task-share"><label class="field"><span>本次拍表链接</span><input readonly value="${esc(taskLink)}"></label>
     <button type="button" class="button primary" data-action="task-copy">复制链接</button>
     <small>只发给本次拍表人，24 小时内可提交一次。请在刷新或退出前复制。</small></div>`:''}
   <div class="delegate-actions"><button type="button" class="button secondary" data-action="task-create" ${ready?'':'disabled'}>${taskLink?'另建拍表链接':'创建24小时拍表链接'}</button>
   <button type="button" class="text-button" data-action="task-refresh">刷新任务</button></div>
   <div class="owner-tasks" aria-live="polite"><p>正在读取任务…</p></div>
 </details>`;
}
function refreshTaskPanel(){
 const panel=document.querySelector('.delegate-panel');if(!panel)return;
 panel.innerHTML=taskDetails(true);void setupOwnerTasks(renderToken);
}
function taskRow(t){
 const status={open:'等待拍表',submitted:'已提交，待你核对',adopted:'已采用',revoked:'已撤销',expired:'已过期'}[t.status];
 return `<article class="simple-task-row"><div><strong>${esc(t.date)} · ${esc(t.id.slice(-6))}</strong><p>${status}${taskLinkMatches(t.id)?' · 本次链接':''}</p></div>
    ${t.status==='submitted'?'<button type="button" class="button primary" data-action="task-review" data-id="'+esc(t.id)+'">核对资料</button>':''}
    ${['open','submitted'].includes(t.status)?'<button type="button" class="text-button danger" data-action="task-revoke" data-id="'+esc(t.id)+'">撤销</button>':''}
  </article>`;
}
async function setupOwnerTasks(token){
 const container=document.querySelector('.owner-tasks');if(!container||mode!=='cloud'||!CLOUD_CONFIG.meterTasksEnabled)return;
 try{
   const result=await cloudWorkspace.meterTasks();if(token!==renderToken||!container.isConnected)return;
   ownerTasks=result.tasks;
   const pending=ownerTasks.filter(t=>t.status==='submitted'),open=ownerTasks.filter(t=>t.status==='open'),older=ownerTasks.filter(t=>!['open','submitted'].includes(t.status));
   if(taskLink&&ownerTasks.some(t=>taskLinkMatches(t.id)&&t.status!=='open')){
     taskLink='';container.closest('details').querySelector('.task-share')?.remove();
     container.closest('details').querySelector('[data-action="task-create"]').textContent='创建24小时拍表链接';
   }
   const label=container.closest('details').querySelector('.task-count');
   label.textContent=[pending.length?pending.length+' 待核对':'',open.length?open.length+' 等待拍表':''].filter(Boolean).join(' · ');
   container.innerHTML=ownerTasks.length?[...pending,...open].map(taskRow).join('')+(older.length?`<details class="simple-details"><summary>历史任务（${older.length}）</summary>${older.map(taskRow).join('')}</details>`:''):'<p>还没有代抄任务。</p>';
 }catch(error){if(token!==renderToken||!container.isConnected)return;container.textContent=error.code==='AUTH_REQUIRED'?'请重新登录后读取拍表任务。':error.message||'任务暂时未能读取，可继续自己拍表。';}
}
function taskReviewView(){
 const t=taskReview,s=t.submission;if(!s)return '<p>待审核资料已变化，请刷新任务列表。</p>';
 const needsNote=METER_KINDS.some(k=>s.serialCheck[k]!=='matched');
 return `<section class="simple-panel"><button class="text-button" data-action="task-review-back">← 拍表</button><h2>核对住户交回的两张表</h2><p>实际抄表 ${esc(s.actualDate)}。资料尚未进入正式表数，不会自动收费。</p><div class="meter-capture-grid">${METER_KINDS.map(k=>'<article><h3>'+(k==='electric'?'电表':'气表')+' '+esc(s[k])+'</h3><p>'+esc(meterMatchLabel(s.serialCheck[k]))+'</p>'+photo(s.photos[k],k==='electric'?'代抄电表照片':'代抄气表照片')+'</article>').join('')}</div>${s.note?note(esc(s.note)):''}<form id="task-adopt-form">${field('用于结算的归属日期','period',s.actualDate,'date','required max="'+today()+'"')}${needsNote?note('有表号未自动核对通过。请对照原图和目标表号，填写复核说明。','warning'):''}${field('管理方复核说明'+(needsNote?'（必填）':'（可选）'),'reviewNote','','text','maxlength="500"'+(needsNote?' required':''))}${check('reviewed','我已核对两张原图、目标表号、累计读数和实际日期。')}<button class="button primary" type="submit">确认采用此次抄表</button></form></section>`;
}
function printAccount(personId,openDialog=true){
 const account=accountSummary(state).find(a=>a.id===personId);if(!account)throw new Error('请先选择个人账本。');
 document.querySelector('#print-root').innerHTML=`<section class="print-sheet"><div class="print-heading"><div>KOCHI DORM<h1>个人费用对账确认单</h1></div><div>${state.mode==='demo'?'示例数据 · 仅供演练':state.mode==='cloud'?'云端记录':'本机记录'}<br>${esc(today())}</div></div><h2>${esc(state.homeName)}</h2><p>住户：<strong>${esc(account.name)}</strong></p><table><thead><tr><th>截止日期 / 费用</th><th>应收</th><th>已收</th><th>未收</th></tr></thead><tbody>${account.charges.map(c=>`<tr><td>${esc(c.date)} · ${esc(c.title)}</td><td>${euros(c.dueCents)}</td><td>${euros(c.paidCents)}</td><td>${euros(c.balanceCents)}</td></tr>`).join('')}</tbody><tfoot><tr><th>累计</th><th>${euros(account.dueCents)}</th><th>${euros(account.paidCents)}</th><th>${euros(account.balanceCents)}</th></tr></tfoot></table><p><strong>本单确认费用与对账余额，签字不代表付款，也不是收款收据。</strong></p><div class="signatures"><div>住户签字：________________<br>日期：____________________</div><div>管理方签字：______________<br>日期：____________________</div></div></section>`;
 if(openDialog)window.print();
}

function dashboard(){
  const {result:r,confirmed,error}=displayResult(),b=bill();
  const received=b?(b.payments||[]).reduce((n,p)=>n+p.cents,0):0;
  const due=r?r.rows.filter(x=>x.id!=='__owner').reduce((n,p)=>n+p.total,0):0;
  const prev=monthBounds(month).previous,end=monthBounds(month).end;
  return `${monthlyHistoryNotice()}<div class="stats"><div class="stat"><span>本月住户应交</span><strong>${r?euros(due):'—'}</strong><small>${r?`${r.rows.filter(x=>x.id!=='__owner').length} 位住户 · ${r.personDays} 入住人天`:'等待完整资料'}</small></div><div class="stat"><span>已收款</span><strong>${euros(received)}</strong><small>${b?`${b.payments.length} 笔实际收款`:'确认月结后可登记'}</small></div><div class="stat"><span>待收款</span><strong class="accent">${r?euros(due-received):'—'}</strong><small>${confirmed?'以已确认结算单为准':'当前为草稿预估'}</small></div><div class="stat status-stat"><span>月结状态</span><strong>${confirmed?'已确认':'待核对'}</strong><small>${confirmed?'计算依据已冻结':'核对后生成结算快照'}</small></div></div><div class="section-title"><h2>本月结算</h2>${badge(confirmed?'已冻结 · 可收款':'草稿 · 请核对',confirmed?'green':'amber')}</div><div class="steps">${[['01','住户入住','residents',state.stays.length],['02','月末表数','readings',state.readings.some(x=>x.period===prev)&&state.readings.some(x=>x.period===end)],['03','核对并确认','monthly',confirmed],['04','收款与打印','payments',received>0]].map(([n,label,link,done])=>`<a href="#/${link}" class="step ${done?'done':''}"><span>${done?'✓':n}</span><div>${label}<small>${done?'已有记录':'下一步'}</small></div><b>↗</b></a>`).join('')}</div>${error?`<section class="panel">${empty(state.legacySettlements?.length&&!state.legacyOccupancyReviewedAt?'先核对当前入住':'还需要一些月结资料',error,state.legacySettlements?.length&&!state.legacyOccupancyReviewedAt?'residents':'readings',state.legacySettlements?.length&&!state.legacyOccupancyReviewedAt?'核对并确认入住':'录入上月底 / 本月底表数')}</section>`:`<div class="billing-grid"><section class="panel bill-panel"><div class="panel-heading"><div><h2>${esc(month)} 月度费用明细</h2><p>${esc(confirmed?b.homeName:state.homeName)} · ${confirmed?'已确认结算':'草稿预览'}</p></div>${confirmed?'<button class="button secondary small" data-action="print">打印签字单 ↗</button>':''}</div><div class="usage-summary"><div><span>电表用量</span><strong>${Number(r.electricKwh.toFixed(4))} <small>kWh</small></strong></div><div><span>燃气用量</span><strong>${Number(r.gasM3.toFixed(4))} <small>m³</small></strong></div><div><span>计费区间</span><strong class="date-range">${esc(r.start.period)}<small>至 ${esc(r.end.period)}</small></strong></div></div><div class="table-scroll desktop-bill"><table class="bill-table"><thead><tr><th>住户 / 人天</th>${FEES.map(([,label])=>`<th>${label==='Nebenkosten'?'杂费 NK':label}</th>`).join('')}<th>应交合计</th></tr></thead><tbody>${r.rows.map(row=>`<tr><th>${esc(row.name)}<small>${row.id==='__owner'?'空置': '入住'} ${row.days} 天</small></th>${FEES.map(([key])=>`<td>${euros(row[key])}</td>`).join('')}<td><strong>${euros(row.total)}</strong></td></tr>`).join('')}</tbody><tfoot><tr><th>全部费用</th>${FEES.map(([key])=>`<td>${euros(r.totals[key])}</td>`).join('')}<td>${euros(r.total)}</td></tr></tfoot></table></div><div class="mobile-bills">${r.rows.map(row=>`<details class="mobile-bill"><summary><span>${esc(row.name)}<small>${row.id==='__owner'?'空置':'入住'} ${row.days} 天 · 点开看费用明细</small></span><strong>${euros(row.total)}</strong></summary><dl>${FEES.map(([key,label])=>`<div><dt>${label}</dt><dd>${euros(row[key])}</dd></div>`).join('')}</dl></details>`).join('')}<div class="mobile-total"><span>全部费用</span><strong>${euros(r.total)}</strong></div></div><div class="bill-footnote">含管理方承担的空置费用（如有）。各项分摊按分币尾差调平，合计一致。</div>${confirmed?note('该月住户、表数、费率已冻结。后续修改基础资料不会更改此结算单。','success'):`<form id="confirm-form" class="confirm-area">${check('reviewed','我已核对住户、表数、费率及下方估算说明，同意按当前规则结算。')}<button class="button primary" type="submit">确认月结并冻结 →</button></form>`}</section><aside class="panel rule-panel"><span class="eyebrow">BILLING NOTES</span><h2>这笔费用怎么算？</h2><div class="rule"><span>01</span><div><strong>用量按入住人天</strong><p>电、气用量和电视费，按本月实际入住人天比例估分。</p></div></div><div class="rule"><span>02</span><div><strong>基本费按当天人数</strong><p>年基本费 ÷ 12，逐日按当天人数分配，空置日归管理方。</p></div></div><div class="rule"><span>03</span><div><strong>Nebenkosten ${r.rate.includeNk?'已开启':'未计入'}</strong><p>电视费 ${euros(Math.round(r.rate.tv*100))}/月；默认不收杂费。</p></div></div><div class="warning-list"><strong>核对与估算说明</strong>${r.warnings.map(w=>`<p>· ${esc(w)}</p>`).join('')}</div><a class="inline-link" href="#/rates">查看合同费率 →</a></aside></div>`}<section class="panel lower-panel"><div><h2>先核对，再确认。</h2><p>拍摄电表和气表两张照片，使用AI识别建议或手工输入；核对后再保存、结算。</p></div><a class="button secondary" href="#/readings">查看抄表记录 →</a></section>`;
}
function monthlyHistoryNotice(){
  const first=legacyNextMonth(state);if(!first)return '';
  return note('<strong>历史总账已单独保留。</strong> 历史期间不重复生成月结；正常月结从 '+esc(first)+' 起，使用已导入的期末表数作为基准。<a class="inline-link" href="#/history">查看历史结算与收款 →</a>');
}
function occupancyReview(){
  if(!state.legacySettlements?.length)return '';
  const reviewed=state.legacyOccupancyReviewedAt;
  return '<section class="panel occupancy-review"><h2>当前入住复核</h2><p>历史“结算至”仅表示费用截止，不代表退房或仍在住。请在“住户与入住”正确登记仍住、实际退房和新入住情况。</p>'+ (reviewed?note('已登记入住复核时间：'+esc(new Date(reviewed).toLocaleString('zh-CN',{timeZone:'Europe/Berlin'}))+'。人员变化后继续维护入住日期。','success'):'<form id="legacy-occupancy-form">'+check('reviewed','我已核对全部人员当前状态，并在入住管理正确登记仍住、实际退房及新入住情况；若无入住记录，明确表示全部无人居住。')+'<button class="button primary" type="submit">确认当前入住已核对</button></form>'+note('当前入住尚待确认，暂不能生成未来月结，避免把未录入人员误算为空置。','warning'))+'</section>';
}
function history(){
  const settlements=state.legacySettlements||[],settlement=legacySettlement();
  if(!settlement)return '<section class="panel">'+empty('尚无导入的历史结算','已确认历史总账单独保留，不拆成每月用量，也不会自动导入示例或本机资料。')+'</section>';
  const paid=settlement.payments.reduce((sum,p)=>sum+p.cents,0),unpaid=settlement.rows.filter(row=>row.totalCents>legacyPaidFor(settlement,row.id));
  const end=settlement.meter.end;
  return `<div class="history-heading"><div><span class="eyebrow">HISTORICAL AGREEMENT</span><h2>${esc(settlement.title)}</h2><p>${esc(settlement.periodStart)} 至 ${esc(settlement.periodEnd)} · 已导入固定应收</p></div>${settlements.length>1?`<label class="field"><span>历史结算范围</span><select id="legacy-settlement">${settlements.map(item=>option(item.id,item.title,item.id===settlement.id)).join('')}</select></label>`:''}<button class="button secondary" data-action="print-legacy">打印历史签字单 ↗</button></div>${note('<strong>历史约定总账，不是逐月实际用量。</strong> 应收按已确认结果固定保留，不随当前费率变动；只有实际到账才登记收款，签字不代表付款。','warning')}<div class="stats three"><div class="stat"><span>历史固定应收</span><strong>${euros(settlement.totalCents)}</strong><small>${settlement.rows.length} 位历史结算人员</small></div><div class="stat"><span>已登记实收</span><strong>${euros(paid)}</strong><small>${settlement.payments.length} 笔实际收款</small></div><div class="stat"><span>历史尚待收款</span><strong class="accent">${euros(settlement.totalCents-paid)}</strong><small>签字不自动记为付款</small></div></div><div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>逐人历史结算</h2><p>固定金额 · 不重新分配费用</p></div>${badge(settlement.includeNk?'包含NK':'不含Nebenkosten')}</div><div class="history-people">${settlement.rows.map(row=>{const received=legacyPaidFor(settlement,row.id);return `<article class="history-person"><div class="history-person-heading"><h3>${esc(row.name)}</h3>${badge(received===row.totalCents?'已结清':'待收 '+euros(row.totalCents-received),received===row.totalCents?'green':'amber')}</div><p>历史入住 ${esc(row.stayStart)} · 结算至 ${esc(row.settledThrough)} · ${row.months}个月</p><dl><div><dt>固定应收</dt><dd>${euros(row.totalCents)}</dd></div><div><dt>实际已收</dt><dd>${euros(received)}</dd></div><div><dt>尚待收款</dt><dd>${euros(row.totalCents-received)}</dd></div></dl><small>${state.legacyOccupancyReviewedAt?'当前状态已复核；以“住户与入住”日期为准。':'当前居住状态待确认；历史结算截止不代表退房。'}</small></article>`;}).join('')}</div><div class="panel-heading border-top"><div><h2>历史逐笔收款</h2><p>仅登记实际到账，支持分次收款</p></div></div>${settlement.payments.length?`<div class="table-scroll"><table><thead><tr><th>日期 / 人员</th><th>方式 / 备注</th><th>实际金额</th></tr></thead><tbody>${[...settlement.payments].reverse().map(p=>`<tr><td>${esc(p.date)}<small>${esc(settlement.rows.find(row=>row.id===p.personId)?.name)}</small></td><td>${esc(p.method)}<small>${esc(p.note)}</small></td><td>${euros(p.cents)}</td></tr>`).join('')}</tbody></table></div>`:empty('尚无历史收款记录','导入结算与签字不会自动生成付款。')}</section><section class="panel form-panel" id="editor"><h2>登记历史实际收款</h2>${unpaid.length?`<form id="legacy-payment-form"><label class="field"><span>付款人员</span><select name="personId" required><option value="">请选择人员</option>${unpaid.map(row=>option(row.id,row.name+' · 待收 '+euros(row.totalCents-legacyPaidFor(settlement,row.id)),false)).join('')}</select></label>${field('本次实收（€）','value','','number','required min="0.01" step="0.01" inputmode="decimal"')}${field('实际收款日期','date',today(),'date',`required max="${today()}"`)}<label class="field"><span>收款方式</span><select name="method" required><option value="">请选择方式</option><option>现金</option><option>银行转账</option><option>其他</option></select></label>${field('备注（可选）','note','','text','maxlength="300"')}${note('只登记已核实到账，不能超收，也不能用签字代替付款。')}<div class="duplicate-alert" role="alert" hidden></div><label class="simple-checkbox"><input type="checkbox" name="received" required><span>我已核实这笔钱实际到账。</span></label><button type="submit" class="button primary">保存历史收款</button></form>`:note('该历史结算的应收均已登记收齐。','success')}</section></div><section class="panel history-basis"><h2>保留的历史依据</h2><p>区间 ${esc(settlement.periodStart)} 至 ${esc(settlement.periodEnd)}；不编造中间月份读数。</p><div class="history-meter"><div><strong>期初归属 ${esc(settlement.meter.start.period)}</strong><p>电 ${esc(settlement.meter.start.electric)} kWh · 燃气 ${esc(settlement.meter.start.gas)} m³</p></div><div><strong>期末归属 ${esc(end.period)}</strong><p>实际抄表 ${esc(end.actual)} · 电 ${esc(end.electric)} kWh · 燃气 ${esc(end.gas)} m³</p></div></div>${settlement.notes.map(text=>'<p class="muted">'+esc(text)+'</p>').join('')}<p>导入登记时间：${esc(new Date(settlement.confirmedAt).toLocaleString('zh-CN',{timeZone:'Europe/Berlin'}))}。不是原始签字或付款时间。</p><p>正常月结起点：${esc(legacyNextMonth(state))}。</p><a class="inline-link" href="#/residents">核对当前住户与入住 →</a></section>${occupancyReview()}`;
}
function printLegacy(openDialog=true){
  const settlement=legacySettlement();if(!settlement)throw new Error('尚无可打印的历史结算。');
  document.querySelector('#print-root').innerHTML=settlement.rows.map(row=>{
    const received=legacyPaidFor(settlement,row.id);
    return `<section class="print-sheet"><div class="print-heading"><div>KOCHI DORM<h1>历史费用结算确认单</h1></div><div>${mode==='cloud'?'云端记录':'本机记录'}<br>历史固定结算</div></div><h2>${esc(state.homeName)}</h2><p>人员：<strong>${esc(row.name)}</strong>　历史入住：${esc(row.stayStart)}</p><p>历史范围：${esc(settlement.periodStart)} 至 ${esc(row.settledThrough)}　约定月数：${row.months}个月<br>本范围仅为费用截止，不表示实际退房或当前居住状态。</p><table><thead><tr><th>历史结算项目</th><th>金额</th></tr></thead><tbody><tr><th>已确认固定应收总额</th><td>${euros(row.totalCents)}</td></tr><tr><th>已登记实际收款</th><td>${euros(received)}</td></tr></tbody><tfoot><tr><th>尚待支付</th><td>${euros(row.totalCents-received)}</td></tr></tfoot></table><div class="print-payment"><strong>本单确认历史费用约定；签字不代表已付款，也不是收款收据。</strong><p>实际收款以单独登记的逐笔到账记录为准。</p></div><div class="print-notes"><strong>历史约定与估算说明</strong><p>只有整个区间首尾表数，不能还原逐月实际用量；固定总额不套用未来月结公式重算。Nebenkosten：${settlement.includeNk?'已计入':'未计入'}。</p><p>期末归属 ${esc(settlement.meter.end.period)}；实际抄表 ${esc(settlement.meter.end.actual)}。电 ${esc(settlement.meter.start.electric)} → ${esc(settlement.meter.end.electric)} kWh；燃气 ${esc(settlement.meter.start.gas)} → ${esc(settlement.meter.end.gas)} m³。</p>${settlement.notes.map(text=>'<p>· '+esc(text)+'</p>').join('')}</div><div class="signatures"><div>住户签字：________________<br>日期：____________________</div><div>管理方签字：______________<br>日期：____________________</div></div><small>历史结算编号：${esc(settlement.id.slice(0,8))} · 已收与待收按打印时记录显示</small></section>`;
  }).join('');
  if(openDialog)window.print();
}
function residentPeople(){return [...new Map([...(state.legacySettlements||[]).flatMap(h=>h.rows.map(r=>[r.id,r.name])),...(state.recurringFees||[]).map(f=>[f.personId,f.name]),...(state.oneTimeFees||[]).map(f=>[f.personId,f.name]),...state.stays.map(s=>[s.personId,s.name])]).entries()];}
function residents(){
  const s=state.stays.find(x=>x.id===editing)||{};
  const people=residentPeople();
  return `${occupancyReview()}<div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>入住记录</h2><p>${people.length} 位已建档人员 · ${state.stays.length} 条实际入住</p></div>${badge('离开日计入')}</div>${state.stays.length?`<div class="resident-list">${state.stays.map(x=>`<article class="resident-card"><span class="person-avatar">${esc(x.name.slice(0,1))}</span><div class="resident-info"><h3>${esc(x.name)}</h3><p>${esc(x.start)} → ${esc(x.end||'尚未填写退房日')}</p><small>${x.end?'已有退房日期':'入住记录开放中'}</small></div><div class="row-actions"><button class="text-button" data-action="edit-stay" data-id="${esc(x.id)}">编辑</button><button class="text-button danger" data-action="delete-stay" data-id="${esc(x.id)}">删除</button></div></article>`).join('')}</div>`:empty('还没有住户','从右侧添加第一位住户的入住记录。')}</section><section class="panel form-panel" id="editor"><h2>${s.id?'编辑入住记录':'添加入住记录'}</h2><p>历史人员或再次入住请选择原身份，并填写本次实际入住日期。</p><form id="stay-form"><input type="hidden" name="id" value="${esc(s.id||'')}"><label class="field"><span>住户身份</span><select name="personId" ${s.id?'disabled':''}>${option('','新住户',!s.personId)}${people.map(([pid,name])=>option(pid,name,pid===s.personId)).join('')}</select></label>${s.id?`<input type="hidden" name="existingPersonId" value="${esc(s.personId)}">`:''}${field('姓名','name',s.name,'text','required maxlength="80" placeholder="请输入住户姓名"')}${field('入住日期','start',s.start||today(),'date','required')}${field('退房日期（可留空）','end',s.end,'date')}${note('同一住户的入住时间不能重叠；退房当天仍计入。已确认的历史结算保持不变。')}<div class="form-actions"><button class="button primary" type="submit">保存入住记录</button>${s.id?'<button class="button secondary" type="button" data-action="cancel-edit">取消</button>':''}</div></form></section></div>`;
}
function readingHasEdits(){
  const controls=document.querySelector('#reading-form')?.elements;
  return controls&&Array.from(controls).some(el=>el.type==='file'?el.files.length>0:el.type==='checkbox'?el.checked!==el.defaultChecked:el.tagName==='INPUT'&&el.value!==el.defaultValue);
}
function readingDateHint(period,exceptId){
  const found=state.readings.find(r=>r.period===period&&r.id!==exceptId);
  if(!found)return '';
  return note(`<strong>${esc(period)} 已有抄表记录</strong><br>电表 ${esc(found.electric)} kWh · 气表 ${esc(found.gas)} m³。请勿重复添加。
    <button type="button" class="text-button" data-action="edit-reading" data-id="${esc(found.id)}">查看原记录 →</button>`,'warning');
}
function readingHistory(){
  if(!state.readings.length)return '';
  const saved=[...state.readings].sort((a,b)=>b.period.localeCompare(a.period));
  const latest=saved[0];
  return `<details class="panel saved-readings">
    <summary>查看已保存的抄表记录（${saved.length}）<br><small>最近归属 ${esc(latest.period)} · 电 ${esc(latest.electric)} kWh · 气 ${esc(latest.gas)} m³</small></summary>
    <section><div class="reading-list">${saved.map(x=>`<article class="reading-card"><div class="reading-title"><div><h3>归属 ${esc(x.period)}</h3><p>实际抄表 ${esc(x.actual)} ${x.actual!==x.period?'· 日期按约定归属':''}</p></div><button class="text-button" data-action="edit-reading" data-id="${esc(x.id)}">核对 / 编辑</button></div><div class="reading-values"><div><span>电表 · kWh</span><strong>${esc(x.electric)}</strong>${photo(x.electricPhoto,'电表原照片')}</div><div><span>燃气表 · m³</span><strong>${esc(x.gas)}</strong>${photo(x.gasPhoto,'燃气表原照片')}</div></div><small>${esc(x.note||'人工输入，已核对')} · ${x.electricPhoto||x.gasPhoto?(mode==='cloud'?'原照片保存在私有云端':'原照片仅保存在本机'):'未附照片'}</small></article>`).join('')}</div></section>
  </details>`;
}
function readings(){
  const moving=movement?.stage==='reading',r=(moving?movement.draft:state.readings.find(x=>x.id===editing))||{};
  const locked=Boolean(r.id&&state.legacySettlements?.some(item=>item.meter.end.id===r.id));
  const actual=r.actual||movement?.date||today();
  return `<div class="content-grid simple-reading-grid">
    ${moving?'':readingHistory()}
    ${mode==='cloud'?ownerTasksView():''}
    <section class="panel form-panel" id="editor">
    <div class="meter-entry-heading"><h2>${r.id?'核对抄表记录':moving?'本次表数':'添加抄表记录'}</h2>
      ${locked?'':'<button type="button" class="button secondary" data-action="manual-reading">手动填表数</button>'}
    </div>
    ${locked?note('此记录是历史结算保留的期末基准。表数与日期已固定，可补充原照片和备注；照片仍需人工核对。'):''}
    <form id="reading-form" data-meter-locked="${locked?'true':'false'}">
    <input name="id" type="hidden" value="${esc(r.id||'')}">
    ${r.id?field('结算归属日期','period',r.period,'date','required'+(locked?' readonly':'')):'<input type="hidden" name="period" value="'+esc(actual)+'">'}
    ${field(r.id?'实际抄表日期':'本次抄表日期','actual',actual,'date',locked||moving?'required readonly':`required max="${today()}"`)}
    ${moving?'':`<div id="reading-date-hint" aria-live="polite">${readingDateHint(r.period||actual,r.id)}</div>`}
    <details class="capture-method"${moving&&movement.draft?'':' open'}>
      <summary>照片与${locked?'原始凭据':'识别'}<span class="meter-picked"></span></summary>
      <p class="muted">拍清表号、累计数字和单位。支持 JPG、PNG、WebP、GIF，每张最多 8 MB。文件时间会随原图保存，请另行核对拍摄日期。</p>
      <div class="meter-capture-grid">${['electric','gas'].map((key,i)=>`<div class="meter-capture-slot"><div class="meter-slot-title"><b class="meter-step">${i+1}</b> ${i?'气表 · m³':'电表 · kWh'}</div>${meterGuide(key)}<div class="capture-actions"><label class="field upload"><span class="upload-label"><span class="sr-only">上传${i?'气':'电'}表照片，</span>相册/文件</span><input type="file" name="${key}Photo" accept="image/jpeg,image/png,image/webp,image/gif" ></label><button type="button" class="button secondary" data-action="meter-camera" data-id="${key}" aria-label="现场拍照 · ${i?'气表':'电表'}">现场拍照</button></div><span class="upload-preview"></span>${photo(r[key+'Photo'],i?'已保存燃气照片':'已保存电表照片')}</div>`).join('')}</div>${locked?'':`<section class="meter-ocr" aria-label="AI抄表识别"><div class="meter-ocr-heading"><strong>AI识别两张表</strong>${badge('核对后才保存')}</div><p class="muted">${mode==='cloud'?'点击识别后，将本次选定的电表和气表照片副本发送给 Anthropic（Claude）提取读数。先快速识别，读不清时自动加强复核一次；按API用量计费。不会发送住户或费用；原图仅在点击保存后存入当前宿舍私有存储。':'AI识别仅云端登录后可用。当前照片仅在点击保存后存入本机浏览器，仍可手工输入和核对。'}</p><button type="button" class="button secondary" data-action="meter-ocr" disabled>AI识别两张表</button>${mode==='cloud'?'<details class="ocr-diagnostics"><summary>识别有问题？</summary><button type="button" class="text-button" data-action="meter-ocr-check">检查AI服务（不传照片）</button></details>':''}<p class="meter-ocr-status" role="status" aria-live="polite">${mode==='cloud'?'正在检查AI识别服务…':'AI识别仅云端登录后可用，仍可手工录入。'}</p><div class="meter-ocr-results"></div></section>`}
    </details>
    <div class="two-fields reading-inputs">${field('电表累计数（kWh）','electric',r.electric,'number','required min="0" max="1000000000" step="any" inputmode="decimal"'+(locked?' readonly':''))}${field('燃气累计数（m³）','gas',r.gas,'number','required min="0" max="1000000000" step="any" inputmode="decimal"'+(locked?' readonly':''))}</div>${field('备注（可选）','note',r.note,'text','maxlength="300" placeholder="如：已与原照片核对"')}
    ${locked?(r.override?'<input type="hidden" name="override" value="1"><p class="muted">历史实际抄表日与归属日不同，按已确认归属保留，不另估日期差额。</p>':''):r.id?check('override','实际抄表日不同于归属日时，我明确同意按归属日结算（不补估差额）。',r.override):''}${check('confirmed','我已人工核对电、气两项累计表数。',false)}<div class="form-actions"><button type="submit" class="button primary">${moving?'下一步：核对全员费用':r.id?'保存修改':'保存已核对表数'}</button>${r.id?'<button type="button" class="button secondary" data-action="cancel-edit">取消</button>':''}</div></form></section></div>`;
}
function rates(){
  const latest=[...state.rates].sort((a,b)=>b.from.localeCompare(a.from))[0];
  const r=state.rates.find(x=>x.id===editing)||{...latest,id:'',from:shiftMonth(month,1)};
  return `${note('费率只支持<strong>月初生效</strong>。合同月中改价需另行分段处理，不能在这里直接套用整月；供应商月预付款和附条件奖励不重复计费。')}<div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>合同版本</h2><p>已确认的月结使用当时冻结的费率</p></div></div>${[...state.rates].sort((a,b)=>b.from.localeCompare(a.from)).map(x=>`<article class="contract-card"><div class="reading-title"><h3>${esc(x.from)} 月起生效</h3><button class="text-button" data-action="edit-rate" data-id="${esc(x.id)}">编辑</button></div><dl class="rate-details"><div><dt>电用量 / 基本费</dt><dd>€ ${esc(x.electricRate)}/kWh · € ${esc(x.electricBase)}/年</dd></div><div><dt>燃气用量 / 基本费</dt><dd>€ ${esc(x.gasRate)}/kWh · € ${esc(x.gasBase)}/年</dd></div><div><dt>燃气转换</dt><dd>${esc(x.brennwert)} × ${esc(x.zustand)} ${badge(x.gasConversion==='estimated'?'估算':'供应商系数',x.gasConversion==='estimated'?'amber':'green')}</dd></div><div><dt>电视费 / Nebenkosten</dt><dd>€ ${esc(x.tv)}/月 · ${x.includeNk?`€ ${esc(x.nk)}/月`:'NK 关闭'}</dd></div></dl><p class="muted">${esc(x.note)}</p></article>`).join('')}</section><section class="panel form-panel" id="editor"><h2>${r.id?'编辑合同版本':'新增合同版本'}</h2><form id="rate-form"><input name="id" type="hidden" value="${esc(r.id)}">${field('生效月份（该月1日起）','from',r.from,'month','required')}<h3 class="form-section">电力 · 含税</h3><div class="two-fields">${field('电单价（€/kWh）','electricRate',r.electricRate,'number','required min="0" max="1000000" step="any"')}${field('电年基本费（€）','electricBase',r.electricBase,'number','required min="0" max="1000000" step="0.01"')}</div><h3 class="form-section">燃气 · 含税</h3><div class="two-fields">${field('燃气单价（€/kWh）','gasRate',r.gasRate,'number','required min="0" max="1000000" step="any"')}${field('燃气年基本费（€）','gasBase',r.gasBase,'number','required min="0" max="1000000" step="0.01"')}${field('Brennwert','brennwert',r.brennwert,'number','required min="0.000001" max="1000000" step="any"')}${field('Zustandszahl','zustand',r.zustand,'number','required min="0.000001" max="1000000" step="any"')}</div><label class="field"><span>燃气换算依据</span><select name="gasConversion">${option('estimated','估算系数（默认 10 × 1）',r.gasConversion==='estimated')}${option('actual','已核对供应商系数',r.gasConversion==='actual')}</select></label><h3 class="form-section">其他费用</h3><div class="two-fields">${field('电视费（€/月）','tv',r.tv,'number','required min="0" max="1000000" step="0.01"')}${field('Nebenkosten（€/月）','nk',r.nk,'number','required min="0" max="1000000" step="0.01"')}</div>${check('includeNk','明确开启 Nebenkosten（默认关闭）',r.includeNk)}${field('合同备注','note',r.note,'text','maxlength="500"')}<div class="form-actions"><button type="submit" class="button primary">保存合同版本</button>${r.id?'<button type="button" class="button secondary" data-action="cancel-edit">取消</button>':''}</div></form></section></div>`;
}
function payments(){
  const b=bill();if(!b)return `<section class="panel">${empty('先确认本月结算','收款只能登记到已确认的月结，签字不能代替实际付款。','dashboard','去核对月结')}</section>`;
  const rows=b.result.rows.filter(r=>r.id!=='__owner'),paid=b.payments.reduce((n,p)=>n+p.cents,0),total=rows.reduce((n,r)=>n+r.total,0);
  return `<div class="stats three"><div class="stat"><span>住户应交</span><strong>${euros(total)}</strong></div><div class="stat"><span>实际已收</span><strong>${euros(paid)}</strong></div><div class="stat"><span>尚待收款</span><strong class="accent">${euros(total-paid)}</strong></div></div><div class="content-grid"><section class="panel"><div class="panel-heading"><div><h2>住户收款进度</h2><p>${esc(month)} · 以实际到账为准</p></div><button class="button secondary small" data-action="print">打印签字单 ↗</button></div>${rows.map(r=>`<div class="payment-person"><div><strong>${esc(r.name)}</strong><p>已收 ${euros(paidFor(b,r.id))} / 应交 ${euros(r.total)}</p></div>${badge(paidFor(b,r.id)===r.total?'已结清':`待收 ${euros(r.total-paidFor(b,r.id))}`,paidFor(b,r.id)===r.total?'green':'amber')}</div>`).join('')}<div class="panel-heading border-top"><div><h2>逐笔收款记录</h2><p>仅登记实际收到的金额，支持部分付款</p></div></div>${b.payments.length?`<div class="table-scroll"><table><thead><tr><th>日期 / 住户</th><th>方式 / 备注</th><th>金额</th></tr></thead><tbody>${[...b.payments].reverse().map(p=>`<tr><td>${esc(p.date)}<small>${esc(rows.find(r=>r.id===p.personId)?.name)}</small></td><td>${esc(p.method)}<small>${esc(p.note)}</small></td><td>${euros(p.cents)}</td></tr>`).join('')}</tbody></table></div>`:empty('还没有收款记录','确认结算和签字都不会自动标记为付款。')}</section><section class="panel form-panel"><h2>登记实际收款</h2><form id="payment-form"><label class="field"><span>付款住户</span><select name="personId" required><option value="">请选择住户</option>${rows.filter(r=>r.total>paidFor(b,r.id)).map(r=>option(r.id,`${r.name} · 待收 ${euros(r.total-paidFor(b,r.id))}`,false)).join('')}</select></label>${field('本次实收（€）','value','','number','required min="0.01" step="0.01" inputmode="decimal"')}${field('实际收款日期','date',today(),'date',`required max="${today()}"`)}<label class="field"><span>收款方式</span><select name="method" required><option value="">请选择方式</option><option>现金</option><option>银行转账</option><option>其他</option></select></label>${field('备注（可选）','note','','text','maxlength="300" placeholder="例如：第一笔部分付款"')}${note('此处只记录你已核实到账的款项，未连接银行接口。')}<div class="duplicate-alert" role="alert" hidden></div><label class="simple-checkbox"><input type="checkbox" name="received" required><span>我已核实这笔钱实际到账。</span></label><button type="submit" class="button primary">保存实际收款</button></form></section></div>`;
}
function backup(){
  if(mode==='cloud')return '<details class="other-data panel"><summary>示例与本机数据（独立，不会自动上传）</summary><div><button class="text-button" data-action="open-demo">打开虚构示例</button><button class="text-button" data-action="open-local">打开本机数据</button></div></details><div class="backup-grid"><section class="panel backup-card"><h2>导出云端完整备份</h2><p>包含本宿舍的入住、费率、表数、确认快照、收款及原照片。</p><button class="button primary" data-action="export">导出完整备份 ↓</button><small>备份含个人资料和照片，请妥善保管，勿上传代码仓库。</small></section><section class="panel backup-card"><h2>云端保存范围</h2><p>记录保存在当前登录账号获准访问的宿舍。照片通过私有存储授权读取。</p><p>云端暂不支持整份替换恢复；现有本机资料不会自动上传。</p><button class="button secondary" data-action="cloud-refresh">刷新云端数据</button></section></div><section class="panel settings-panel"><h2>宿舍名称</h2><form id="home-form" class="inline-form">'+field('显示在月结单与签字单上','homeName',state.homeName,'text','required maxlength="80"')+'<button class="button secondary" type="submit">保存名称</button></form></section>'+note('云端保存失败或版本冲突时，请先刷新核对结果，不要重复登记收款。AI识别仅提供建议，仍须人工核对。');
  return `<div class="backup-grid"><section class="panel backup-card"><span class="feature-icon">${icon('box')}</span><h2>把本机数据带走</h2><p>导出当前${mode==='demo'?'示例':'本机'}数据区的全部住户、费率、表数、已确认结算、收款和原照片。</p><button class="button primary" data-action="export">导出完整备份 ↓</button><small>备份含个人资料和照片，请妥善保管，勿上传代码仓库。</small></section><section class="panel backup-card"><span class="feature-icon">${icon('home')}</span><h2>恢复已有备份</h2><p>先检查备份格式与照片，确认后替换当前数据区。恢复前请先导出备份。</p><form id="import-form"><label class="field"><span>选择 .json 完整备份（最多 80 MB）</span><input name="backup" type="file" accept="application/json,.json" required></label><button type="submit" class="button secondary">检查并恢复备份</button></form></section></div><section class="panel settings-panel"><h2>宿舍名称</h2><form id="home-form" class="inline-form">${field('显示在月结单与签字单上','homeName',state.homeName,'text','required maxlength="80"')}<button class="button secondary" type="submit">保存名称</button></form></section>${note('<strong>本机保存范围</strong><br>数据保存在当前浏览器、当前网址的 IndexedDB。清除网站数据、使用隐私模式、换浏览器或换端口，都会影响可见数据。照片不会上传，未连接旧管理系统或任何生产数据库。建议每次结算后导出备份。')}<section class="panel lower-panel"><div><h2>${mode==='demo'?'重新演练示例':'示例数据与本机数据相互独立'}</h2><p>${mode==='demo'?'只重置示例数据区，不影响已保存的本机数据。':'可切换到示例区演练，不会混入本机数据。'}</p></div><button class="button secondary" data-action="${mode==='demo'?'reset-demo':'switch-mode'}">${mode==='demo'?'重置示例':'切换到示例'}</button></section>`;
}

function meterOcrCurrent(ui){return readingOcr===ui&&ui.epoch===viewEpoch&&ui.token===renderToken&&mode==='cloud'&&ui.workspaceId===cloudSelected?.id&&ui.form.isConnected;}
function readingMeterRecognition(kind,file){
  const recognition=readingOcr?.session.metadata(kind,file);
  if(recognition&&(recognition.provider!=='Anthropic'||recognition.model!==readingOcr?.response?.models?.[kind]))
    throw new Error('识别组件版本不一致，请刷新页面并重新识别后保存。');
  return recognition;
}
function updateMeterOcr(ui){
  if(readingOcr!==ui)return;
  const info=ui.session.info(),button=ui.form.querySelector('[data-action="meter-ocr"]'),status=ui.form.querySelector('.meter-ocr-status'),results=ui.form.querySelector('.meter-ocr-results');
  button.disabled=ui.runPending||!ui.available||!info.hasPhotos;button.textContent=ui.runPending?'正在识别，请稍候…':'AI识别两张表';
  const checkButton=ui.form.querySelector('[data-action="meter-ocr-check"]');if(checkButton){checkButton.disabled=ui.runPending||ui.checkPending;checkButton.textContent=ui.checkPending?'正在预检…':'检查AI服务（不传照片）';}
  button.disabled=button.disabled||ui.checkPending;
  status.textContent=ui.message;
  ui.form.querySelector('[type="submit"]').disabled=ui.runPending||busy;ui.form.elements.confirmed.disabled=ui.runPending;
  if(!info.response){results.replaceChildren();return;}
  const response=info.response,usable=METER_KINDS.some(kind=>usableMeterResult(kind,response.readings[kind]));
  results.innerHTML=`<div class="meter-ocr-result-grid">${METER_KINDS.map(kind=>{const result=response.readings[kind],ok=usableMeterResult(kind,result);return `<article class="meter-ocr-result ${ok?'':'needs-review'}"><span>${kind==='electric'?'电表':'气表'}识别建议</span><strong>${ok?esc(result.value)+' <small>'+ (kind==='electric'?'kWh':'m³')+'</small>':'需要人工核对'}</strong><p>表盘显示：${esc(result.display||'未能读清')}</p>${result.meterNumber?'<p>照片表号：'+esc(result.meterNumber)+'</p>':''}<p class="meter-match">${esc(meterMatchLabel(verifyMeterNumber(state.meterProfiles?.[kind]?.number,result.meterNumber,state.meterProfiles?.[kind]?.aliases)))}</p>${result.warnings.map(warning=>'<p class="meter-ocr-warning">'+esc(warning)+'</p>').join('')}${!ok?'<p>请检查是否拍对表、是否清晰，并手工填写。</p>':''}</article>`;}).join('')}</div><p class="muted">识别建议尚未保存。采用后请对照两张原图核对，可直接修正读数；日期仍由你填写。</p><div class="form-actions"><button type="button" class="button secondary" data-action="meter-ocr-adopt" ${usable?'':'disabled'}>采用识别读数</button><button type="button" class="text-button" data-action="meter-ocr-clear">清除识别建议</button></div>`;
}
function setupMeterOcr(token){
  const form=document.querySelector('#reading-form');if(!form?.querySelector||form.dataset.meterLocked==='true')return;
  const ui={form,token,epoch:viewEpoch,workspaceId:cloudSelected?.id,session:createMeterOcrSession(),available:false,runPending:false,checkPending:false,message:mode==='cloud'?'正在检查AI识别服务…':'AI识别仅云端登录后可用，仍可手工录入。'};
  readingOcr=ui;updateMeterOcr(ui);if(mode!=='cloud')return;
  cloudWorkspace.ocrStatus().then(status=>{if(!meterOcrCurrent(ui)||ui.checkStarted)return;ui.available=status.available;ui.message=status.available?`Anthropic（Claude）服务已配置，等待本次识别验证。拍好两张后点击识别；每个宿舍每天最多${status.dailyLimit}次。`:'AI识别待开通，仍可手工录入。';updateMeterOcr(ui);}).catch(error=>{if(!meterOcrCurrent(ui))return;if(authGateCodes.has(error.code)){gateFailure(error);render();return;}if(ui.checkStarted)return;ui.message='暂时无法检查AI识别服务，仍可手工录入；可刷新云端后重试。';updateMeterOcr(ui);});
}
async function checkMeterService(){
  const ui=readingOcr;if(!ui||!meterOcrCurrent(ui)||mode!=='cloud'||ui.runPending||ui.checkPending||busy)return;
  ui.checkPending=true;ui.checkStarted=true;ui.message='正在检查连接和参数，不发送照片、不生成识别结果。';updateMeterOcr(ui);
  try {
    const status=await cloudWorkspace.ocrStatus(true);
    if(!meterOcrCurrent(ui))return;
    if(status.protocolChecked!==true)throw new Error('服务预检尚未确认，请刷新页面；仍可手工录入。');
    ui.available=status.available;ui.message='Claude两级模型的连接和参数预检通过，未发送照片；实际识别仍待验证。';
  }catch(error){if(!meterOcrCurrent(ui))return;if(authGateCodes.has(error.code)){gateFailure(error);render();return;}ui.message=error.message||'服务预检未完成，仍可手工录入。';}
  finally{if(meterOcrCurrent(ui)){ui.checkPending=false;updateMeterOcr(ui);}}
}
async function recognizeMeterPhotos(){
  const ui=readingOcr;if(!ui||!meterOcrCurrent(ui)||!ui.available||ui.runPending||ui.checkPending||busy)return;
  for(const kind of METER_KINDS)ui.session.select(kind,ui.form.elements[kind+'Photo'].files[0]);
  let ticket;try{ticket=ui.session.begin();}catch(error){ui.message=error.message;updateMeterOcr(ui);return;}
  ui.form.elements.confirmed.checked=false;ui.runPending=true;ui.message='正在准备并识别两张照片，尚未上传原图或保存表数。';updateMeterOcr(ui);
  try{
    const photos=await Promise.all(METER_KINDS.map(kind=>prepareMeterPhoto(ticket.files[kind],kind)));
    if(!meterOcrCurrent(ui)||!ui.session.current(ticket))return;
    const response=await cloudWorkspace.recognizeMeters(photos);
    if(!meterOcrCurrent(ui)||!ui.session.finish(ticket,response))return;
    ui.response=response;
    ui.message=response.reviewWarning?`已尝试加强复核。${response.reviewWarning}采用前不会改动已有输入。`:response.upgraded?'已加强复核，请核对建议。采用前不会改动已有输入。':'识别完成，请核对建议。采用前不会改动已有输入。';
  }catch(error){
    if(!meterOcrCurrent(ui)||!ui.session.fail(ticket))return;
    if(authGateCodes.has(error.code)){gateFailure(error);render();return;}
    ui.message=error.message||'AI识别失败，读数未改动；请手工输入或换清晰照片重试。';
  }finally{if(meterOcrCurrent(ui)){ui.runPending=false;if(!ui.session.current(ticket))ui.message='内容已更改，本次识别结果已忽略。请核对现有输入后保存。';updateMeterOcr(ui);}}
}
function adoptMeterReadings(){
  const ui=readingOcr;if(!ui||!meterOcrCurrent(ui)||ui.runPending||busy)return;
  try{if(METER_KINDS.some(kind=>verifyMeterNumber(state.meterProfiles?.[kind]?.number,ui.response?.readings?.[kind]?.meterNumber,state.meterProfiles?.[kind]?.aliases)==='mismatch'))throw new Error('照片表号不一致，请重新拍摄正确的表；本次建议不能自动采用。');const values=ui.session.adopt();for(const [kind,value] of Object.entries(values))ui.form.elements[kind].value=String(value);ui.form.elements.confirmed.checked=false;ui.message=Object.keys(values).length===2?'已填入两项识别建议，请对照照片核对；可手工修正，然后勾选确认并保存。':'仅填入可读清的一项，另一项请手工输入；两项都核对后才能保存。';updateMeterOcr(ui);}catch(error){ui.message=error.message;updateMeterOcr(ui);}
}
const paymentForms=['account-payment-form','payment-form','legacy-payment-form'];
const feeForms=['one-time-fee-form','recurring-fee-form'];
function duplicateWarning(formId,v){
  if(!v.personId)return '';
  const person=accountSummary(state).find(a=>a.id===v.personId);
  if(!person)return '';
  if(paymentForms.includes(formId)){
    const rows=receiptRows(state,person).filter(p=>p.date===v.date);
    if(!rows.length)return '';
    return `${person.name} 在 ${v.date} 已登记实收 ${euros(rows.reduce((n,r)=>n+r.cents,0))}。\n${rows.slice(0,3).map(p=>`${p.method} · ${euros(p.cents)} ${p.note}`).join('\n')}\n当前未收 ${euros(person.balanceCents)}。请确认又收到了一笔钱。`;
  }
  if(!feeForms.includes(formId))return '';
  const month=(v.date||v.start||'').slice(0,7);
  if(!month)return '';
  let cents;try{cents=feeCents(v.value);}catch{}
  const match=f=>f.personId===v.personId&&(cents===f.cents||normalizedName(f.label)===normalizedName(v.label));
  const once=(state.oneTimeFees||[]).filter(f=>!isFeeVoided(state,'oneTime',f.id)&&match(f)&&(f.date.startsWith(month)||v.date&&Math.abs(Date.parse(f.date)-Date.parse(v.date))<=7*86400000));
  const plans=(state.recurringFees||[]).filter(f=>!isFeeVoided(state,'recurring',f.id)&&match(f)&&(!v.end&&v.start||f.start<=(v.end||month))&&(!f.end||f.end>=month));
  const entries=[...once,...plans];
  if(!entries.length)return '';
  return `${person.name} 已有相似费用，请核对是否重复。\n${entries.slice(-3).map(f=>`${f.date||f.start} · ${f.label} · ${euros(f.cents)}${f.start?'/月':''} ${f.note||''}`).join('\n')}`;
}
function applyAccountFilter(){
  const cards=[...app.querySelectorAll('.account-list .simple-person')],search=normalizedName(ledgerQuery);
  if(!cards.length)return;
  for(const card of cards){
    const matches=ledgerScope==='all'||(ledgerScope==='active'?card.dataset.resident==='true':card.dataset.owing===String(ledgerScope==='owing'));
    card.hidden=!matches||!normalizedName(card.querySelector('.simple-person-main strong').textContent).includes(search);
  }
  for(const button of app.querySelectorAll('.ledger-filter button'))button.setAttribute('aria-pressed',String(button.dataset.id===ledgerScope));
  document.querySelector('#filter-empty').hidden=cards.some(card=>!card.hidden);
}
function updateLedgerForm(form,changed=''){
  const formId=form?.getAttribute?.('id');
  if(!feeForms.includes(formId)&&!paymentForms.includes(formId))return;
  const name=form.querySelector('input[name=name]');
  if(name){name.disabled=form.elements.personId.value!=='__new__';name.closest('label').hidden=name.disabled;}
  if(changed&&!['reviewed','received'].includes(changed)){
    const check=form.elements.reviewed||form.elements.received;
    if(check)check.checked=false;
  }
  const v=Object.fromEntries(new FormData(form));
  if(formId==='account-payment-form'){
    const due=Number(form.dataset.due),output=form.querySelector('.payment-preview');
    let amount=0;
    if(v.value&&/^\d+(\.\d{1,2})?$/.test(v.value)){
      const [whole,fraction='']=v.value.split('.');
      amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    }
    const invalid=amount>due||Boolean(v.value)&&!amount;
    output.classList.toggle('over',invalid);
    output.textContent=amount>due?`本次金额超过未收 ${euros(due)}，请核对`:invalid?'请输入大于零的金额，最多两位小数':amount?`本次收到 ${euros(amount)} · 收款后未收 ${euros(due-amount)}`:`当前未收 ${euros(due)}`;
  }
  const slot=form.querySelector('.duplicate-alert');
  if(slot){slot.textContent=duplicateWarning(formId,v);slot.hidden=!slot.textContent;}
}
function editedForms(){
  return [...app.querySelectorAll('form[data-changed]')];
}
function markDraft(el){
  const form=el.form;
  if(form?.dataset&&state&&form.getAttribute?.('id')!=='cloud-login-form')form.dataset.changed='yes';
}
function hasUnsavedInput(){
  return Boolean(state&&(editedForms().length||movement&&movement.stage!=='form'));
}
function confirmLeave(){
  return !hasUnsavedInput()||confirm('有尚未保存的内容，离开后需要重新填写。确定离开吗？');
}
app.addEventListener('keydown',event=>{
  if(workerMode||event.key!=='Escape')return;
  const menu=app.querySelector?.('.account-menu[open]');
  if(menu){menu.open=false;menu.querySelector('summary').focus();}
});
function enteredEuros(value){
  const [whole,fraction='']=String(value).split('.');
  return /^\d+(\.\d{1,2})?$/.test(value)?euros(Number(whole)*100+Number(fraction.padEnd(2,'0'))):String(value)+' €';
}
function confirmNewEntry(formId,v){
  const warning=duplicateWarning(formId,v);
  return !warning||confirm(warning+`\n\n这次要新增 ${v.label||v.method} · ${enteredEuros(v.value)}。确定是另一笔吗？\n如记不清，请点「取消」先查看账本。`);
}
function correctionPreview(formId,v,ids){
  const payment=formId.startsWith('void-receipt-');
  if(payment&&!ids.length)throw new Error('请先勾选需要撤销的收款分摊。');
  const next=payment?voidReceipt(state,{...v,ids}):voidFee(state,v);
  const account=data=>accountSummary(data).find(a=>a.id===v.personId);
  const person=account(state),after=account(next),plan=v.kind==='recurring';
  const record=payment?next.receiptVoids.at(-1).items[0].payment:(plan?state.recurringFees:state.oneTimeFees).find(f=>f.id===v.feeId);
  const kind=payment?'收款':plan?'整个固定月费计划':'一次性费用';
  const details=payment?`${record.date} · ${record.method} · ${ids.length} 项分摊`:`${record.date||record.start} · ${record.label} · ${euros(record.cents)}${plan?'/月':''}`;
  const message=`确定撤销 ${person.name} 的${kind}？\n${details} ${record.note||''}\n原因 · ${v.reason}\n${payment?'恢复未收':'减少应收'} ${euros(Math.abs(after.balanceCents-person.balanceCents))}\n未收余额 ${euros(person.balanceCents)} → ${euros(after.balanceCents)}\n${payment?'仅更正账本，不会实际退款。':plan?'原计划停止，之前月份一并撤销。':'原记录保留在撤销记录中。'}`;
  return confirm(message)?next:null;
}
function showAccount(id,message){
  accountSelected=id;location.hash='#/accounts';render();window.scrollTo({top:0,behavior:'instant'});
  if(message)notice(message);
}
function selectAllocations(el){
  const form=el.form,items=[...form.querySelectorAll('input[name=paymentId]')];
  if(el.name==='checkAll')for(const i of items)i.checked=el.checked;
  const chosen=items.filter(i=>i.checked);
  form.elements.checkAll.checked=chosen.length===items.length;
  form.elements.checkAll.indeterminate=chosen.length>0&&chosen.length<items.length;
  form.querySelector('output').textContent=`已选 ${chosen.length} 项 · 恢复未收 ${euros(chosen.reduce((n,i)=>n+Number(i.dataset.cents),0))}`;
}
app.addEventListener('input',event=>{
  if(workerMode)return;
  if(event.target.name==='accountFilter'){
    ledgerQuery=event.target.value;applyAccountFilter();return;
  }
  markDraft(event.target);
  updateLedgerForm(event.target.form,event.target.name);
  const el=event.target,ui=readingOcr;if(!ui||!el.closest?.('#reading-form')||el.type==='file'||el.name==='confirmed')return;
  ui.session.edit(el.name);ui.form.elements.confirmed.checked=false;ui.message=ui.runPending?'内容已修改，本次识别结果将忽略；请等待请求结束后核对保存。':'输入已修改，请重新核对电、气两项后勾选确认。';updateMeterOcr(ui);
});

async function readUpload(file){
  if(!file?.size)return null;
  if(file.size>8*1024*1024||!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type))throw new Error('照片限 JPG / PNG / WebP / GIF，且每张不超过8 MB；HEIC请先转为JPG。');
  // Verify browser decoding before committing the original file.
  const url=URL.createObjectURL(file);
  try{const image=new Image();image.src=url;await image.decode();}catch{throw new Error('照片无法打开，请换一张有效图片。');}finally{URL.revokeObjectURL(url);}
  return {id:id(),blob:file,meta:{name:file.name,type:file.type,fileDate:file.lastModified?new Date(file.lastModified).toISOString():null,addedAt:new Date().toISOString()}};
}
app.addEventListener('submit',event=>{
  if(workerMode)return;
  event.preventDefault();const form=event.target,formId=form.getAttribute('id')||'';if(formId==='reading-form'&&readingOcr?.runPending){notice('正在识别两张照片，请等待识别完成后再核对、保存。',true);return;}if(!form.reportValidity())return;
  task(async operationEpoch=>{
    const saveCurrent=(next,photos=[])=>commit(next,photos,operationEpoch);
    const f=new FormData(form),v=Object.fromEntries(f);
    if(editedForms().some(other=>other!==form)&&!confirm('另一个表单还有未保存的内容。继续会放弃另一份输入，确定只提交当前这笔吗？'))return;
    if(formId==='cloud-login-form'){await cloud.signIn(String(v.email).trim(),v.password);form.reset();await openCloud();return;}
    if(formId==='cloud-workspace-form'){await selectCloud(v.workspaceId);return;}
    if(!state)throw new Error('请先打开数据区。');
    const next=structuredClone(state);
    if(formId==='movement-form'){
      movement=movementDraft(v);editing=null;showMovementStep();return;
    }else if(formId==='movement-confirm-form'){
      if(!movement?.preview||!f.has('reviewed'))throw new Error('请核对人员、两项表数和全员费用后确认。');
      const personId=movement.preview.personId,photos=movement.photos||[];await saveCurrent(movement.preview.state,photos);movement=null;accountSelected=personId;location.hash='#/accounts';render();notice('人员变化和本段费用已保存；收到钱后再登记实收。');return;
    }else if(formId.startsWith('void-fee-')||formId.startsWith('void-receipt-')){
      const corrected=correctionPreview(formId,v,f.getAll('paymentId'));
      if(!corrected)return;
      await saveCurrent(corrected);
      const person=accountSummary(state).find(a=>a.id===v.personId);
      showAccount(person.id,`已撤销 · ${person.name} 当前未收 ${euros(person.balanceCents)}`);return;
    }else if(feeForms.includes(formId)){
      const once=formId==='one-time-fee-form';
      if(!f.has('reviewed'))throw new Error(once?'请确认这笔费用已实际发生，员工需要偿还。':'请确认开始月份与整月计费。');
      if(v.personId==='__new__')v.personId='';
      const added=once?addOneTimeFee(state,v):addRecurringFee(state,v);
      if(!confirmNewEntry(formId,v))return;
      const item=(once?added.oneTimeFees:added.recurringFees).at(-1);
      await saveCurrent(added);showAccount(item.personId,`已记入 ${item.name} · ${item.label} ${euros(item.cents)}${once?'':'/月'}`);return;
    }else if(formId.startsWith('fee-stop-')){
      if(!confirm(`确定收费至 ${v.end}（含当月）？保存后该计划将按此日期停收。`))return;
      await saveCurrent(stopRecurringFee(state,v.feeId,v.end));return;
    }else if(paymentForms.includes(formId)){
      if(!f.has('received'))throw new Error('只登记已实际收到的钱。');
      if(!confirmNewEntry(formId,v))return;
      const paid=formId==='account-payment-form'?recordAccountPayment(state,v):groupNewReceipt(state,formId==='payment-form'?recordPayment(state,{billId:bill()?.id,...v}):recordLegacyPayment(state,{settlementId:legacySettlement()?.id,...v}));
      await saveCurrent(paid);
      const person=accountSummary(state).find(a=>a.id===v.personId);
      showAccount(person.id,`${person.name} · 已登记实收 ${enteredEuros(v.value)} · 未收 ${euros(person.balanceCents)}`);return;
    }else if(formId==='meter-profile-form'){
      const uploads=[];next.meterProfiles={};
      for(const k of METER_KINDS){const profile={...state.meterProfiles?.[k],number:v[k+'Number'].trim(),location:v[k+'Location'].trim(),hint:v[k+'Hint'].trim()};
       if(v[k+'Aliases']!==undefined)profile.aliases=v[k+'Aliases'].split(/[,，\n]/).map(x=>x.trim()).filter(Boolean);
       const files=f.getAll(k+'Guides').filter(file=>file?.size);if(files.length>4)throw new Error('每只表最多4张位置示意图。');
       if(files.length){profile.photos=[];for(const file of files){const uploaded=await readUpload(file);checkView(operationEpoch);uploads.push(uploaded);profile.photos.push({id:uploaded.id,...uploaded.meta});}}
       next.meterProfiles[k]=profile;
      }validateMeterProfiles(next.meterProfiles);await saveCurrent(next,uploads);return;
    }else if(formId==='task-adopt-form'){
      const sub=taskReview?.submission;if(!sub||mode!=='cloud'||!f.has('reviewed'))throw new Error('请先核对原照片与表数。');
      if(next.readings.some(r=>r.period===v.period))throw new Error('该日期已有已确认表数，请先核对原记录，不重复采用。');
      next.readings.push({id:id(),period:v.period,actual:sub.actualDate,electric:sub.electric,gas:sub.gas,confirmed:true,override:v.period!==sub.actualDate,note:sub.note||'',electricPhoto:sub.photos.electric,gasPhoto:sub.photos.gas});
      const saved=await cloudWorkspace.adoptMeterTask(taskReview.id,next,revision,v.reviewNote||'');checkView(operationEpoch);state=saved.state;revision=saved.revision;cloudSavedAt=saved.savedAt;if(taskLinkMatches(taskReview.id))taskLink="";taskReview=null;render();notice('资料已核对保存；办理人员进出时可共用这次表数。');return;
    }else if(formId==='stay-form'){
      const old=state.stays.find(s=>s.id===v.id),pid=old?.personId||v.personId||id();
      const name=String(v.name).trim();
      if(!name)throw new Error('请填写住户姓名。');
      const existingName=residentPeople().find(([personId])=>personId===pid)?.[1];
      if(existingName&&!old&&existingName!==name)throw new Error('再次入住请使用原住户姓名；改名请编辑原记录。');
      if(!existingName&&residentPeople().some(([,existing])=>existing===name))throw new Error('已存在同名住户。再次入住请在住户身份中选择原住户；不同人员请在姓名中添加区分。');
      const stay={id:old?.id||id(),personId:pid,name,start:v.start,end:v.end||null};
      if(old)next.stays[next.stays.findIndex(s=>s.id===old.id)]=stay;else next.stays.push(stay);
      next.stays.forEach(s=>{if(s.personId===pid)s.name=name;});await saveCurrent(next);
    }else if(formId==='reading-form'){
      const readingContext={renderToken,movement},assertReadingContext=()=>{checkView(operationEpoch);if(renderToken!==readingContext.renderToken||movement!==readingContext.movement||form.isConnected===false)throw stale();};
      const old=state.readings.find(r=>r.id===v.id),photos=[],recognitions=Object.fromEntries(METER_KINDS.map(kind=>[kind,readingMeterRecognition(kind,form.elements[kind+'Photo'].files[0])]));
      if(v.id&&(!old||editing!==v.id||movement))throw new Error('正在编辑的抄表记录已变化，请重新打开核对。');
      if(!f.has('confirmed'))throw new Error('请先核对电表和气表的累计数，再勾选确认。');
      if(v.actual>today()&&v.actual!==old?.actual)throw new Error('实际抄表日期不能晚于今天。');
      if(movement&&v.actual!==movement.date)throw new Error('请使用进出当天的表数。日期有误时，请返回修改人员和日期。');
      const r={...old,id:old?.id||id(),period:old?v.period:v.actual,actual:v.actual,electric:Number(v.electric),gas:Number(v.gas),confirmed:f.has('confirmed'),override:f.has('override'),note:v.note};
      if(!movement&&next.readings.some(x=>x.period===r.period&&x.id!==r.id))throw new Error(r.period+' 已有记录。请在上方查看原记录，无需重复添加。');
      if(old){
        // A notes-only edit must preserve the format of a legacy numeric string.
        for(const kind of METER_KINDS)if(Number(old[kind])===r[kind])r[kind]=old[kind];
        const replacing=METER_KINDS.some(k=>old[k+'Photo']&&f.get(k+'Photo')?.size);
        const changed=['period','actual','electric','gas'].some(k=>old[k]!==r[k]);
        if((replacing||changed)&&!confirm('确认修改 '+old.period+' 的原记录？\n电表 '+old.electric+' → '+r.electric+' kWh\n气表 '+old.gas+' → '+r.gas+' m³\n实际抄表 '+old.actual+' → '+r.actual+'\n归属日期 '+old.period+' → '+r.period+(replacing?'\n新选照片将替换对应原图。':'')+'\n已确认的结算单不会重新计算。'))return;
      }
      for(const kind of METER_KINDS){const key=kind+'Photo',file=f.get(key),p=await readUpload(file);assertReadingContext();if(p){const recognition=recognitions[kind];photos.push(p);r[key]={id:p.id,...p.meta,...(recognition?{recognition}:{})};}}
      assertReadingContext();if(old)next.readings[next.readings.findIndex(x=>x.id===old.id)]=r;else next.readings.push(r);
      if(movement?.stage==='reading'){movement.preview=previewMovement(state,{...movement,reading:r});movement.photos=photos;movement.stage='review';showMovementStep();return;}
      await saveCurrent(next,photos);
      window.scrollTo({top:0,behavior:'instant'});
      notice(r.period+' 抄表已'+(old?'更新':'保存')+' · 电 '+r.electric+' kWh · 气 '+r.gas+' m³');
    }else if(formId==='rate-form'){
      const r={...v,id:v.id||id(),includeNk:f.has('includeNk')};
      for(const key of ['electricRate','electricBase','gasRate','gasBase','brennwert','zustand','tv','nk'])r[key]=v[key]===''?'':Number(v[key]);
      if(v.id)next.rates[next.rates.findIndex(x=>x.id===v.id)]=r;else next.rates.push(r);await saveCurrent(next);
    }else if(formId==='confirm-form'){assertMonthOutsideLegacy(state,month);if(state.legacySettlements?.length&&!state.legacyOccupancyReviewedAt)throw new Error('请先复核当前入住。');await saveCurrent(confirmMonth(state,month,f.has('reviewed')));}
    else if(formId==='legacy-occupancy-form')await saveCurrent(confirmLegacyOccupancy(state,f.has('reviewed')));
    else if(formId==='home-form'){next.homeName=v.homeName.trim();if(!next.homeName)throw new Error('请填写宿舍名称。');await saveCurrent(next);}
    else if(formId==='import-form'){
      if(mode==='cloud')throw new Error('云端暂不支持整份替换恢复。');
      const file=f.get('backup');if(!file?.size||file.size>80*1024*1024)throw new Error('请选择80 MB以内的JSON备份。');
      let data;try{data=JSON.parse(await file.text());}catch{throw new Error('无法读取JSON备份。');}validateBackup(data,mode);
      const photos=[];
      for(const p of data.photos){const [header,encoded]=p.data.split(',');const type=header.slice(5,header.indexOf(';'));const blob=new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type});await readUpload(new File([blob],'backup',{type}));photos.push({id:p.id,blob});}
      if(!confirm(`备份检查通过：${data.state.stays.length} 条入住、${data.state.bills.length} 个月结、${photos.length} 张照片。\n将替换当前${mode==='demo'?'示例':'本机'}数据区。请先保留原备份，确认恢复？`))return;
      await saveCurrent(data.state,photos);month=workspaceMonth(state);render();notice('备份已恢复，照片与数据均已保存');
    }
  });
});
app.addEventListener('click',event=>{
  if(workerMode)return;
  const button=event.target.closest('[data-action]');
  const menu=app.querySelector?.('.account-menu[open]');
  if(menu&&!event.target.closest('.account-menu'))menu.open=false;
  if(!button){
    const href=event.target.closest('a')?.getAttribute('href');
    if(href?.startsWith('#/')&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){
      if((href!==location.hash||href==='#/accounts'&&accountSelected)&&!confirmLeave()){
        event.preventDefault();return;
      }
      if(href!==location.hash)approvedHash=href;
    }
    if(href&&menu)menu.open=false;
    if(href==='#main'){event.preventDefault();document.querySelector('#main')?.focus();}
    if(href==='#/accounts'&&location.hash===href&&accountSelected&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();showAccount(null);}
    if(event.target.closest('summary')){
      const detail=event.target.closest('details');
      if(detail?.classList.contains('entry-form')&&!detail.open){
        for(const open of app.querySelectorAll('.entry-form[open]'))open.open=false;
        updateLedgerForm(detail.querySelector('form'));
        requestAnimationFrame(()=>{if(detail.open&&detail.getBoundingClientRect().bottom>window.innerHeight)detail.scrollIntoView({block:'start'});});
      }
    }
    return;
  }
  const intent=button.dataset.action;
  if(['open-account','collect','cloud-refresh','open-cloud','cloud-sign-out','switch-mode','prev','next','cancel-edit','edit-rate','edit-stay','start-move-in','start-move-out','cancel-movement'].includes(intent)&&!confirmLeave())return;
  if((intent==='task-review'||intent==='task-review-back')&&(editedForms().length||readingHasEdits())&&!confirm('切换后将放弃未保存的表数、照片或复核说明。确定切换吗？'))return;
  if(intent==='ledger-jump'){
    const section=document.getElementById(button.dataset.id);
    if(!section)return;
    const archive=section.tagName==='DETAILS';
    if(archive)section.open=true;
    (archive?section.querySelector('summary'):section).focus({preventScroll:true});
    section.scrollIntoView({block:'start'});return;
  }
  if(intent==='filter-accounts'||intent==='clear-accounts'){
    ledgerScope=button.dataset.id||'all';
    if(intent==='clear-accounts'){ledgerQuery='';document.querySelector('[name=accountFilter]').value='';}
    applyAccountFilter();return;
  }
  if(intent==='fill-receipt'){
    const form=button.form,amount=form.elements.value;
    amount.value=amount.max;markDraft(amount);updateLedgerForm(form,'value');
    form.elements.method.focus();return;
  }
  if(intent==='collect'){
    if(busy)return;
    showAccount(button.dataset.id);
    const panel=document.querySelector('#receive-payment');
    if(panel){panel.open=true;const form=panel.querySelector('form');updateLedgerForm(form);panel.scrollIntoView({block:'start'});form.elements.value.focus({preventScroll:true});}
    return;
  }
  if(button.dataset.action==='manual-reading'){
    const form=document.querySelector('#reading-form');
    if(!form||readingOcr?.runPending)return;
    const methods=form.querySelector('.capture-method');
    methods.open=false;
    form.elements.electric.focus({preventScroll:true});
    form.querySelector('.reading-inputs').scrollIntoView({block:'center'});
    return;
  }
  if(button.dataset.action==='meter-ocr-check'){void checkMeterService();return;}
  if(button.dataset.action==='meter-ocr'){void recognizeMeterPhotos();return;}
  if(button.dataset.action==='meter-ocr-adopt'){adoptMeterReadings();return;}
  if(button.dataset.action==='meter-ocr-clear'){if(readingOcr){readingOcr.session.clear();readingOcr.form.elements.confirmed.checked=false;readingOcr.message='识别建议已清除；现有输入请重新核对。';updateMeterOcr(readingOcr);}return;}
  if(button.dataset.action==='cloud-sign-out'){void signOutCloud();return;}
  if(button.dataset.action==='guide-enlarge')event.preventDefault();
  task(async operationEpoch=>{
    const saveCurrent=(next,photos=[])=>commit(next,photos,operationEpoch);
    const action=button.dataset.action,key=button.dataset.id;
    if(action==='start-move-in'||action==='start-move-out'){movement={kind:action==='start-move-in'?'in':'out',stage:'form',date:today(),stayId:key||''};taskReview=null;editing=null;location.hash='#/people';showMovementStep();}
    else if(action==='cancel-movement'){movement=null;showMovementStep();}
    else if(action==='movement-back'){
      if(movement.stage==='review'&&!movementReadingForDate(state,movement.date)){
        if(movement.photos?.length&&!confirm('返回后保留读数和备注，但需重新选择照片并核对。确定返回？'))return;
        const {electric,gas,note}=movementReadingForDate(movement.preview.state,movement.date);
        movement.draft={electric,gas,note};movement.stage='reading';delete movement.preview;delete movement.photos;
        showMovementStep();return;
      }
      if((movement.draft||readingHasEdits())&&!confirm('返回后需要重新填写表数、选择照片。确定返回修改人员和日期？'))return;
      movement.stage='form';delete movement.preview;delete movement.photos;taskReview=null;editing=null;showMovementStep();
    }
    else if(action==='movement-use-reading'){
      const r=movementReadingForDate(state,movement?.date);if(!r)throw new Error('当天已确认表数不存在。');movement.preview=previewMovement(state,{...movement,reading:r});movement.photos=[];movement.stage='review';showMovementStep();
    }else if(action==='open-account'){showAccount(key||null);}
    else if(action==='show-one-time'){const panel=document.querySelector('#one-time-fees');if(panel)panel.open=true;panel?.scrollIntoView({behavior:'smooth',block:'start'});}
    else if(action==='show-recurring'){const panel=document.querySelector('#recurring-fees');if(panel)panel.open=true;panel?.scrollIntoView({behavior:'smooth',block:'start'});}
    else if(action==='meter-camera'){const input=document.querySelector('#reading-form input[name="'+key+'Photo"]');if(input){input.setAttribute('capture','environment');try{input.click();}finally{input.removeAttribute('capture');}}}
    else if(action==='guide-enlarge'){const blob=await readPhoto(key);checkView(operationEpoch);if(!blob)throw new Error('示意图读取失败');const url=URL.createObjectURL(blob);urls.push(url);const dialog=document.createElement('dialog');dialog.className='guide-dialog';const image=document.createElement('img');image.src=url;image.alt='找表位置示意图';const close=document.createElement('button');close.textContent='关闭示意图';close.className='button secondary';close.onclick=()=>{dialog.close();dialog.remove();URL.revokeObjectURL(url);};dialog.append(image,close);dialog.addEventListener('close',()=>{dialog.remove();URL.revokeObjectURL(url);},{once:true});app.append(dialog);dialog.showModal();}
    else if(action==='print-account'){printAccount(key);}
    else if(action==='task-create'){
      if(!CLOUD_CONFIG.meterTasksEnabled)throw new Error('拍表链接尚待确认开通。');
      if((taskLink||ownerTasks.some(t=>t.status==='open'))&&!confirm('已有待拍表链接。另建后原链接仍有效，当前显示的链接会被替换。确定另建？'))return;
      const created=await cloudWorkspace.createMeterTask();checkView(operationEpoch);
      taskLink=location.origin+location.pathname+'#/task/'+created.task.id+'/'+created.token;
      refreshTaskPanel();notice('链接已创建，请只交给本次拍表人。');
    }else if(action==='task-copy'&&taskLink){
      try{await navigator.clipboard.writeText(taskLink);}
      catch{checkView(operationEpoch);document.querySelector('.task-share input')?.select();notice('请手动复制选中的链接。');return;}
      checkView(operationEpoch);notice('已复制，请只发给本次拍表人。');
    }else if(action==='task-refresh'){refreshTaskPanel();}
    else if(action==='task-revoke'){
      const task=ownerTasks.find(t=>t.id===key);if(!task)return;
      if(!confirm(`确定撤销 ${task.date} 的拍表任务（尾号 ${key.slice(-6)}）？链接将失效。${task.status==='submitted'?'已提交的资料将不能采用。':''}`))return;
      await cloudWorkspace.revokeMeterTask(key);checkView(operationEpoch);
      if(taskLinkMatches(key))taskLink='';
      refreshTaskPanel();notice('任务已撤销。');
    }else if(action==='task-review'){
      taskReview=ownerTasks.find(t=>t.id===key);showMovementStep();
    }
    else if(action==='task-review-back'){taskReview=null;render();}
    else if(action==='open-cloud')await openCloud();
    else if(action==='open-demo')await openMode('demo');
    else if(action==='open-local')await openMode('local');
    else if(action==='cloud-refresh'){if(cloudSelected)await selectCloud(cloudSelected.id);else await openCloud();}
    else if(action==='prev'||action==='next'){const selected=shiftMonth(month,action==='prev'?-1:1);assertMonthOutsideLegacy(state,selected);month=selected;render();}
    else if(action==='switch-mode')await openMode(mode==='demo'?'local':'demo');
    else if(action==='edit-reading'){
      if(movement||!state.readings.some(r=>r.id===key))throw new Error('请在拍表页打开已保存的抄表记录。');
      if(readingHasEdits()&&!confirm('查看原记录会放弃当前尚未保存的输入和照片，确定切换？'))return;
      editing=key;render();document.querySelector('#editor')?.scrollIntoView?.({block:'start'});
    }
    else if(action.startsWith('edit-')){editing=key;render();document.querySelector('#editor')?.scrollIntoView({behavior:'smooth',block:'start'});}
    else if(action==='cancel-edit'){editing=null;render();}
    else if(action==='delete-stay'){
      if(!confirm('删除这条入住记录？尚未确认的月结会重新计算；已确认结算不变。'))return;
      const next=structuredClone(state);next.stays=next.stays.filter(s=>s.id!==key);await saveCurrent(next);
    }else if(action==='print')printBill();
    else if(action==='print-legacy')printLegacy();
    else if(action==='export'){
      const exportedState=structuredClone(state),exportEpoch=viewEpoch;const photos=[];for(const key of photoIds(exportedState)){const blob=await readPhoto(key);checkView(exportEpoch);if(!blob)throw new Error('有原照片缺失，备份未导出。请先检查抄表记录。');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('照片导出失败。'));reader.readAsDataURL(blob);});photos.push({id:key,data});}
      const data=JSON.stringify({format:mode==='cloud'?'kochi-dorm-cloud-backup':'kochi-dorm-local-backup',version:1,exportedAt:new Date().toISOString(),state:exportedState,photos});
      if(new Blob([data]).size>80*1024*1024)throw new Error('完整备份超过80 MB，请勿继续积累大照片；当前版本需先缩小原图后再录入。');
      checkView(exportEpoch);const url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`kochi-dorm-${mode}-${today()}.backup.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('备份已导出，请妥善保存下载文件');
    }else if(action==='reset-demo'){
      if(confirm('重置示例区的住户、表数、月结和收款？不会影响本机数据区。')){await saveCurrent(exampleState());month=workspaceMonth(state);render();}
    }
  });
});
app.addEventListener('change',event=>{
  if(workerMode)return;
  const el=event.target;
  if(['checkAll','paymentId'].includes(el.name)){selectAllocations(el);return;}
  markDraft(el);
  updateLedgerForm(el.form,el.name);
  if(el.id==='month'&&!confirmLeave()){el.value=month;return;}
  if(el.id==='legacy-settlement'&&!confirmLeave()){el.value=legacySettlement().id;return;}
  if(el.id==='month'){try{monthBounds(el.value);assertMonthOutsideLegacy(state,el.value);month=el.value;render();}catch(e){el.value=month;notice(e.message,true);}}
  if(el.id==='legacy-settlement'){legacySelectedId=el.value;render();}
  if(el.name==='personId'&&el.closest('#movement-form')){const person=residentPeople().find(([personId])=>personId===el.value);el.form.elements.name.value=person?.[1]||'';el.form.elements.name.readOnly=Boolean(person);}
  if(el.name==='personId'&&el.closest('#stay-form')){const person=residentPeople().find(([personId])=>personId===el.value);el.form.elements.name.value=person?.[1]||'';}
  if(el.name===(editing?'period':'actual')&&el.closest?.('#reading-form')&&!movement){
    const hint=el.form.querySelector('#reading-date-hint');
    if(hint)hint.innerHTML=readingDateHint(el.value,editing);
  }
  if(el.closest?.('#reading-form')&&el.type==='file'&&readingOcr){const kind=el.name.replace(/Photo$/,'');if(METER_KINDS.includes(kind)){readingOcr.session.select(kind,el.files[0]);readingOcr.form.elements.confirmed.checked=false;readingOcr.message=readingOcr.runPending?'照片已更换，本次识别结果将忽略。':'照片尚未识别。拍好两张后点击AI识别。';updateMeterOcr(readingOcr);}}
  if(el.type==='file'&&el.closest('.upload')){
    const slot=el.closest('.meter-capture-slot');
    const target=(slot||el.closest('.upload')).querySelector('.upload-preview');
    if(slot){
      const files=METER_KINDS.filter(k=>el.form.elements[k+'Photo'].files.length).length;
      el.form.querySelector('.meter-picked').textContent=files?'已选 '+files+' 张，随表数保存':'';
      el.form.elements.confirmed.checked=false;
    }
    if(!target)return;
    target.replaceChildren();
    const f=el.files[0];if(f&&['image/jpeg','image/png','image/webp','image/gif'].includes(f.type)){const img=new Image();const url=URL.createObjectURL(f);urls.push(url);img.src=url;img.alt='待保存的原照片预览';target.append(img);}
  }
});
function printBill(openDialog=true){
  const b=bill();if(!b)throw new Error('请先确认月结，再打印签字单。');
  document.querySelector('#print-root').innerHTML=b.result.rows.filter(r=>r.id!=='__owner').map(r=>`<section class="print-sheet"><div class="print-heading"><div>KOCHI DORM<h1>宿舍费用结算确认单</h1></div><div>${b.mode==='cloud'?'云端记录':b.mode==='demo'?'示例数据 · 演练用':'本机记录'}<br>${esc(b.month)}</div></div><h2>${esc(b.homeName||state.homeName)}</h2><p>住户：<strong>${esc(r.name)}</strong>　入住：${r.days} 天　月结编号：${esc(b.id.slice(0,8))}</p><p>归属区间：${esc(b.result.start.period)} 至 ${esc(b.result.end.period)}<br>实际抄表：${esc(b.result.start.actual)} 至 ${esc(b.result.end.actual)}</p><table><thead><tr><th>费用项目</th><th>本月应交</th></tr></thead><tbody>${FEES.map(([key,label])=>`<tr><td>${label}</td><td>${euros(r[key])}</td></tr>`).join('')}</tbody><tfoot><tr><th>应交合计</th><td>${euros(r.total)}</td></tr></tfoot></table><div class="print-payment"><p>已登记实收：${euros(paidFor(b,r.id))}　　尚待支付：${euros(r.total-paidFor(b,r.id))}</p><strong>本单确认费用分摊；签字不代表已付款，也不是收款收据。</strong></div><div class="print-notes"><strong>分摊依据与估算说明</strong><p>用量费、电视费及开启的杂费按入住人天；基本费逐日按当天人数，空置日由管理方承担。Nebenkosten：${b.result.rate.includeNk?'开启':'关闭'}。</p><p>电：€${esc(b.result.rate.electricRate)}/kWh，€${esc(b.result.rate.electricBase)}/年；燃气：€${esc(b.result.rate.gasRate)}/kWh，€${esc(b.result.rate.gasBase)}/年；燃气转换 ${esc(b.result.rate.brennwert)} × ${esc(b.result.rate.zustand)}。</p>${b.result.warnings.map(w=>`<p>· ${esc(w)}</p>`).join('')}</div><div class="signatures"><div>住户签字：________________<br>日期：____________________</div><div>管理方签字：______________<br>日期：____________________</div></div><small>结算确认时间：${esc(new Date(b.confirmedAt).toLocaleString('zh-CN',{timeZone:'Europe/Berlin'}))} · 本机打印</small></section>`).join('');
  if(!document.querySelector('#print-root').children.length)throw new Error('本月没有住户，只有管理方费用，无需住户签字单。');
  if(openDialog)window.print();
}
window.addEventListener('beforeunload',event=>{
  if(workerMode||location.hash.startsWith('#/task')||!hasUnsavedInput())return;
  event.preventDefault();event.returnValue=true;
});
window.addEventListener('hashchange',()=>{
  const wantsWorker=location.hash.startsWith('#/task');
  if(wantsWorker!==workerMode||wantsWorker&&location.hash!=='#/task'){
    viewEpoch++;cloudWorkspace.leave();clearPrivateView();app.replaceChildren();location.reload();return;
  }
  if(workerMode)return;
  const approved=approvedHash===location.hash||displayedHash===location.hash;
  approvedHash=null;
  // Browser back/forward and mobile swipe navigation bypass the link handler.
  if(!approved&&!confirmLeave()){
    window.history.pushState(null,'',displayedHash||location.pathname+location.search);
    return;
  }
  editing=null;
  if(location.hash!=='#/accounts'){accountSelected=null;ledgerScope='all';ledgerQuery='';}
  if(location.hash!=='#/people')movement=null;
  if(location.hash!=='#/readings'&&location.hash!=='#/people')taskReview=null;
  if(state)render();
  window.scrollTo({top:0,behavior:'instant'});
});
window.addEventListener('beforeprint',()=>{if(workerMode)return;if(state&&current()[0]==='accounts'&&accountSelected){printAccount(accountSelected,false);return;}if(state&&current()[0]==='history'&&legacySettlement())printLegacy(false);else if(state&&bill())printBill(false);else document.querySelector('#print-root').innerHTML='<p>请先打开已确认的月结或历史结算，再打印签字单。</p>';});
(workerMode?startMeterTaskPage(app,CLOUD_CONFIG):(mode==='cloud'?openCloud():openMode(mode))).catch(e=>{app.innerHTML=`<div class="fatal"><h1>暂时无法打开宿舍数据</h1><p>${esc(e.message)}</p><p>请检查浏览器存储权限，重新载入页面。不要清除已有网站数据。</p><button id="reload" class="button primary">重新载入</button></div>`;document.querySelector('#reload').onclick=()=>location.reload();});
