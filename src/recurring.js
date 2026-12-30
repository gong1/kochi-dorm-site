// Monthly employee reimbursements are independent of accommodation dates.
const fail=()=>{throw new Error('固定费用或收款记录无效，请核对人员、月份和金额。');};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const month=value=>typeof value==='string'&&/^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(key=>Object.hasOwn(obj,key));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function feeToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
// Match names only for duplicate checks. Keep the original display spelling and personId.
export function normalizedName(value){
  return String(value??'').normalize('NFKC').replace(/[\s\u200b]+/gu,'').toLowerCase();
}
const overlaps=(a,b)=>a.personId===b.personId&&(!a.end||a.end>=b.start)&&(!b.end||b.end>=a.start);
const targetFees=(state,kind)=>kind==='oneTime'?state?.oneTimeFees:state?.recurringFees;
export function isFeeVoided(state,kind,feeId){
  return (state.feeVoids||[]).some(entry=>entry.kind===kind&&entry.feeId===feeId);
}

// Keep the full immutable source. Only live fees participate in projection and duplicate checks.
function validateFeeVoids(state){
  const entries=state.feeVoids===undefined?[]:state.feeVoids;
  if(!Array.isArray(entries)||entries.length>2000)throw new Error('费用撤销记录格式无效。');
  const seen=new Set();
  for(const entry of entries){
    if(!exact(entry,['kind','feeId','personId','date','reason'])||!['oneTime','recurring'].includes(entry.kind)||
      !date(entry.date)||!['重复录入','录入错误'].includes(entry.reason)||typeof entry.feeId!=='string'||!uuid.test(entry.feeId)){
      throw new Error('请核对要撤销的费用和撤销原因。');
    }
    const key=entry.kind+'/'+entry.feeId;
    if(seen.has(key))throw new Error('这笔费用已撤销，请勿重复操作。');
    seen.add(key);
    const fee=targetFees(state,entry.kind)?.find(f=>f.id===entry.feeId);
    if(!fee||fee.personId!==entry.personId)throw new Error('未找到该员工的原费用，请刷新后核对。');
    const receipts=entry.kind==='oneTime'?state.oneTimePayments:state.feePayments;
    if(receipts?.some(p=>p.feeId===fee.id))throw new Error('这项费用已有收款，不能直接撤销。请先核对收款明细。');
  }
}
function validateVoidTransition(previous,next,asOf){
  const old=previous?.feeVoids||[],entries=next.feeVoids||[];
  if(Object.hasOwn(previous||{},'feeVoids')&&!Object.hasOwn(next,'feeVoids')||
    entries.length<old.length||!old.every((entry,index)=>same(entry,entries[index]))){
    throw new Error('撤销记录不能删除、改写或重排，请刷新页面。');
  }
  if(entries.length>old.length+1)throw new Error('每次只能撤销一项费用。');
  if(entries.length>old.length&&entries.at(-1).date!==asOf)throw new Error('撤销日期须为柏林当地今天，请核对设备日期。');
  for(const {kind,feeId} of entries){
    const original=targetFees(previous,kind)?.find(f=>f.id===feeId);
    if(!original||!same(original,targetFees(next,kind)?.find(f=>f.id===feeId))){
      throw new Error('只能撤销已经保存的费用，原记录必须完整保留。');
    }
  }
}
export function voidFee(state,{kind,feeId,personId,reason}){
  const next=structuredClone(state),today=feeToday();
  (next.feeVoids??=[]).push({kind,feeId,personId,date:today,reason});
  return validateRecurringTransition(state,next,today);
}
export function feeCents(value){
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(String(value)))fail();
  const [whole,part='']=String(value).split('.'),n=Number(whole)*100+Number(part.padEnd(2,'0'));
  if(!Number.isSafeInteger(n)||n<=0||n>10000000)fail();return n;
}
export function validateRecurring(state){
  const fees=state.recurringFees??[],payments=state.feePayments??[];
  if(!Array.isArray(fees)||!Array.isArray(payments)||fees.length>1000||payments.length>10000)fail();
  const ids=new Set();
  for(const fee of fees){
    if(!exact(fee,['id','personId','name','label','cents','start','end'])||typeof fee.id!=='string'||!uuid.test(fee.id)||ids.has(fee.id.toLowerCase())||!text(fee.personId,100)||fee.personId==='__owner'||!text(fee.name,80)||!text(fee.label,80)||!Number.isSafeInteger(fee.cents)||fee.cents<=0||fee.cents>10000000||!month(fee.start)||!(fee.end===null||month(fee.end)&&fee.end>=fee.start))fail();
    ids.add(fee.id.toLowerCase());
  }
  validateOneTime(state);
  const active=fees.filter(f=>!isFeeVoided(state,'recurring',f.id));
  for(const a of active)for(const b of active)if(a.id!==b.id&&a.label===b.label&&overlaps(a,b))throw new Error('该员工已有重叠月份的同名费用，请勿重复添加。');
  const paymentIds=new Set([...(state.oneTimePayments||[]).map(p=>p.id),...[...(state.bills||[]),...(state.intervalBills||[]),...(state.legacySettlements||[])].flatMap(b=>(b.payments||[]).map(p=>p.id))]),paid=new Map();
  for(const p of payments){
    const fee=fees.find(f=>f.id===p.feeId),key=p.feeId+'/'+p.month;
    if(!exact(p,['id','feeId','personId','month','cents','date','method','note'])||!uuid.test(p.id)||paymentIds.has(p.id)||!fee||p.personId!==fee.personId||!month(p.month)||p.month<fee.start||fee.end&&p.month>fee.end||!Number.isSafeInteger(p.cents)||p.cents<=0||!date(p.date)||p.date.slice(0,7)<p.month||!['现金','银行转账','其他'].includes(p.method)||typeof p.note!=='string'||p.note.length>300)fail();
    paymentIds.add(p.id);paid.set(key,(paid.get(key)||0)+p.cents);if(paid.get(key)>fee.cents)fail();
  }
  return state;
}
export function recurringCharges(state,asOf=feeToday()){
  validateRecurring(state);if(!date(asOf))fail();const limit=asOf.slice(0,7),charges=[];
  for(const fee of state.recurringFees||[]){
    if(isFeeVoided(state,'recurring',fee.id))continue;
    let current=fee.start;
    while(current<=limit&&(!fee.end||current<=fee.end)){
      const receipts=(state.feePayments||[]).filter(p=>p.feeId===fee.id&&p.month===current),paidCents=receipts.reduce((n,p)=>n+p.cents,0);
      charges.push({kind:'recurring',billId:fee.id+'/'+current,feeId:fee.id,personId:fee.personId,name:fee.name,month:current,date:current+'-01',title:current+' '+fee.label,dueCents:fee.cents,paidCents,balanceCents:fee.cents-paidCents,payments:receipts});
      const [y,m]=current.split('-').map(Number);current=m===12?String(y+1)+'-01':String(y)+'-'+String(m+1).padStart(2,'0');
    }
  }return charges;
}
export function validateRecurringTransition(previous,next,asOf=feeToday()){
  validateRecurring(next);const current=asOf.slice(0,7),oldFees=previous?.recurringFees||[],fees=next.recurringFees||[],oldPayments=previous?.feePayments||[],payments=next.feePayments||[];
  for(const old of oldFees){const fee=fees.find(f=>f.id===old.id);if(!fee||!same({...old,end:null},{...fee,end:null})||old.end!==null&&old.end!==fee.end||old.end===null&&fee.end!==null&&fee.end<current)fail();}
  // Older plans may have used different whitespace or case. Keep them readable and
  // correctable, but do not allow a new overlapping plan under another spelling.
  const live=fees.filter(f=>!isFeeVoided(next,'recurring',f.id));
  const newPlans=live.filter(f=>!oldFees.some(old=>old.id===f.id));
  const newAdvances=(next.oneTimeFees||[]).slice(previous?.oneTimeFees?.length||0);
  const known=feePeople(previous||{});
  for(const fee of [...newPlans,...newAdvances]){
    if(!known.some(person=>person.personId===fee.personId)){
      if(known.some(person=>normalizedName(person.name)===normalizedName(fee.name)))throw new Error('已有同名人员，请选择已有员工，避免分开记账。');
      known.push(fee);
    }
  }
  for(const fee of newPlans){
    if(Number(current.slice(0,4))-Number(fee.start.slice(0,4))>10)fail();
    if(live.some(other=>other.id!==fee.id&&overlaps(other,fee)&&normalizedName(other.label)===normalizedName(fee.label))){
      throw new Error('该员工已有重叠月份的同名费用，请勿重复添加。');
    }
  }
  if(payments.length<oldPayments.length||!oldPayments.every((p,i)=>same(p,payments[i])))fail();
  for(const p of payments.slice(oldPayments.length))if(p.date>asOf||p.month>current)fail();
  validateOneTimeTransition(previous,next,asOf);return next;
}
export function addRecurringFee(state,input){
  const next=structuredClone(state),fee={id:crypto.randomUUID(),personId:input.personId||crypto.randomUUID(),name:String(input.name||'').trim(),label:String(input.label||'').trim(),cents:feeCents(input.value),start:input.start,end:input.end||null};
  const names=feePeople(state);
  const existing=names.find(p=>p.personId===fee.personId);if(existing)fee.name=existing.name;
  if(input.personId&&!existing)throw new Error('请选择已有员工，或选择新员工并填写姓名。');
  (next.recurringFees??=[]).push(fee);return validateRecurringTransition(state,next);
}
export function stopRecurringFee(state,feeId,end){
  const next=structuredClone(state),fee=next.recurringFees?.find(f=>f.id===feeId);if(!fee||fee.end!==null||!month(end)||end<fee.start)fail();fee.end=end;return validateRecurringTransition(state,next);
}
export function recordFeePayment(state,charge,input){
  const next=structuredClone(state);(next.feePayments??=[]).push({id:crypto.randomUUID(),feeId:charge.feeId,personId:charge.personId,month:charge.month,cents:feeCents(input.value),date:input.date,method:input.method,note:String(input.note||'').slice(0,300)});return validateRecurringTransition(state,next);
}


