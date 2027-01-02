// Investing, as plain calculations without the page.
//
// The plan is one record: {months, sent, rate, years}. `months` maps a month to what goes to the broker
// every month from then on, until a later month changes it; like a budget. `sent` maps a month to what
// was marked as sent for it. `rate` is the assumed growth in percent a year and `years` how far ahead
// the app looks; both are an assumption for showing what money could become, never a promise.
//
// What is invested on top of the monthly amount are moves and carried leftovers whose `to` is INVEST.
// They leave their envelope like any other move, so nothing is counted twice.
//
// A stock bought now and then is a move, too, whose `to` is STOCK, with the day as `date`. It is already invested, so
// it asks for nothing to be sent and never changes what the plan asks for. Its `from` is empty for extra money, an
// envelope or goal, or INVEST for money that was waiting to be invested: that then no longer waits.
export const INVEST='invest',STOCK='stock',RATE=5,YEARS=20,WAIT_FROM=10000,DAY=864e5;

const num=(v,most,or)=>Number.isFinite(+v)&&+v>0&&+v<=most?+v:or;
export const rateOf=plan=>num(plan?.rate,30,RATE),yearsOf=plan=>Math.round(num(plan?.years,60,YEARS));
// What an amount could be worth when it grows by `rate` percent a year for `years` years, in whole cents
export const future=(cents,rate=RATE,years=YEARS)=>Math.round(cents*Math.pow(1+rate/100,years));
// Shown without cents, and from 1000 on without the last tens: it is a guess
export const rough=cents=>cents>=100000?Math.round(cents/1000)*1000:Math.round(cents/100)*100;

// The monthly amount that applies in `month`
export const baseIn=(plan,month)=>{const k=Object.keys(plan?.months||{}).filter(m=>m<=month).sort().pop();return k?plan.months[k]||0:0};
// What was invested on top in `month`: everything moved to INVEST, less what was taken back
export const extraIn=(flows,month)=>Math.max(0,flows.reduce((s,v)=>v.month!==month?s:s+(v.to===INVEST?v.cents:0)-(v.from===INVEST?v.cents:0),0));
export const sentIn=(plan,month)=>plan?.sent?.[month]||0;
// `due` is what the month asks for, `open` what is not marked as sent yet
export function monthOf(plan,flows,month){
  const base=baseIn(plan,month),extra=extraIn(flows,month),sent=sentIn(plan,month),due=base+extra;
  return{base,extra,due,sent,open:Math.max(0,due-sent)}}
// Everything marked as sent up to `month`
export const total=(plan,month='9999-12')=>Object.entries(plan?.sent||{}).reduce((s,[m,c])=>m<=month?s+(c||0):s,0);
// What was bought outside the plan: in `month`, or in all
export const stocks=(flows,month)=>flows.reduce((s,v)=>s+(v.to===STOCK&&(!month||v.month===month)?v.cents:0),0);
// How much of the money that came on top in `month` still waits to be sent, and could pay for a stock
export const waitingIn=(plan,flows,month)=>{const m=monthOf(plan,flows,month);return Math.min(m.extra,m.open)};
const before=month=>{const[y,m]=month.split('-').map(Number);return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`};
// Months in a row with something sent, ending with `month`; a month that is still open does not break the row
export function streak(plan,month){
  let n=0,m=sentIn(plan,month)?month:before(month);
  for(;sentIn(plan,m)>0;m=before(m))n++;
  return n}
// The plan with a new monthly amount from `month` on; 0 ends it
export function setBase(plan,month,cents){
  const months={...(plan?.months||{})};
  if(baseIn(plan,month)===cents&&!(month in months))return{...plan,months};
  months[month]=cents;return{...plan,months}}
export function mark(plan,month,cents){
  const sent={...(plan?.sent||{})};if(cents>0)sent[month]=cents;else delete sent[month];
  return{...plan,sent}}

// A cost that comes back every year, invested each year instead: what that could add up to
export const futureEach=(perYear,rate=RATE,years=YEARS)=>Math.round(perYear*(Math.pow(1+rate/100,years)-1)/(rate/100));
// From this amount on, the purchase window offers to wait a day
export const waitFrom=plan=>num(plan?.waitFrom,1e11,WAIT_FROM);
// A purchase that waits is {cat, cents, what, at}. After a day it is ready to be decided.
export const ready=(wait,now)=>now-wait.at>=DAY;
// After a month with money left in an envelope: lower its budget by half of what was left, in whole fives,
// and invest that much more. 0 when that would be less than five or the whole budget.
export function step(left,budget){const s=Math.floor(left/2/500)*500;return s>=500&&s<budget?s:0}
// Half of a rise in income, in whole units
export const share=rise=>Math.floor(rise/2/100)*100;

// What went in on top of the monthly amount, on average over the months marked as sent. Stocks bought now and then are
// left out: one large purchase must not look like something that happens every month
export function extraAvg(plan){
  const sent=Object.entries(plan?.sent||{}).filter(([,c])=>c>0);
  return sent.length?Math.round(sent.reduce((s,[m,c])=>s+Math.max(0,c-baseIn(plan,m)),0)/sent.length):0}
// The years ahead, one entry a year from today: `paid` is what was put in and `worth` what it could have grown
// to, starting from `start` and adding `monthly` at the end of every month. A year of it grows by `rate`
// percent, so a single amount comes out exactly as future() has it.
export function project(start,monthly,rate=RATE,years=YEARS){
  const g=Math.pow(1+rate/100,1/12),out=[{paid:start,worth:start}];let w=start;
  for(let y=1;y<=years;y++){for(let i=0;i<12;i++)w=w*g+monthly;out.push({paid:start+monthly*12*y,worth:Math.round(w)})}
  return out}
