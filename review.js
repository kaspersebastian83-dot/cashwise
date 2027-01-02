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

// The month as an account statement: dated entries with a sign, from the opening to the closing balance.
// `own` are the envelopes of the month on screen, `opening` what was carried into them and `budget` what they
// got. `due` are the month's recurring costs, `flows` all moves. Moves between two of these envelopes change no
// balance and are left out. Purchases dated ahead are `pending`. `available` is what the card shows.
// What was paid from a savings goal never was in this balance, so it stands apart.
export function statement({own,goals,opening,budget,due,flows,buys,month,today}){
  const mine=new Set(own),saved=new Set(goals),first=month+'-01',running=month===today.slice(0,7),out=[];
  const dayOf=at=>{const d=new Date(at),p=n=>String(n).padStart(2,'0'),s=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;return s.startsWith(month)?s:first};
  if(budget)out.push({kind:'budget',date:first,cents:budget});
  for(const r of due)if(mine.has(r.cat))out.push({kind:'cost',date:first,cents:-r.cents,what:r.what,cat:r.cat});
  for(const v of flows){
    if(v.month!==month||v.choice)continue;
    const to=mine.has(v.to),from=mine.has(v.from);if(to===from)continue;
    out.push({kind:to?'in':'out',date:v.date||dayOf(v.at),cents:to?v.cents:-v.cents,cat:to?v.to:v.from,other:to?v.from:v.to,at:v.at})}
  const line=b=>({kind:'buy',date:b.date,cents:-b.cents,what:b.what,cat:b.cat,at:b.at});
  const ordered=l=>l.sort((a,b)=>a.date.localeCompare(b.date)||(a.at||0)-(b.at||0)),late=b=>running&&b.date>today;
  const entries=ordered([...out,...buys.filter(b=>mine.has(b.cat)&&!late(b)).map(line)]);
  const pending=ordered(buys.filter(b=>mine.has(b.cat)&&late(b)).map(line));
  const sum=l=>l.reduce((s,x)=>s+x.cents,0),closing=opening+sum(entries);
  return{opening,entries,closing,pending,available:closing+sum(pending),savings:ordered(buys.filter(b=>saved.has(b.cat)).map(line))}}