// One-off advances are immutable ledger entries, never monthly schedules.
const onceFail=message=>{throw new Error(message||'一次性费用或收款无效，请核对员工、日期和金额。');};
function feePeople(state){return [...(state.stays||[])].sort((a,b)=>b.start.localeCompare(a.start)).concat(state.recurringFees||[],state.oneTimeFees||[],...(state.legacySettlements||[]).map(b=>b.rows.map(r=>({personId:r.id,name:r.name}))));}
const onceDuplicate=(a,b)=>a.personId===b.personId&&a.date===b.date&&a.label===b.label&&a.cents===b.cents&&a.note===b.note;
export function validateOneTime(state){
  const fees=state.oneTimeFees===undefined?[]:state.oneTimeFees,payments=state.oneTimePayments===undefined?[]:state.oneTimePayments;
  if(!Array.isArray(fees)||!Array.isArray(payments)||fees.length>1000||payments.length>10000)onceFail();
  const ids=new Set();
  for(const f of fees){
    if(!exact(f,['id','personId','name','label','cents','date','note'])||!uuid.test(f.id)||ids.has(f.id.toLowerCase())||!text(f.personId,100)||f.personId==='__owner'||!text(f.name,80)||!text(f.label,80)||!Number.isSafeInteger(f.cents)||f.cents<=0||f.cents>10000000||!date(f.date)||typeof f.note!=='string'||f.note.length>300)onceFail();
    ids.add(f.id.toLowerCase());
  }
  validateFeeVoids(state);
  const live=fees.filter(f=>!isFeeVoided(state,'oneTime',f.id));
  for(let i=0;i<live.length;i++)if(live.slice(0,i).some(f=>onceDuplicate(f,live[i])))onceFail('相同员工、日期、事项、金额和备注已有记录，请勿重复添加。');
  const receipts=[...(state.feePayments||[]),...[...(state.bills||[]),...(state.intervalBills||[]),...(state.legacySettlements||[])].flatMap(b=>b.payments||[])];
  const paymentIds=new Set(receipts.map(p=>String(p.id).toLowerCase())),paid=new Map();
  for(const p of payments){
    const fee=fees.find(f=>f.id===p.feeId);
    if(!exact(p,['id','feeId','personId','cents','date','method','note'])||!uuid.test(p.id)||paymentIds.has(p.id.toLowerCase())||!fee||p.personId!==fee.personId||!Number.isSafeInteger(p.cents)||p.cents<=0||!date(p.date)||p.date<fee.date||!['现金','银行转账','其他'].includes(p.method)||typeof p.note!=='string'||p.note.length>300)onceFail();
    paymentIds.add(p.id.toLowerCase());paid.set(p.feeId,(paid.get(p.feeId)||0)+p.cents);if(paid.get(p.feeId)>fee.cents)onceFail('收款不能超过该项一次性费用的未收金额。');
  }return state;
}
export function validateOneTimeTransition(previous,next,asOf=feeToday()){
  validateOneTime(next);if(!date(asOf))onceFail();
  validateVoidTransition(previous,next,asOf);
  for(const field of ['oneTimeFees','oneTimePayments']){
    const old=previous?.[field]||[],items=next[field]||[];
    if(Object.hasOwn(previous||{},field)&&!Object.hasOwn(next,field)||items.length<old.length||!old.every((x,i)=>same(x,items[i])))onceFail('已确认的一次性费用和实收不能删除、改写或重排；请刷新新版页面。');
    for(const x of items.slice(old.length))if(x.date>asOf)onceFail('只能登记已发生的费用或实际收款，日期不能晚于今天。');
  }return next;
}
export function oneTimeCharges(state,asOf=feeToday()){
  validateOneTime(state);if(!date(asOf))onceFail();
  return (state.oneTimeFees||[]).filter(f=>f.date<=asOf&&!isFeeVoided(state,'oneTime',f.id)).map(f=>{
    const payments=(state.oneTimePayments||[]).filter(p=>p.feeId===f.id),paidCents=payments.reduce((n,p)=>n+p.cents,0);
    return {kind:'oneTime',billId:f.id,feeId:f.id,personId:f.personId,name:f.name,date:f.date,title:'一次性 · '+f.label,note:f.note,dueCents:f.cents,paidCents,balanceCents:f.cents-paidCents,payments};
  });
}
export function addOneTimeFee(state,input){
  const names=feePeople(state),existing=input.personId?names.find(p=>p.personId===input.personId):null;
  if(input.personId&&!existing)onceFail('请选择已有员工，或选择新员工并填写姓名。');
  const fee={id:crypto.randomUUID(),personId:existing?.personId||crypto.randomUUID(),name:existing?.name||String(input.name||'').trim(),label:String(input.label||'').trim(),cents:feeCents(input.value),date:input.date,note:String(input.note||'').trim()};
  const next=structuredClone(state);(next.oneTimeFees??=[]).push(fee);next.oneTimePayments??=[];return validateRecurringTransition(state,next);
}
export function recordOneTimePayment(state,charge,input){
  const next=structuredClone(state);(next.oneTimePayments??=[]).push({id:crypto.randomUUID(),feeId:charge.feeId,personId:charge.personId,cents:feeCents(input.value),date:input.date,method:input.method,note:String(input.note||'').slice(0,300)});return validateRecurringTransition(state,next);
}

