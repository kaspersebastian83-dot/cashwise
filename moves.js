// Money moved between envelopes, and savings goals, as plain calculations without the page.
//
// A move is one record: {from, to, cents, month, at}. Both envelopes work their amount out from it, so
// it can never arrive at one end only, and syncing it again changes nothing. If one of the envelopes is
// deleted, the move stays and keeps counting for the other: the notes are still there.
//
// A savings goal is an envelope with `goal: {cents, since}` and no budgets. It does not restart each
// month: it holds all that was moved in, less what was moved out or spent.

const net=(moves,id,keep)=>moves.reduce((s,v)=>keep(v)?s+(v.to===id?v.cents:0)-(v.from===id?v.cents:0):s,0);
// What moves added to an envelope in a month; negative when more was taken out
export const movedIn=(moves,id,month)=>net(moves,id,v=>v.month===month);
// What a goal holds at the end of a month, or in all when no month is given. `buys` are its purchases.
export const saved=(moves,buys,id,month='9999-12')=>
  net(moves,id,v=>v.month<=month)-buys.reduce((s,b)=>b.cat===id&&b.month<=month?s+b.cents:s,0);
// What can still be taken out of a goal in a month without emptying it below zero in any later one
export function spare(moves,buys,id,month){
  const later=[month,...[...moves,...buys].map(x=>x.month).filter(m=>m>month)];
  return Math.min(...later.map(m=>saved(moves,buys,id,m)))}

// A goal with a date: what to put in each month from `month` on to have it all when month `by` begins,
// or null when it is reached or has no date. `late` when the date has passed.
export function monthly(goal,held,month){
  const need=goal.cents-held;if(!goal.by||need<=0)return null;
  const n=(goal.by.slice(0,4)-month.slice(0,4))*12+(goal.by.slice(5)-month.slice(5));
  return n<1?{late:true,cents:need}:{late:false,cents:Math.ceil(need/n),months:n}}
