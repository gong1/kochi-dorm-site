import {meterGuideGallery} from './meters.js?v=6f4643f27c83';
import {feeToday,isFeeVoided} from './recurring.js?v=6f4643f27c83';
import {euros,monthBounds,today} from './engine.js?v=6f4643f27c83';
import {accountSummary} from './accounts.js?v=6f4643f27c83';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const decimal=value=>`${Math.floor(value/100)}.${String(value%100).padStart(2,'0')}`;
const action=(label,name,id='',className='secondary')=>`<button type="button" class="button ${className}" data-action="${esc(name)}"${id?` data-id="${esc(id)}"`:''}>${esc(label)}</button>`;
const field=(label,name,value='',type='text',extra='')=>`<label class="simple-field"><span>${esc(label)}</span><input name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const activeStays=state=>{const now=today();return state.stays.filter(stay=>stay.start<=now&&(!stay.end||stay.end>now));};
const lastSettlement=state=>[
  ...(state.legacySettlements||[]).map(bill=>bill.periodEnd),
  ...(state.bills||[]).map(bill=>monthBounds(bill.month).end),
  ...(state.intervalBills||[]).map(bill=>bill.coverageEnd),
].sort().at(-1);
const empty=text=>`<p class="simple-empty">${esc(text)}</p>`;
const accountStatus=account=>`<span class="badge ${account.active?'green':''}">${account.active?'在住':'未在住'}</span>`;
const glyphs={
  money:'M19 6a8 8 0 1 0 0 12M4 10h11M4 14h10',
  resident:'M15 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a4 4 0 0 1 0 7m2 3a4 4 0 0 1 4 4v2',
  date:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4M9 15l2 2 4-4',
  enter:'M11 4h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7M3 12h12m-5-5 5 5-5 5',
  exit:'M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7M9 12h12m-5-5 5 5-5 5',
  scan:'M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  wallet:'M20 6H5a2 2 0 0 1 0-4h13v4M3 4v14q0 2 2 2h15V6m1 4h-5a3 3 0 0 0 0 6h5zM16 13h.5',
  arrow:'m9 6 6 6-6 6',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  add:'M12 5v14M5 12h14',repeat:'M2 12a10 10 0 0 1 17-7l2 2m0-5v5h-5M22 12a10 10 0 0 1-17 7l-2-2m0 5v-5h5',
  stack:'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h4',
  bolt:'M13 2 4 14h7l-1 8 10-13h-8z',gas:'M12 2c0 5 6 6 7 11 2 11-15 11-14 1 0-2 1-5 4-7l1 4c3-3 2-9 2-9zm0 12c-4 4-3 7 0 7s4-3 0-7',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',backup:'M5 15v5h14v-5M12 3v12m-5-5 5 5 5-5',
};
const mark=key=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[key]}"/></svg>`;

function avatar(account){
  const symbol=Array.from(account.name.trim())[0]||'⋅';
  return `<span aria-hidden="true" class="user-symbol tone-${symbol.codePointAt(0)%5}">${esc(symbol)}</span>`;
}
function personCard(account,stay=null,ledger=false){
  const owing=account.balanceCents>0;
  const last=ledger?[account.charges.at(-1)?.date,account.payments.at(-1)?.date].filter(Boolean).sort().at(-1):'';
  const status=stay?'入住 '+stay.start:account.active?'目前在住':'未在住';
  return `<article class="simple-person${stay?' stay-row':''}" data-owing="${owing}" data-resident="${account.active}">
    ${avatar(account)}
    <div class="simple-person-main"><strong>${esc(account.name)}</strong><p>${esc(status)}${last?`<span class="last-change"> · 最近账目 ${esc(last)}</span>`:''}</p></div>
    <div class="simple-person-money${owing?' owing':''}"><span>${owing?'未收':account.dueCents?'已结清':'暂无欠款'}</span><strong>${euros(account.balanceCents)}</strong></div>
    <div class="simple-person-actions">
      <button type="button" class="row-open" aria-label="查看账本 · ${esc(account.name)}" data-action="open-account" data-id="${esc(account.id)}"><span>查看账本</span>${mark('arrow')}</button>
      ${stay?action('办理搬出','start-move-out',stay.id):ledger&&owing?action('收款','collect',account.id):''}
    </div>
  </article>`;
}