// A single receipt may settle several bills. Keep its allocation IDs together.
// Historical receipts predate groups, so never guess a grouping from date alone.
const billSources=['bills','intervalBills','legacySettlements'];
const feeSources=['feePayments','oneTimePayments'];
const receiptError=message=>{throw new Error(message||'收款撤销记录无效，请刷新后核对原收款。');};
const sameReceipt=(a,b)=>['personId','date','method','note'].every(field=>a[field]===b[field]);
function activeReceipts(state){
  const items=[];
  for(const source of billSources)for(const bill of state?.[source]||[]){
    for(const payment of bill.payments||[])items.push({source,billId:bill.id,payment});
  }
  for(const source of feeSources)for(const payment of state?.[source]||[])items.push({source,billId:'',payment});
  return items;
}
function validateReceiptItem(state,item,asOf){
  if(!exact(item,['source','billId','payment']))receiptError();
  const {source,billId,payment:p}=item;
  const keys=['id','personId','date','method','note','cents'];
  if(feeSources.includes(source))keys.push('feeId');
  if(source==='feePayments')keys.push('month');
  if(!exact(p,keys)||typeof p.id!=='string'||!uuid.test(p.id)||!text(p.personId,100)||p.personId==='__owner'||
    !date(p.date)||p.date>asOf||!Number.isSafeInteger(p.cents)||p.cents<=0||typeof p.note!=='string'||p.note.length>300||
    !['现金','银行转账','其他'].includes(p.method))receiptError();
  if(billSources.includes(source)){
    const bill=state[source]?.find(b=>b.id===billId),legacy=source==='legacySettlements';
    const row=(legacy?bill?.rows:bill?.result?.rows)?.find(r=>r.id===p.personId);
    if(!row||p.cents>(legacy?row.totalCents:row.total))receiptError();
  }else if(feeSources.includes(source)){
    const recurring=source==='feePayments';
    const fee=(recurring?state.recurringFees:state.oneTimeFees)?.find(f=>f.id===p.feeId);
    if(billId!==''||!fee||fee.personId!==p.personId||p.cents>fee.cents)receiptError();
    if(recurring){
      if(!month(p.month)||p.month<fee.start||fee.end&&p.month>fee.end||p.month>p.date.slice(0,7))receiptError();
    }else if(p.date<fee.date)receiptError();
  }else receiptError();
}

