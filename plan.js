// Recurring costs and the daily pace, as plain calculations without the page.
//
// A recurring cost is one record: `terms` maps the month a term starts to the envelope it comes out of
// and its amount, and a term holds until a later one. Nothing is written when a new month begins. The
// cost is worked out from the record each time, so two devices cannot subtract it twice.

const upTo=(cost,month)=>Object.keys(cost.terms).filter(m=>m<=month).sort().pop();
const monthsFrom=(a,b)=>(b.slice(0,4)-a.slice(0,4))*12+(b.slice(5)-a.slice(5));
// A cost that is due every 3 or 12 months is set aside in monthly parts: its term also holds `every` and
// `total`, and the parts of one round add up to the total exactly. Its `cents` is the rounded-down part,
// which is what a device on an older version takes out each month.
export const part=(total,every,i=0)=>Math.floor(total*(i%every+1)/every)-Math.floor(total*(i%every)/every);
export const spread=(cat,total,every)=>every>1?{cat,cents:Math.max(1,Math.floor(total/every)),every,total}:{cat,cents:total};
// What a cost takes out in a month, or null before it starts and after it stops.
export function termIn(cost,month){
  const from=upTo(cost,month),t=cost.terms[from];if(!t?.cents)return null;
  return t.every>1&&t.total?{...t,cents:part(t.total,t.every,monthsFrom(from,month))}:t}

// `term` is {cat,cents} for a monthly cost, or what spread() gives for a quarterly or yearly one.
export function change(cost,month,term){
  const now=cost.terms[upTo(cost,month)],same=now?.cents&&now.cat===term.cat&&(now.every||1)===(term.every||1)&&(term.every>1?now.total===term.total:now.cents===term.cents);
  return same?cost:{...cost,terms:{...cost.terms,[month]:term}}}

// An amount of 0 ends a cost. With no month left in which it counts, the answer is null: delete the record.
const orNothing=cost=>Object.values(cost.terms).some(t=>t.cents)?cost:null;
export function stop(cost,month){
  const before=Object.entries(cost.terms).filter(([m])=>m<month);
  return orNothing({...cost,terms:{...Object.fromEntries(before),[month]:{cat:cost.terms[upTo(cost,month)]?.cat||'',cents:0}}})}
// Closing an envelope from `month` ends what a cost takes from it in that month and in every later one.
export function closeFor(cost,cat,month){
  const now=termIn(cost,month)?.cat===cat,later=Object.entries(cost.terms).some(([m,t])=>m>month&&t.cat===cat&&t.cents);
  if(!now&&!later)return cost;
  const terms=Object.fromEntries(Object.entries(cost.terms).map(([m,t])=>[m,m>month&&t.cat===cat?{...t,cents:0}:t]));
  if(now)terms[month]={cat,cents:0};
  return orNothing({...cost,terms})}
export function withoutEnvelope(cost,cat){
  if(!Object.values(cost.terms).some(t=>t.cat===cat&&t.cents))return cost;
  return orNothing({...cost,terms:Object.fromEntries(Object.entries(cost.terms).map(([m,t])=>[m,t.cat===cat?{...t,cents:0}:t]))})}

// Too fast means: what is left gives the days after today less than this share of an even day's amount.
// The slack is there so that one weekly shop early in the month is not a warning.
const ENOUGH=.75;
// The pace on `date` for its month, or null if the envelope is over budget or has only recurring costs.
export function pace({budget,fixed,spent},date){
  const[y,m,day]=date.split('-').map(Number),last=new Date(y,m,0).getDate();
  const free=budget-fixed,left=free-spent,after=last-day;
  if(free<=0||left<0)return null;
  return{perDay:Math.floor(left/(after+1)),last,fast:after>0&&left/after<ENOUGH*free/last}}
