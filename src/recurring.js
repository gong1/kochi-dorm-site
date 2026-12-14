// Monthly employee reimbursements are independent of accommodation dates.
const fail=()=>{throw new Error('固定费用或收款记录无效，请核对人员、月份和金额。');};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const month=value=>typeof value==='string'&&/^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const exact=(obj,keys)=>obj&&Object.keys(obj).sort().join(',')===keys.sort().join(',');
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function feeToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function feeCents(value){
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(String(value)))fail();
  const [whole,part='']=String(value).split('.'),n=Number(whole)*100+Number(part.padEnd(2,'0'));
  if(!Number.isSafeInteger(n)||n<=0||n>10000000)fail();return n;
}
export function validateRecurring(state){
  const fees=state.recurringFees??[],payments=state.feePayments??[];
  if(!Array.isArray(fees)||!Array.isArray(payments)||fees.length>1000||payments.length>10000)fail();
  const ids=new Set(),people=new Set([...(state.stays||[]).map(s=>s.personId),...(state.legacySettlements||[]).flatMap(b=>b.rows.map(r=>r.id))]);
  for(const fee of fees){
    if(!exact(fee,['id','personId','name','label','cents','start','end'])||!uuid.test(fee.id)||ids.has(fee.id)||!text(fee.personId,100)||fee.personId==='__owner'||!text(fee.name,80)||!text(fee.label,80)||!Number.isSafeInteger(fee.cents)||fee.cents<=0||fee.cents>10000000||!month(fee.start)||!(fee.end===null||month(fee.end)&&fee.end>=fee.start))fail();
    ids.add(fee.id);people.add(fee.personId);
  }
  for(const a of fees)for(const b of fees)if(a.id!==b.id&&a.personId===b.personId&&a.label===b.label&&(!a.end||a.end>=b.start)&&(!b.end||b.end>=a.start))fail();
  const paymentIds=new Set([...(state.oneTimePayments||[]).map(p=>p.id),...[...(state.bills||[]),...(state.intervalBills||[]),...(state.legacySettlements||[])].flatMap(b=>(b.payments||[]).map(p=>p.id))]),paid=new Map();
  for(const p of payments){
    const fee=fees.find(f=>f.id===p.feeId),key=p.feeId+'/'+p.month;
    if(!exact(p,['id','feeId','personId','month','cents','date','method','note'])||!uuid.test(p.id)||paymentIds.has(p.id)||!fee||p.personId!==fee.personId||!month(p.month)||p.month<fee.start||fee.end&&p.month>fee.end||!Number.isSafeInteger(p.cents)||p.cents<=0||!date(p.date)||p.date.slice(0,7)<p.month||!['现金','银行转账','其他'].includes(p.method)||typeof p.note!=='string'||p.note.length>300)fail();
    paymentIds.add(p.id);paid.set(key,(paid.get(key)||0)+p.cents);if(paid.get(key)>fee.cents)fail();
  }
  validateOneTime(state);return state;
}
export function recurringCharges(state,asOf=feeToday()){
  validateRecurring(state);if(!date(asOf))fail();const limit=asOf.slice(0,7),charges=[];
  for(const fee of state.recurringFees||[]){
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
  for(const fee of fees.filter(f=>!oldFees.some(old=>old.id===f.id))){if(Number(current.slice(0,4))-Number(fee.start.slice(0,4))>10)fail();}
  if(payments.length<oldPayments.length||!oldPayments.every((p,i)=>same(p,payments[i])))fail();
  for(const p of payments.slice(oldPayments.length))if(p.date>asOf||p.month>current)fail();
  validateOneTimeTransition(previous,next,asOf);return next;
}
export function addRecurringFee(state,input){
  const next=structuredClone(state),fee={id:crypto.randomUUID(),personId:input.personId||crypto.randomUUID(),name:String(input.name||'').trim(),label:String(input.label||'').trim(),cents:feeCents(input.value),start:input.start,end:input.end||null};
  const names=feePeople(state);
  const existing=names.find(p=>p.personId===fee.personId);if(existing)fee.name=existing.name;
  if(!input.personId&&names.some(p=>p.name===fee.name))throw new Error('已有同名人员，请选择已有员工，避免分开记账。');
  if((next.recurringFees||[]).some(f=>f.personId===fee.personId&&f.label===fee.label&&(!f.end||f.end>=fee.start)&&(!fee.end||fee.end>=f.start)))throw new Error('该员工已有重叠月份的同名费用，请勿重复添加。');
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
  for(let i=0;i<fees.length;i++)if(fees.slice(0,i).some(f=>onceDuplicate(f,fees[i])))onceFail('相同员工、日期、事项、金额和备注已有记录，请勿重复添加。');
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
  for(const field of ['oneTimeFees','oneTimePayments']){
    const old=previous?.[field]||[],items=next[field]||[];
    if(Object.hasOwn(previous||{},field)&&!Object.hasOwn(next,field)||items.length<old.length||!old.every((x,i)=>same(x,items[i])))onceFail('已确认的一次性费用和实收不能删除、改写或重排；请刷新新版页面。');
    for(const x of items.slice(old.length))if(x.date>asOf)onceFail('只能登记已发生的费用或实际收款，日期不能晚于今天。');
  }return next;
}
export function oneTimeCharges(state,asOf=feeToday()){
  validateOneTime(state);if(!date(asOf))onceFail();
  return (state.oneTimeFees||[]).filter(f=>f.date<=asOf).map(f=>{
    const payments=(state.oneTimePayments||[]).filter(p=>p.feeId===f.id),paidCents=payments.reduce((n,p)=>n+p.cents,0);
    return {kind:'oneTime',billId:f.id,feeId:f.id,personId:f.personId,name:f.name,date:f.date,title:'一次性 · '+f.label,note:f.note,dueCents:f.cents,paidCents,balanceCents:f.cents-paidCents,payments};
  });
}
export function addOneTimeFee(state,input){
  const names=feePeople(state),existing=input.personId?names.find(p=>p.personId===input.personId):null;
  if(input.personId&&!existing)onceFail('请选择已有员工，或选择新员工并填写姓名。');
  const fee={id:crypto.randomUUID(),personId:existing?.personId||crypto.randomUUID(),name:existing?.name||String(input.name||'').trim(),label:String(input.label||'').trim(),cents:feeCents(input.value),date:input.date,note:String(input.note||'').trim()};
  if(!input.personId&&names.some(p=>p.name===fee.name))onceFail('已有同名人员，请选择已有员工，避免分开记账。');
  const next=structuredClone(state);(next.oneTimeFees??=[]).push(fee);next.oneTimePayments??=[];return validateRecurringTransition(state,next);
}
export function recordOneTimePayment(state,charge,input){
  const next=structuredClone(state);(next.oneTimePayments??=[]).push({id:crypto.randomUUID(),feeId:charge.feeId,personId:charge.personId,cents:feeCents(input.value),date:input.date,method:input.method,note:String(input.note||'').slice(0,300)});return validateRecurringTransition(state,next);
}