function guideReady(profile) {
  return Boolean(profile?.number?.trim() && profile?.location?.trim());
}

function movementLog(state) {
  const events=state.movementEvents||[];
  if(!events.length)return '';
  const names=new Map(state.stays.map(stay=>[stay.id,stay.name]));
  const rows=events.slice(-8).reverse().map(event=>`
    <li><time datetime="${esc(event.date)}">${esc(event.date)}</time>
      <span>${event.kind==='in'?'入住':'搬出'}</span>
      <strong>${esc(names.get(event.stayId))}</strong>
    </li>`).join('');
  return `<details class="simple-panel simple-details movement-history">
    <summary>最近进出记录 · ${esc(events.at(-1).date)}</summary>
    <ol aria-label="最近八次人员变化">${rows}</ol>
  </details>`;
}

export function homeView(state,illustration='') {
  const accounts=accountSummary(state),current=accounts.filter(account=>account.active);
  const outstanding=accounts.reduce((sum,account)=>sum+account.balanceCents,0),settled=lastSettlement(state),tasks=[];
  const now=today(),events=(state.movementEvents||[]).filter(event=>event.date===now);
  const recorded=state.readings.some(r=>r.confirmed&&r.actual===now)||events.some(e=>e.observation?.actual===now);
  const debtors=accounts.filter(account=>account.balanceCents>0).length;
  if(debtors)tasks.push(`<li><a href="#/accounts">${debtors} 位员工有未收款</a><span>到账后到个人账本登记</span></li>`);
  if(!state.readings.some(reading=>reading.confirmed))tasks.push('<li><a href="#/readings">拍电表和气表，建立起始读数</a></li>');
  for(const [kind,label] of [['electric','电表'],['gas','气表']]) {
    if(!guideReady(state.meterProfiles?.[kind]))tasks.push(`<li><a href="#/settings">补充${label}表号和位置</a><span>方便住户拍对表</span></li>`);
  }
  const last=[...state.readings.filter(r=>r.confirmed),...(state.movementEvents||[]).map(e=>e.observation).filter(Boolean)]
    .filter(r=>r.actual).sort((a,b)=>a.actual.localeCompare(b.actual)).at(-1);
  const shortcut=(key,label,name)=>`<button type="button" class="shortcut" data-action="${name}"><i>${mark(key)}</i>${label}</button>`;
  return `<div class="simple-page home-page">
    <section class="summary-band" aria-label="宿舍概况">
      <a href="#/accounts" class="summary-amount"><span>已确认未收 ${mark('arrow')}</span><strong>${euros(outstanding)}</strong></a>
      <div class="summary-facts">
        <a href="#/people"><span>目前在住</span><strong>${current.length} 人</strong></a>
        <div><span>最近结算截止</span><strong>${esc(settled||'尚未结算')}</strong></div>
      </div>
      ${illustration}
    </section>
    <div class="home-shortcuts" role="group" aria-label="常用操作">
      ${shortcut('enter','办理入住','start-move-in')}
      ${current.length?shortcut('exit','办理搬出','start-move-out'):''}
      <a href="#/readings" class="shortcut"><i>${mark('scan')}</i>拍表登记</a>
      <a href="#/accounts" class="shortcut"><i>${mark('wallet')}</i>记账收款</a>
    </div>
    ${events.length?`<p class="daily-saved">今天已办理 ${events.length} 次人员进出。<a href="#/people">查看进出记录</a></p>`:''}
    <div class="home-columns">
      <section class="simple-panel">
        <div class="simple-section-header"><h2>当前住户 <small>${current.length}</small></h2><a href="#/people">管理人员 ${mark('arrow')}</a></div>
        ${current.length?current.slice().sort((a,b)=>b.balanceCents-a.balanceCents).map(a=>personCard(a)).join(''):empty('目前没有在住人员。点击“办理入住”开始登记。')}
      </section>
      <div class="home-side">
        ${tasks.length?`<section class="simple-panel"><h2>待办 <small>${tasks.length}</small></h2><ul class="simple-todos">${tasks.join('')}</ul></section>`:''}
        ${last?`<section class="simple-panel meter-summary">
          <div class="simple-section-header"><h2>最近抄表</h2><a href="#/readings">查看记录 ${mark('arrow')}</a></div>
          <p>${recorded?'今天已抄表 · ':''}${esc(last.actual)}</p>
          <div><i>${mark('bolt')}</i>电表 <b>${esc(last.electric)} <small>kWh</small></b></div>
          <div><i>${mark('gas')}</i>气表 <b>${esc(last.gas)} <small>m³</small></b></div>
        </section>`:''}
      </div>
    </div>
  </div>`;
}

