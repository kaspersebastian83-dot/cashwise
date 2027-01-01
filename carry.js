// What is left in an envelope when its month ends, and where it goes. Calculations only.
//
// A choice is one record per envelope and month: {cat, month, to, at}. `month` is the month that ended, and
// `to` is the envelope itself (the money stays) or a savings goal. The id is made of both, so two devices that
// choose for the same envelope write the same record, and nothing is carried twice.
// The amount is not stored. It is worked out from that month each time, so a purchase added to it or changed
// later changes what was carried. Only when the envelope is deleted is the amount kept, as `cents`.
import{termIn}from'./plan.js';
import{movedIn}from'./moves.js';

// The first month Cashwise was in use. Nothing is carried out of a month before it.
const FIRST='2027-01';
export const choiceId=(cat,month)=>month+'_'+cat;
export function monthAfter(month){const[y,m]=month.split('-').map(Number);return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`}

export function book({cats,costs,moves,buys,choices}){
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
  // Oldest first, because what stays in an envelope is part of what the next month has left
  for(const h of[...choices].sort((a,b)=>a.month.localeCompare(b.month))){
    const c=own.find(c=>c.id===h.cat),cents=c?left(c,h.month):h.cents||0;
    if(cents>0)carried.push({choice:h,from:'',to:h.to,cents,month:monthAfter(h.month)})}
  // Money left in months before `now` that nobody has decided about yet, oldest first
  function waiting(now){
    const made=new Set(choices.map(h=>choiceId(h.cat,h.month))),out=[];
    for(const c of own)for(let m=first(c);m&&m<now;m=monthAfter(m)){
      if(m<FIRST||made.has(choiceId(c.id,m)))continue;
      const cents=left(c,m);if(cents>0)out.push({cat:c.id,month:m,cents})}
    return out.sort((a,b)=>a.month.localeCompare(b.month))}
  return{carried,left,waiting}}