export function validateReceiptArchive(state,asOf=feeToday()){
  if(!Object.hasOwn(state,'receiptGroups')&&!Object.hasOwn(state,'receiptVoids'))return state;
  const {receiptGroups:groups=[],receiptVoids:voids=[]}=state;
  if(!Array.isArray(groups)||!Array.isArray(voids)||!date(asOf))receiptError();
  const all=new Map(),used=new Set(),groupFor=new Map();
  function remember(item){
    const id=item.payment?.id;
    if(typeof id!=='string'||used.has(id.toLowerCase()))receiptError('收款编号重复或已撤销，请刷新后核对。');
    used.add(id.toLowerCase());all.set(id,item);
  }
  for(const item of activeReceipts(state))remember(item);
  for(const entry of voids){
    if(!exact(entry,['personId','date','reason','items'])||!date(entry.date)||entry.date>asOf||
      !['重复录入','录入错误'].includes(entry.reason)||!Array.isArray(entry.items)||!entry.items.length)receiptError();
    for(const item of entry.items){
      validateReceiptItem(state,item,entry.date);
      if(item.payment.personId!==entry.personId||!sameReceipt(item.payment,entry.items[0].payment)){
        receiptError('只能同时撤销同一员工、同一天、同一方式和备注的收款。');
      }
      remember(item);
    }
  }
  for(const group of groups){
    if(!Array.isArray(group)||!group.length)receiptError('收款分组不能为空。');
    for(const id of group){
      const item=all.get(id);
      if(!item||groupFor.has(id))receiptError('收款分组缺少原记录或重复引用。');
      validateReceiptItem(state,item,asOf);
      if(!sameReceipt(item.payment,all.get(group[0]).payment))receiptError('同一笔收款的员工、日期、收款方式和备注须一致。');
      groupFor.set(id,group);
    }
  }
  for(const {items} of voids){
    const group=groupFor.get(items[0].payment.id);
    if(group&&group.length!==items.length||items.some(item=>groupFor.get(item.payment.id)!==group)){
      receiptError('一笔收款分摊到了多项费用，请整笔撤销，不可拆分或合并。');
    }
  }
  return state;
}
function addedReceiptIds(previous,next){
  const oldIds=new Set(activeReceipts(previous).map(item=>item.payment.id));
  return activeReceipts(next).map(item=>item.payment.id).filter(id=>!oldIds.has(id));
}
export function groupNewReceipt(previous,next){
  const ids=addedReceiptIds(previous,next);
  if(!ids.length)receiptError('没有新增的收款，不能重复登记。');
  const result=structuredClone(next);
  (result.receiptGroups??=[]).push(ids);
  validateReceiptTransition(previous,result);
  return result;
}