export function peopleView(state,{movement=null}={}) {
  const accounts=accountSummary(state),stays=activeStays(state);
  if(movement?.stage==='form') {
    const isOut=['out','move-out'].includes(movement.kind),person=accounts.find(a=>a.id===movement.personId);
    const identity=isOut?`
      <label class="simple-field"><span>谁要搬出？</span>
        <select name="stayId" required><option value="">请选择在住人员</option>${stays.map(stay=>`<option value="${esc(stay.id)}"${stay.id===movement.stayId?' selected':''}>${esc(stay.name)} · ${esc(stay.start)} 入住</option>`).join('')}</select>
      </label>`:`
      <input type="hidden" name="stayId" value="">
      <label class="simple-field"><span>选择员工</span>
        <select name="personId"><option value="">新员工，再填写姓名</option>${accounts.map(a=>`<option value="${esc(a.id)}"${a.active?' disabled':a.id===movement.personId?' selected':''}>${esc(a.name)}${a.active?'（已在住）':''}</option>`).join('')}</select>
      </label>
      ${field('姓名','name',person?.name||movement.name||'','text','required maxlength="80" autocomplete="off"'+(person&&!person.active?' readonly':''))}`;
    return `<div class="simple-page"><section class="simple-panel simple-flow">
      <div class="simple-step-title"><span>1 / 3</span><h2>${isOut?'办理搬出':'办理入住'}</h2></div>
      <p class="simple-muted">${isOut?'选择住户和实际搬出日期，核对费用后再确认。':'已有账本或曾经住过的员工，请直接选择原姓名，避免重复建档。'}</p>
      <form id="movement-form" class="simple-form">
        <input type="hidden" name="kind" value="${isOut?'out':'in'}">${identity}
        ${field(isOut?'搬出日期':'入住日期','date',movement.date||today(),'date',`required max="${today()}"`)}
        <p class="simple-rule">入住当天拍表，费用从次日起算；搬出当天计费。同日多人进出共用一次表数。</p>
        <div class="simple-actions"><button type="submit" class="button primary">下一步：抄两张表</button>${action('取消','cancel-movement')}</div>
      </form>
    </section></div>`;
  }
  const byId=new Map(accounts.map(account=>[account.id,account])),past=accounts.filter(account=>!account.active);
  return `<div class="simple-page">
    <section class="simple-panel">
      <div class="simple-section-header"><h2>当前在住 · ${stays.length} 人</h2>${action('办理入住','start-move-in','','primary')}</div>
      ${stays.length?stays.map(stay=>personCard(byId.get(stay.personId),stay)).join(''):empty('还没有在住人员。点击“办理入住”开始。')}
    </section>
    ${movementLog(state)}
    ${past.length?`<details class="simple-panel simple-details"><summary>其他已建档人员（${past.length}）</summary><div>${past.map(account=>personCard(account)).join('')}</div></details>`:''}
  </div>`;
}


