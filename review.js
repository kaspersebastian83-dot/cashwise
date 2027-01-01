// Month in review: where the money went and how that compares with the month before. Calculations only.
import{termIn}from'./plan.js';

export function monthBefore(month){const[y,m]=month.split('-').map(Number);return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`}

const began=(cats,month)=>cats.some(c=>Object.keys(c.budgets||{}).some(m=>m<=month));
function spending(costs,buys,month){
  const by=new Map,add=(cat,cents)=>by.set(cat,(by.get(cat)||0)+cents);
  for(const b of buys)add(b.cat,b.cents);
  for(const r of costs){const t=termIn(r,month);if(t)add(t.cat,t.cents)}
  return by}
const total=by=>[...by.values()].reduce((a,b)=>a+b,0);

// `buys` are the purchases of `month`, `before` those of the month before it.
// A month that is still running is compared with the same number of days of the month before, and `upto`
// is that day; otherwise a half month would always look cheap. Recurring costs count in full on both sides,
// as they do in the envelopes. A purchase dated ahead counts once its day comes. `was` is null when there is no month before to compare with.
export function review({cats,costs,buys,before,month,today}){
  const prev=monthBefore(month),[y,m]=month.split('-').map(Number),day=+today.slice(8);
  const upto=month===today.slice(0,7)&&day<new Date(y,m-1,0).getDate()?day:null;
  const now=spending(costs,month===today.slice(0,7)?buys.filter(b=>b.date<=today):buys,month);
  const then=began(cats,prev)||before.length?spending(costs,before.filter(b=>!upto||+b.date.slice(8)<=upto),prev):null;
  const rows=[...new Set([...now.keys(),...(then?.keys()||[])])]
    .map(id=>({id,name:cats.find(c=>c.id===id)?.name||'Deleted envelope',cents:now.get(id)||0,was:then&&(then.get(id)||0)}))
    .sort((a,b)=>b.cents-a.cents||b.was-a.was);
  return{total:total(now),was:then&&total(then),upto,rows}}

// Days of `month` without a purchase, up to today while the month is running. `buys` are the purchases of that
// month; a refund is not one. `of` is 0 for a month that has not started.
export function quiet(buys,month,today){
  const[y,m]=month.split('-').map(Number),now=today.slice(0,7),of=month<now?new Date(y,m,0).getDate():month===now?+today.slice(8):0;
  return{of,days:of-new Set(buys.filter(b=>b.cents>0&&b.date<=today).map(b=>b.date)).size}}