// Reconstruct from the actual source objects; never trust submitted amounts or bill references.
function moveReceiptToArchive(state,{personId,ids,reason},asOf){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)receiptError('请选择需要撤销的原收款，每笔只选一次。');
  const next=structuredClone(state);
  const active=new Map(activeReceipts(next).map(item=>[item.payment.id,item]));
  const items=ids.map(id=>{
    const item=active.get(id);
    if(!item||item.payment.personId!==personId)receiptError('收款已撤销或不属于该员工，请刷新后核对。');
    active.delete(id);
    return item;
  });
  const keep=p=>active.has(p.id);
  for(const source of billSources)for(const bill of next[source]||[])bill.payments=bill.payments.filter(keep);
  for(const source of feeSources)if(next[source])next[source]=next[source].filter(keep);
  (next.receiptVoids??=[]).push({personId,date:asOf,reason,items});
  return validateReceiptArchive(next,asOf);
}
export function voidReceipt(state,input){
  const today=feeToday();
  validateReceiptArchive(state,today);
  return moveReceiptToArchive(state,input,today);
}
export function validateReceiptTransition(previous,next,asOf=feeToday()){
  validateReceiptArchive(next,asOf);
  for(const field of ['receiptGroups','receiptVoids']){
    const old=previous?.[field]||[],current=next[field]||[];
    if(Object.hasOwn(previous||{},field)&&!Object.hasOwn(next,field)||current.length<old.length||
      current.length>old.length+1||!old.every((item,i)=>same(item,current[i]))){
      receiptError('收款分组和撤销记录每次只能追加一笔，不能删除或修改原记录。');
    }
  }
  if((next.receiptVoids?.length||0)>(previous?.receiptVoids?.length||0)){
    if(!previous)receiptError();
    const {personId,items,reason}=next.receiptVoids.at(-1),ids=items.map(item=>item.payment.id);
    const expected=moveReceiptToArchive(previous,{personId,ids,reason},asOf);
    if(!same(expected,next))receiptError('撤销须完整保留原收款，不能同时修改其他资料。');
    return expected;
  }
  if((next.receiptGroups?.length||0)>(previous?.receiptGroups?.length||0)){
    const added=new Set(addedReceiptIds(previous,next)),group=next.receiptGroups.at(-1);
    if(added.size!==group.length||group.some(id=>!added.has(id)))receiptError('请将这次新增的全部收款明细登记为同一笔。');
  }
  return previous;
}