// Prior releases saved allocations without a receipt ID. Show their shared
// attributes as a subtotal, never assert that this was one transaction.
export function receiptRows(state,account){
  const groups=new Map(),rows=new Map();
  for(const ids of state.receiptGroups||[])for(const id of ids)groups.set(id,ids[0]);
  for(const p of account.payments){
    const group=groups.get(p.id),key=group||JSON.stringify([p.date,p.method,p.note]);
    if(!rows.has(key))rows.set(key,{date:p.date,method:p.method,note:p.note,legacy:!group,items:[],cents:0});
    const row=rows.get(key);const fee=p.kind==='oneTime'&&state.oneTimeFees?.find(f=>f.id===p.billId);
    row.items.push(fee?{...p,title:[p.title,fee.date,fee.note].filter(Boolean).join(' · ')}:p);row.cents+=p.cents;
  }
  const order=new Map((state.receiptGroups||[]).map((ids,index)=>[ids[0],index]));
  return [...rows.entries()].reverse().sort(([k,a],[l,b])=>b.date.localeCompare(a.date)||(order.get(l)??-1)-(order.get(k)??-1)).map(([,row])=>row);
}

const reasonPicker=`<label class="simple-field"><span>撤销原因</span><select name="reason" required><option>重复录入</option><option>录入错误</option></select></label>`;
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
function feeCorrection(f,kind,amount,paid){
  if(paid)return '<small>这项费用已有实收，如有误请先核对收款。</small>';
  const plan=kind==='recurring';
  return `<details class="correction"><summary>${plan?'撤销整项月费':'撤销费用'}</summary>
    <form class="simple-form" id="void-fee-${kind}-${esc(f.id)}">
      ${hidden('personId',f.personId)}${hidden('feeId',f.id)}${hidden('kind',kind)}
      <p>${plan?'将取消整个计划，包括以前的月份，并停止后续计费。只想停收可设置最后收费月。':''}未收金额将减少 <b>${euros(amount)}</b>，原记录可在撤销记录中查看。</p>
      ${reasonPicker}<button class="button correction-submit" type="submit">确认撤销${plan?'整个计划':'这笔费用'}</button>
    </form></details>`;
}
function receiptCard(row,personId){
  const ambiguous=row.legacy&&row.items.length>1;
  return `<article class="entry-row">
    <div class="entry-line"><strong>${esc(row.date)} · ${esc(row.method)}</strong><strong class="simple-received">${ambiguous?'实收小计':'实收'} ${euros(row.cents)}</strong></div>
    ${row.note?`<p>${esc(row.note)}</p>`:''}
    <details class="allocation"><summary>查看 ${row.items.length} 项分摊</summary>
      ${row.items.map(p=>`<p class="entry-line"><span>${esc(p.title)}</span><b>${euros(p.cents)}</b></p>`).join('')}</details>
    <details class="correction"><summary>撤销收款</summary>
      <form class="simple-form" id="void-receipt-${esc(row.items[0].id)}">
        ${hidden('personId',personId)}
        ${ambiguous?`<p>旧记录没有收款批次。这里按同一天、方式和备注汇总，可能包含多笔钱。只勾选记错的分摊。</p>
          <label class="simple-checkbox"><input type="checkbox" name="checkAll"><span>选择下列全部 ${row.items.length} 项</span></label>
          ${row.items.map(p=>`<label class="simple-checkbox"><input type="checkbox" name="paymentId" value="${esc(p.id)}" data-cents="${p.cents}"><span>${esc(p.title)} · ${euros(p.cents)}</span></label>`).join('')}
          <output aria-live="polite">已选 0 项</output>`:row.items.map(p=>hidden('paymentId',p.id)).join('')}
        <p>撤销后，相应金额会恢复为未收。这里只更正账本，不会实际退款。</p>
        ${reasonPicker}<button type="submit" class="button correction-submit">确认撤销收款</button>
      </form></details></article>`;
}
function archiveView(state,account){
  const old=[];
  for(const event of state.feeVoids||[]){
    if(event.personId!==account.id)continue;
    const plan=event.kind==='recurring';
    const f=(plan?state.recurringFees:state.oneTimeFees).find(f=>f.id===event.feeId);
    old.push({date:event.date,reason:event.reason,title:`${plan?'月费':'一次性费用'} · ${f.label} · ${euros(f.cents)}${plan?'/月':''}`,detail:`${f.date||f.start} ${f.note||''}`});
  }
  for(const event of state.receiptVoids||[]){
    if(event.personId!==account.id)continue;
    const p=event.items[0].payment;
    old.push({date:event.date,reason:event.reason,title:'收款 · '+euros(event.items.reduce((n,i)=>n+i.payment.cents,0)),detail:`${p.date} · ${p.method} · ${event.items.length} 项 ${p.note}`});
  }
  return old.length?`<details class="simple-panel simple-details" id="ledger-archive"><summary>撤销记录（${old.length}）</summary>
    <p>原始记录已保留，以下金额不计入余额。</p>
    ${old.reverse().sort((a,b)=>b.date.localeCompare(a.date)).map(e=>`<article class="entry-row"><strong>${esc(e.title)}</strong><p>${esc(e.detail)}</p><small>${esc(e.date)} 撤销 · ${esc(e.reason)}</small></article>`).join('')}</details>`:'';
}
function planCard(f,account){
  const current=feeToday().slice(0,7),earliest=current>f.start?current:f.start;
  const charges=account.charges.filter(c=>c.kind==='recurring'&&c.feeId===f.id);
  const due=charges.reduce((n,c)=>n+c.dueCents,0);
  const status=f.end&&f.end<current?'已停收':f.start>current?'未开始':f.end?'到期停收':'持续收费';
  return `<article class="entry-row"><div class="entry-line"><strong>${esc(f.label)}</strong><b>${euros(f.cents)} / 月</b></div>
    <p>${esc(f.start)} 起${f.end?'，最后收费 '+esc(f.end):''} · ${status} · 已计 ${charges.length} 个月</p>
    ${f.end?'':`<details class="allocation"><summary>设置最后收费月</summary>
      <form id="fee-stop-${esc(f.id)}" class="simple-form" data-fee-stop="1">${hidden('feeId',f.id)}
        ${field('最后收费月份（含当月）','end',earliest,'month',`required min="${earliest}"`)}
        <button class="button secondary" type="submit">确认此月后停止</button></form></details>`}
    ${feeCorrection(f,'recurring',due,charges.some(c=>c.paidCents))}</article>`;
}
const duplicateSlot='<div class="duplicate-alert" role="alert" hidden></div>';
function feeForm(accounts,selected,plan){
  const current=feeToday().slice(0,7),name=plan?'每月固定费用':'一次性费用';
  return `<details id="${plan?'recurring-fees':'one-time-fees'}" class="simple-panel simple-details entry-form">
    <summary>${mark(plan?'repeat':'add')}${plan?'添加每月固定费用':'添加一次性费用'}</summary>
    <p>${plan?'电话卡、交通卡等按整月累计，搬出不会自动停收。':'签证、购物等公司垫付只记一次。员工还钱时再登记实收。'}</p>
    <form id="${plan?'recurring-fee-form':'one-time-fee-form'}" class="simple-form">
      ${selected?hidden('personId',selected)+'<strong>员工 · '+esc(accounts.find(a=>a.id===selected).name)+'</strong>':`<label class="simple-field"><span>员工</span><select name="personId" required>
      ${accounts.length?'<option value="" selected disabled>请选择员工</option>':''}${accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}<option value="__new__"${accounts.length?'':' selected'}>新员工（也可不住宿）</option></select></label>
      ${field('新员工姓名','name','','text','required maxlength="80" autocomplete="off"'+(accounts.length?' disabled':''))}`}
      ${field(plan?'费用名称':'费用事项','label','','text',plan?'required maxlength="80" placeholder="公交卡、电话卡等"':'required maxlength="80" placeholder="例如签证办理垫付"')}
      ${field(plan?'每月金额（€）':'一次性金额（€）','value','','number','required min="0.01" max="100000" step="0.01" inputmode="decimal"')}
      ${plan?field('开始收费月份','start',current,'month','required')+field('最后收费月份（可选，含此月）','end','','month'):field('费用发生日期','date',feeToday(),'date',`required max="${feeToday()}"`)+field('备注（可选）','note','','text','maxlength="300"')}
      ${duplicateSlot}
      <label class="simple-checkbox"><input type="checkbox" name="reviewed" required><span>${plan?'确认从开始月整月计费，补计已过去的月份。':'确认这笔费用已实际发生，员工需偿还。'}</span></label>
      <button type="submit" class="button primary">保存${name}</button>
    </form></details>`;
}
function recent(cards,count=3){
  return cards.slice(0,count).join('')+(cards.length>count?`<details class="allocation"><summary>查看更早的 ${cards.length-count} 项</summary>${cards.slice(count).join('')}</details>`:'');
}
function chargeCard(state,c){
  const fee=c.kind==='oneTime'&&state.oneTimeFees.find(f=>f.id===c.feeId);
  return `<article class="entry-row">
    <div class="entry-line"><strong>${esc(c.title)}</strong><strong>应收 ${euros(c.dueCents)}</strong></div>
    <p>${esc(c.date)}${c.note?' · '+esc(c.note):''}</p>
    <small>已收 ${euros(c.paidCents)} · 未收 ${euros(c.balanceCents)}</small>
    ${fee?feeCorrection(fee,'oneTime',c.dueCents,c.paidCents):''}
  </article>`;
}
function groupedStats(accounts){
  const count=fn=>accounts.filter(fn).length;
  return [['all','全部',accounts.length],['owing','未收',count(a=>a.balanceCents>0)],['active','在住',count(a=>a.active)],['paid','无欠款',count(a=>!a.balanceCents)]];
}
function directory(accounts,scope,query){
  const sorted=[...accounts].sort((a,b)=>b.balanceCents-a.balanceCents||Number(b.active)-Number(a.active)||a.name.localeCompare(b.name,'zh-CN'));
  const owing=accounts.filter(a=>a.balanceCents);
  return `<div class="simple-page directory">
    <section class="list-tools" aria-label="个人账本">
      <div class="directory-amount"><span>共未收</span><strong>${euros(owing.reduce((n,a)=>n+a.balanceCents,0))}</strong><span>${owing.length} 人</span></div>
      <div class="entry-options">${feeForm(accounts,null,false)}${feeForm(accounts,null,true)}</div>
    </section>
    <section class="simple-panel account-list" aria-label="员工列表">
      ${sorted.length?`<div class="directory-tools">
        <label class="name-search">${mark('search')}<input type="search" aria-label="查找员工" name="accountFilter" value="${esc(query)}" placeholder="查找员工" autocomplete="off"></label>
        <div class="ledger-filter" role="group" aria-label="筛选账本">
          ${groupedStats(accounts).map(([key,title,n])=>`<button type="button" data-action="filter-accounts" data-id="${key}" aria-pressed="${scope===key}">${title} <small>${n}</small></button>`).join('')}
        </div>
      </div>
      <div id="filter-empty" class="not-found" hidden><p>没有符合条件的员工</p>${action('清除筛选','clear-accounts')}</div>
      ${sorted.map(person=>personCard(person,null,true)).join('')}`:empty('可办理入住，或直接为不住宿的员工添加费用。')}
    </section>
  </div>`;
}
function paymentForm(account){
  const max=decimal(account.balanceCents);
  return `<details id="receive-payment" class="simple-panel simple-details entry-form pay">
    <summary>${mark('wallet')}登记实际收款</summary>
    <form id="account-payment-form" class="simple-form" data-due="${account.balanceCents}">
      ${hidden('personId',account.id)}
      <strong class="receipt-person">员工 · ${esc(account.name)}</strong>
      <div class="fill-amount">
        ${field('本次实际收到（€）','value','','number',`required min="0.01" max="${max}" step="0.01" inputmode="decimal" placeholder="0.00" autocomplete="off"`)}
        ${action('全部收清','fill-receipt')}
      </div>
      <output class="payment-preview" aria-live="polite">当前未收 ${euros(account.balanceCents)}</output>
      <div class="payment-fields">
        ${field('实际到账日期','date',today(),'date',`required max="${today()}"`)}
        <label class="simple-field"><span>收款方式</span><select name="method" required><option value="">请选择方式</option><option>现金</option><option>银行转账</option><option>其他</option></select></label>
      </div>
      ${field('备注（可选）','note','','text','maxlength="300"')}
      ${duplicateSlot}
      <p class="simple-note">款项按最早的未收费用依次抵扣。退货或取消垫付，请在费用明细中撤销原费用。</p>
      <label class="simple-checkbox"><input name="received" type="checkbox" value="1" required><span>我已核实这笔钱实际到账。</span></label>
      <button type="submit" class="button primary">登记实收</button>
    </form></details>`;
}
export function accountsView(state,personId=null,{scope='all',query=''}={}) {
  const accounts=accountSummary(state),account=accounts.find(person=>person.id===personId);
  if(!account)return directory(accounts,scope,query);
  // For entries with the same date, prefer the order they were entered to random UUID order.
  const order=new Map((state.oneTimeFees||[]).map((f,i)=>[f.id,i]));
  const charges=account.charges.slice().reverse().sort((a,b)=>a.date===b.date&&a.kind==='oneTime'&&b.kind==='oneTime'?order.get(b.feeId)-order.get(a.feeId):0);
  const receipts=receiptRows(state,account),plans=(state.recurringFees||[]).filter(f=>f.personId===account.id&&!isFeeVoided(state,'recurring',f.id)).reverse();
  const metrics=[['累计应收',account.dueCents],['累计实收',account.paidCents],[account.balanceCents?'尚未收款':account.dueCents?'已结清':'暂无欠款',account.balanceCents]];
  const archive=archiveView(state,account);
  const links=[
    receipts.length&&action('收款记录','ledger-jump','ledger-receipts','text-button'),
    plans.length&&action('固定月费','ledger-jump','ledger-plans','text-button'),
    archive&&action('撤销记录','ledger-jump','ledger-archive','text-button')
  ].filter(Boolean);
  return `<div class="simple-page ledger-detail">
    <div class="ledger-head">
      <button type="button" class="text-button back-accounts" data-action="open-account">← 全部账本</button>
      ${account.charges.length?action('打印对账单','print-account',account.id):''}
    </div>
    <section class="simple-panel person-summary">
      <div class="person-title">${avatar(account)}<h1>${esc(account.name)}<span class="sr-only">的账本</span></h1>${accountStatus(account)}</div>
      <div class="personal-stats" role="group" aria-label="个人余额">
        ${metrics.map(([label,value])=>`<div><span>${label}</span><strong>${euros(value)}</strong></div>`).join('')}
      </div>
    </section>
    <div class="entry-options">
      ${account.balanceCents?paymentForm(account):''}
      ${feeForm(accounts,account.id,false)}${feeForm(accounts,account.id,true)}
    </div>
    ${links.length?`<nav class="ledger-jumps" aria-label="快速查看">${links.join('')}</nav>`:''}
    <div class="ledger-columns">
      <section class="simple-panel ledger-charges">
        <h2>已确认费用 <small>${charges.length}</small></h2>
        ${charges.length?recent(charges.map(c=>chargeCard(state,c)),4):empty('暂无已确认费用。')}
      </section>
      <section class="simple-panel ledger-receipts" id="ledger-receipts" tabindex="-1">
        <h2>实际收款 <small>${receipts.length}</small></h2>
        ${receipts.length?recent(receipts.map(row=>receiptCard(row,account.id))):empty('还没有实际收款记录。')}
      </section>
    </div>
    ${plans.length?`<section class="simple-panel plans" id="ledger-plans" tabindex="-1"><h2>每月固定费用 <small>${plans.length}</small></h2>${plans.map(f=>planCard(f,account)).join('')}</section>`:''}
    ${archive}
    <p class="simple-note">签字确认费用不代表已经付款。</p></div>`;
}

