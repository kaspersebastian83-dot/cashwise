// Purchases that log themselves, learned envelopes and favourites, as plain calculations without the page.
//
// An iPhone automation writes one small text file per Apple Pay payment: the amount on the first line, the shop on
// the second. sync.js takes it in as a "tap": {paid, what, at}, as the phone wrote it. A tap is not a purchase yet
// and takes nothing out of an envelope. Once its envelope is known it becomes the purchase with the same id, so two
// devices, or a second try, can never count it twice.
export const PAY='pay-',BANK='bank-',SAME_MS=5*60000;
const pad=n=>String(n).padStart(2,'0');
export const dayOf=at=>{const d=new Date(at);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
export const fromPay=b=>b.id.startsWith(PAY),fromBank=b=>b.id.startsWith(BANK);
// A bank books a payment on the day it was made or up to a week later
const booked=(b,day)=>b.date>=day&&b.date<=dayOf(new Date(day+'T12:00').getTime()+7*864e5);

// What the phone wrote, or null if the file is something else
export function readFile(text){
  if(text.length>500||/[\u0000-\u0008]/.test(text))return null;
  let[paid='',...rest]=text.replace(/^\ufeff/,'').split(/\r?\n/).map(l=>l.trim());
  if(rest.filter(Boolean).length>2||/^[[{]/.test(paid))return null;
  let what=rest.filter(Boolean).join(' ');
  // All on one line: the amount comes first
  if(!what){const m=paid.match(/^((?:[^\d\s]{1,4}\s?)?\d[\d.,]*(?:\s?(?:[A-Z]{3}|\p{Sc})(?!\S))?)\s+(\S.*)$/u);if(m&&!/^(?:\p{Sc}|[A-Z]{3})$/u.test(m[2]))[,paid,what]=m}
  // Without digits it is no amount: a shop alone, or a file that does not come from the automation
  if(paid&&!/\d/.test(paid))return null;
  return{paid,what:what.slice(0,120)}}

// "€12,50", "12.50 EUR" and "1.234,56 €" in cents. Another currency is not converted, and nothing or 0 is unknown: null
export function amountOf(paid,cur){
  const sign=paid.replace(/[\d.,\s\u00a0\u202f'’-]/g,'');
  if(sign){
    const own=new Set([cur]);
    for(const l of['en','de'])for(const currencyDisplay of['symbol','narrowSymbol'])own.add(new Intl.NumberFormat(l,{style:'currency',currency:cur,currencyDisplay}).formatToParts(1).find(p=>p.type==='currency').value.replace(/\s/g,''));
    if(!own.has(sign))return null}
  const s=paid.replace(/[^\d.,]/g,''),m=s.match(/^([\d.,]*?)(?:[.,](\d{1,2}))?$/);
  if(!/\d/.test(s)||!m)return null;
  const c=Number(m[1].replace(/[.,]/g,'')||0)*100+Number((m[2]||'').padEnd(2,'0'));
  return c>0&&c<1e12?c:null}

// Two branches of a shop are one shop: "REWE SAGT DANKE 44123" and "Rewe sagt Danke 871"
export function shopKey(what){
  const all=what.toLowerCase().split(/[\s*#,;:/]+/).filter(Boolean),words=all.filter(w=>!/\d/.test(w));
  return(words.length?words:all).join(' ')}

const later=(a,b)=>b.date.localeCompare(a.date)||b.at-a.at;
// Where this shop's last purchase went, and what it was called, or null. `usable` says which envelopes can take it.
export function learned(buys,what,usable){
  const key=shopKey(what);if(!key)return null;
  const last=buys.filter(b=>b.cents>0&&(shopKey(b.what)===key||b.shop&&shopKey(b.shop)===key)).sort(later)[0];
  return last&&usable(last.cat)?{cat:last.cat,what:last.what||what}:null}

// An entry that could be the same payment as this tap, or null: one typed by hand for the same amount on the same day,
// or another one from the phone, for the same amount and shop within minutes, because the automation ran twice.
// The first of two taps is the real one; the second has to ask.
export function twin(buys,taps,tap,cents,cur){
  if(!cents)return null;
  const again=(o,what)=>Math.abs(o.at-tap.at)<=SAME_MS&&(!what||!tap.what||shopKey(what)===shopKey(tap.what));
  return buys.find(b=>b.id!==tap.id&&b.cents===cents&&(fromPay(b)?again(b,b.shop||b.what):fromBank(b)?booked(b,dayOf(tap.at)):b.date===dayOf(tap.at)))||
    taps.find(o=>o.id!==tap.id&&(o.at<tap.at||o.at===tap.at&&o.id<tap.id)&&amountOf(o.paid,cur)===cents&&again(o,o.what))||null}
// The other way round: what the phone or a bank statement already brought for an amount typed by hand
export const brought=(buys,taps,date,cents,cur)=>buys.find(b=>b.cents===cents&&(fromPay(b)?b.date===date:fromBank(b)&&booked(b,date)))||
  taps.find(o=>dayOf(o.at)===date&&amountOf(o.paid,cur)===cents)||null;

// The same for a purchase that waited: what came in by itself from the day it was put off on
export const since=(buys,taps,day,cents,cur)=>buys.find(b=>b.cents===cents&&(fromPay(b)||fromBank(b))&&b.date>=day)||
  taps.find(o=>dayOf(o.at)>=day&&amountOf(o.paid,cur)===cents)||null;

// ---- favourites: bought with one tap
const norm=t=>t.trim().toLowerCase(),OFTEN=3,DAYS=90;
export const favKey=(cat,what)=>cat+'|'+norm(what);
// The id of a favourite's record comes from what it stands for, so two devices write the same one
export function favId(cat,what){let h=2166136261;for(const c of norm(what))h=Math.imul(h^c.codePointAt(0),16777619)>>>0;return cat+'-'+h.toString(36)}
// Chosen ones first, with the amount last paid. Then what was typed three times for the same amount in 90 days.
// A mark {cat, what, cents, on, at} chooses one, or with `on:false` takes one away for good.
// What Apple Pay or a bank statement brought does not count: it needs no typing.
export function favourites(buys,marks,today,usable,most=6){
  const mark=new Map(marks.map(m=>[favKey(m.cat,m.what),m])),from=dayOf(new Date(today+'T12:00').getTime()-DAYS*864e5),out=[],seen=new Map;
  for(const m of[...marks].filter(m=>m.on&&usable(m.cat)).sort((a,b)=>a.at-b.at)){
    const key=favKey(m.cat,m.what),last=buys.filter(b=>b.cents>0&&favKey(b.cat,b.what)===key).sort(later)[0];
    out.push({key,cat:m.cat,what:m.what,cents:last?.cents||m.cents})}
  for(const b of buys){
    const key=favKey(b.cat,b.what);if(!b.what.trim()||b.cents<=0||fromPay(b)||fromBank(b)||b.date<from||b.date>today||mark.has(key)||!usable(b.cat))continue;
    const s=seen.get(key)||new Map,v=s.get(b.cents)||{key,cat:b.cat,what:b.what.trim(),cents:b.cents,n:0,last:''};
    v.n++;if(b.date>=v.last){v.last=b.date;v.what=b.what.trim()}s.set(b.cents,v);seen.set(key,s)}
  const often=[...seen.values()].map(s=>[...s.values()].sort((a,b)=>b.n-a.n||b.last.localeCompare(a.last))[0]).filter(v=>v.n>=OFTEN).sort((a,b)=>b.n-a.n||b.last.localeCompare(a.last)||(a.key<b.key?-1:1));
  return[...out,...often.map(({key,cat,what,cents})=>({key,cat,what,cents}))].slice(0,most)}
