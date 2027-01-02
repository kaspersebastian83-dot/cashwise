// What is left in an envelope when its month ends, and where it goes. Calculations only.
//
// A choice is one record per envelope and month: {cat, month, to, at}. `month` is the month that ended, and
// `to` is the envelope itself (the money stays) or a savings goal. The id is made of both, so two devices that
// choose for the same envelope write the same record, and nothing is carried twice.
// A month that ended over its budget has its own choice, with `over`: the missing amount comes out of the next
// month of the same envelope, or `to` is empty and the next month starts fresh. It is only ever asked, never
// done by itself. Each kind counts only while the month still ends that way: a purchase added later can turn
// one into the other, and then the other question comes up.
// The amount is not stored. It is worked out from that month each time, so a purchase added to it or changed
// later changes what was carried. Only when the envelope is deleted is the amount kept, as `cents`.
//
// An envelope's rule says where its leftover goes without asking: `rest` maps a month to a `to`, and like a budget
// it holds from that month until a later one. ASK means to ask every month. What a rule carries is worked out and
// never written, so it cannot arrive twice, and a choice for a single month comes before it.
import{termIn}from'./plan.js';
import{movedIn}from'./moves.js';
import{INVEST}from'./invest.js';

// The first month Cashwise was in use. Nothing is carried out of a month before it.
const FIRST='2027-01';
export const ASK='ask';
export const choiceId=(cat,month)=>month+'_'+cat;
export function monthAfter(month){const[y,m]=month.split('-').map(Number);return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`}

// What an envelope's rule says for the money left at the end of `month`; undefined while it has none
export const ruleIn=(c,month)=>{const k=Object.keys(c.rest||{}).filter(m=>m<=month).sort().pop();return k&&c.rest[k]};
// A new rule from `now` on. It also settles the ended months in `open` that still wait for an answer, and leaves
// the months between them, which an earlier rule has settled, as they are.
export function setRule(c,to,now,open=[]){
  const rest={...(c.rest||{})};
  for(const m of[...open].sort()){
    const n=monthAfter(m),was=ruleIn({rest},m);
    if(was&&n<now&&!(n in rest)&&!open.includes(n))rest[n]=was;
    rest[m]=to}
  for(const m of Object.keys(rest))if(m>now)delete rest[m];
  if(ruleIn({rest},now)!==to)rest[now]=to;
  return rest}

// `now` is the running month. Rules only carry money out of months that have ended.
export function book({cats,costs,moves,buys,choices,now=''}){
  const own=cats.filter(c=>!c.goal),spent=new Map,key=(id,m)=>m+id;
  for(const b of buys)spent.set(key(b.cat,b.month),(spent.get(key(b.cat,b.month))||0)+b.cents);
  const first=c=>Object.keys(c.budgets||{}).sort()[0];
  // Carried amounts have the form of moves that come out of nowhere: the month that ended keeps showing what was left
  const carried=[];
  // What an envelope has left in a month, with what was carried into it; below zero when overspent
  function left(c,month){
    const from=Object.keys(c.budgets||{}).filter(m=>m<=month).sort().pop();if(!from)return 0;
    const fixed=costs.reduce((s,r)=>{const t=termIn(r,month);return t?.cat===c.id?s+t.cents:s},0);
    // A closed envelope gets no budget from the month it was closed in
    return(c.closed&&c.closed<=month?0:c.budgets[from])+movedIn(moves,c.id,month)+movedIn(carried,c.id,month)-fixed-(spent.get(key(c.id,month))||0)}
  // The rule that applies, if its target is still there
  const target=(c,month)=>{
    const to=ruleIn(c,month);
    return to===c.id?!(c.closed&&c.closed<=month)&&to:to===INVEST?to:!!to&&cats.some(g=>g.id===to&&g.goal&&!(g.closed&&g.closed<=monthAfter(month)))&&to};
  const settled=new Set,send=(h,cents)=>carried.push({choice:h,from:'',to:h.to,cents,month:monthAfter(h.month)});
  // Oldest first, because what stays in an envelope is part of what the next month has left
  const made=new Map(choices.map(h=>[key(h.cat,h.month),h])),months=new Set(choices.map(h=>h.month));
  for(let m=FIRST;m<now;m=monthAfter(m))months.add(m);
  for(const m of[...months].sort()){
    for(const h of choices)if(h.month===m&&h.cents>0&&!own.some(c=>c.id===h.cat))send(h,h.cents);
    for(const c of own){
      const cents=left(c,m),h=made.get(key(c.id,m));if(!cents)continue;
      if(h&&!!h.over===cents<0){settled.add(key(c.id,m));if(h.to)send(h,cents);continue}
      const to=cents>0&&m>=FIRST&&m<now&&m>=first(c)&&target(c,m);
      if(to){settled.add(key(c.id,m));send({id:choiceId(c.id,m),cat:c.id,month:m,to,at:Date.parse(monthAfter(m)+'-01T00:00'),auto:true},cents)}}}
  // What was left or is missing in months before `now` and nobody has decided about yet, oldest first
  function waiting(now){
    const out=[];
    for(const c of own)for(let m=first(c);m&&m<now;m=monthAfter(m)){
      if(m<FIRST||settled.has(key(c.id,m)))continue;
      // An envelope that is closed by then has no next month to take anything from
      const cents=left(c,m);if(cents>0||cents<0&&!(c.closed&&c.closed<=monthAfter(m)))out.push({cat:c.id,month:m,cents})}
    return out.sort((a,b)=>a.month.localeCompare(b.month)||(a.cents<0)-(b.cents<0))}
  return{carried,left,waiting}}