function guideEditor(profile,kind,label,unit) {
  return `<fieldset class="simple-profile">
    <legend>${label} · ${unit}</legend>
    ${field('表号',kind+'Number',profile.number||'','text','maxlength="80" autocomplete="off"')}
    <p class="simple-note">请按表身标签填写表号，保留开头的 0。</p>
    ${field('已核对的其他完整写法（可选，最多 3 个，逗号分隔）',kind+'Aliases',(profile.aliases||[]).join(', '),'text','maxlength="245"')}
    ${field('到哪里找',kind+'Location',profile.location||'','text','maxlength="300"')}
    ${field('拍照提示（可选）',kind+'Hint',profile.hint||'','text','maxlength="300"')}
    ${meterGuideGallery(profile)}
    <label class="field upload"><span>位置示意图（按顺序选取，最多 4 张）</span>
      <input name="${kind}Guides" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple>
    </label>
    <small>保存时，新选照片会替换这只表的全部示意图。未选新照片则保留原图。</small>
  </fieldset>`;
}

export function settingsView(state) {
  const {electric={},gas={}}=state.meterProfiles||{},ready=guideReady(electric)&&guideReady(gas);
  return `<div class="simple-page">
    <section class="simple-panel">
      <h2>常用工具</h2>
      <nav class="simple-route-list" aria-label="其他设置">
        <a href="#/rates"><i>${mark('stack')}</i><strong>合同费率</strong><span>电、气、电视费及可选杂费</span></a>
        <a href="#/backup"><i>${mark('backup')}</i><strong>数据与备份</strong><span>导出账本、住户与照片</span></a>
        <a href="#/monthly"><i>${mark('date')}</i><strong>月结明细</strong><span>按月核对费用与打印签字单</span></a>
        <a href="#/history"><i>${mark('history')}</i><strong>历史结算</strong><span>查看原有固定费用约定</span></a>
      </nav>
    </section>
    <details class="simple-panel simple-details guide-settings"${ready?'':' open'}>
      <summary>抄表指引 · ${ready?'查看或修改表号和位置':'待补充表号或位置'}</summary>
      <p class="simple-muted">填写电表和气表的表号与位置。照片中的表号没读清或不匹配时，需人工复核。</p>
      <form id="meter-profile-form" class="simple-form">
        <div class="simple-profile-grid">${guideEditor(electric,'electric','电表','kWh')}${guideEditor(gas,'gas','气表','m³')}</div>
        <button type="submit" class="button primary">保存抄表指引</button>
      </form>
    </details>
    <section class="simple-panel">
      <div class="simple-section-header"><h2>请住户拍表</h2><a href="#/readings">前往拍表 →</a></div>
      <p>在云端拍表页创建专用链接，不要分享管理方账号。住户只能查看抄表指引，无法查看账本。</p>
      <p class="simple-note">链接持有人可以提交，请只发给本次拍表人。任务可用状态以任务页面为准。</p>
    </section>
  </div>`;
}

