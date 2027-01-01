// Recurring costs and the daily pace, as plain calculations without the page.
//
// A recurring cost is one record: `terms` maps the month a term starts to the envelope it comes out of
// and its amount, and a term holds until a later one. Nothing is written when a new month begins. The
// cost is worked out from the record each time, so two devices cannot subtract it twice.

const upTo=(cost,month)=>Object.keys(cost.terms).filter(m=>m<=month).sort().pop();
// What a cost takes out in a month, or null before it starts and after it stops.
export function termIn(cost,month){const t=cost.terms[upTo(cost,month)];return t?.cents?t:null}

export function change(cost,month,{cat,cents}){
  const now=termIn(cost,month);
  return now&&now.cat===cat&&now.cents===cents?cost:{...cost,terms:{...cost.terms,[month]:{cat,cents}}}}

// An amount of 0 ends a cost. With no month left in which it counts, the answer is null: delete the record.
const orNothing=cost=>Object.values(cost.terms).some(t=>t.cents)?cost:null;
export function stop(cost,month){
  const before=Object.entries(cost.terms).filter(([m])=>m<month);
  return orNothing({...cost,terms:{...Object.fromEntries(before),[month]:{cat:cost.terms[upTo(cost,month)]?.cat||'',cents:0}}})}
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
