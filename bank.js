// A bank statement as a CSV file, and what on it is new, as plain calculations without the page.
//
// The columns are found by their names, as ING, other German banks and a few more write them. Trade Republic's
// "Transaktionsexport" says for each line what it is, so it has a reader of its own (tradeRepublic).
// The file is only read on the device. What is kept of a line is its purchase, or {at, what, as} once it was left
// out, both under an id worked out from the line itself. The same line in a later, overlapping file has the same id.
import{BANK,shopKey,learned,amountOf,dayOf}from'./wallet.js';
import{termIn}from'./plan.js';

// Words that only stand on lines for securities, as at a bank that also keeps the depot
const SECURITIES=/\bwertpapier(?:e|kauf|verkauf|abrechnung|sparplan|order|gesch(?:ä|ae)ft|gutschrift)?\b/i;

// ---- reading the file
// Banks write UTF-8 or the older Windows letters
export function decode(bytes){
  const b=new Uint8Array(bytes);
  if(b[0]===0xff&&b[1]===0xfe)return new TextDecoder('utf-16le').decode(b);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{return new TextDecoder('windows-1252').decode(b)}}
// ING quotes nothing, so a quote is only one if its cell also ends with one. Cells over several lines need a file that quotes
export function table(text,sep){
  const quotes=/^"/m.test(text),closes=i=>{if(quotes)return true;const end=text.indexOf('\n',i);return new RegExp('"\\s*(?:'+(sep==='\t'?'\\t':sep)+'|$)').test(text.slice(i+1,end<0?undefined:end))};
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c!=='"')cell+=c;else if(text[i+1]==='"'){cell+='"';i++}else quoted=false}
    // A quote only opens a cell at its start; within a word it is a letter like any other
    else if(c==='"'&&!cell.trim()&&closes(i)){quoted=true;cell=''}
    else if(c===sep){row.push(cell.trim());cell=''}
    else if(c==='\n'){row.push(cell.trim());rows.push(row);row=[];cell=''}
    else if(c!=='\r')cell+=c}
  if(cell||row.length){row.push(cell.trim());rows.push(row)}
  return rows}

const plainName=s=>s.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/\((?:eur|€)\)|\bin eur\b/g,'').replace(/[^a-z]/g,'');
// In the order they are preferred
const COLUMNS={
  date:['belegdatum','kaufdatum','buchungstag','buchungsdatum','buchung','bookingdate','starteddate','completeddate','datum','date','umsatztag','wertstellung','valuta','valutadatum','wertstellungvaluta','valuedate'],
  amount:['betrag','buchungsbetrag','umsatz','amount','betragineuro'],
  out:['soll','ausgang','belastung'],into:['haben','eingang','gutschrift'],side:['sollhaben','sh'],
  cur:['waehrung','currency','kontowaehrung'],
  name:['beguenstigterzahlungspflichtiger','beguenstigterauftraggeber','auftraggeberbeguenstigter','auftraggeberempfaenger','empfaengerauftraggeber','namezahlungsbeteiligter','partnername','payee','empfaenger','beguenstigter','name','haendler','merchant','transaktionsbeschreibung','beschreibung','description'],
  to:['zahlungsempfaengerin','zahlungsempfaenger'],by:['zahlungspflichtiger'],
  text:['verwendungszweck','paymentreference','vorgangverwendungszweck','zahlungsreferenz'],
  kind:['buchungstext','umsatztyp','umsatzart','vorgang','transaktionstyp'],
  state:['status','state','info']};
function columns(row){
  const names=row.map(plainName),out={};
  for(const[k,list]of Object.entries(COLUMNS))out[k]=list.map(n=>names.indexOf(n)).find(i=>i>=0)??-1;
  // "Betrag (EUR)" says the currency itself
  const i=out.amount;out.own=i>=0&&/eur|€/i.test(row[i])?'EUR':'';
  // ING writes a currency after the balance and one after the amount
  if(i>=0&&names[i+1]==='waehrung')out.cur=i+1;
  return out.date>=0&&(i>=0||out.out>=0&&out.into>=0)?out:null}

const two=n=>String(n).padStart(2,'0');
export function readDate(s){
  let m=s.match(/^(\d{4})-(\d\d)-(\d\d)/),y,mo,d;
  if(m)[,y,mo,d]=m;else{m=s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d\d)(?!\d)/);if(!m)return'';[,d,mo,y]=m;if(y.length===2)y='20'+y}
  const day=`${y}-${two(mo)}-${two(d)}`,t=new Date(day+'T12:00');
  return!isNaN(t)&&dayOf(t.getTime())===day?day:''}
// "-1.234,56", "12,50-", "−12.50 €" in cents with their sign. null if it is no amount
export function readAmount(s){
  const t=s.replace(/[\s\u00a0\u202f'’€]|EUR/g,'').replace(/[−–]/g,'-'),m=t.match(/^([+-]?)(\d[\d.,]*|[.,]\d+)([+-]?)$/);if(!m)return null;
  const p=m[2].match(/^([\d.,]*?)(?:[.,](\d{1,2}))?$/);if(!p)return null;
  const c=Number(p[1].replace(/[.,]/g,'')||0)*100+Number((p[2]||'').padEnd(2,'0'));
  return c<1e12?(m[1]==='-'||m[3]==='-'?-c:c)||0:null}

// ---- the shop behind a line
const LEGAL=/[\s,]+(?:(?:gmbh|mbh|ag|se|kg|kgaa|ohg|ug|e\.?\s?k\.?|e\.?\s?v\.?|ltd|limited|inc|b\.?v\.?|s\.?\s?[aà]\.?\s?r\.?\s?l\.?|s\.?\s?c\.?\s?a\.?|s\.a\.|ab|plc|co|et cie|\(haftungsbeschränkt\)|deutschland|europe)(?![\p{L}\p{N}])\.?|&|\+)/giu;
// REWE alone stays as it is, a whole line in capitals does not
const caps=(w,i,all)=>w.length>(all.length>1?2:4)&&w===w.toUpperCase()&&/^\p{L}+$/u.test(w)?w[0]+w.slice(1).toLowerCase():w;
export function shopOf(name,text=''){
  // comdirect puts both into one text
  const inText=text.match(/(?:Empfänger|Auftraggeber|Zahlungspflichtiger):\s*(.+?)\s*(?:Kto\/IBAN:|BLZ\/BIC:|Buchungstext:|$)/i),body=text.match(/Buchungstext:\s*(.+?)(?:\s+Ref\.|$)/i);
  let s=name||inText?.[1]||body?.[1]||text;
  // PayPal says in the text where it was bought
  if(/paypal/i.test(s)){s=(text.match(/(?:Ihr\s?Einkauf\s?bei|Your purchase at)\s+(.+?)\s*(?:,|;|\/|\bArtikel|\bEREF|\bAbbuchung|\bEnd-to-End|\bMandat|$)/i)?.[1]||'PayPal')}
  const full=s=s.replace(/\/\/?.*$/,x=>x.startsWith('//')||/\/[A-Z]{2}$/.test(x)?'':x)
    .replace(/^\s*(?:(?:visa|mastercard|debit|kartenzahlung|girocard)\b[\s:-]*)+/i,'').replace(/^\s*(?:sumup|zettle|sq|izettle)\s*[*._]+\s*/i,'')
    .replace(/\*(?=\w*\d)\w{6,}$/,'').replace(/\s+(?:Kartenzahlung|End-to-End|EREF|MREF|Mandatsref|IBAN|Kto|Kd-?Nr)\b.*$/i,'').replace(/\s+/g,' ').trim();
  s=full.replace(LEGAL,' ').replace(/\s+/g,' ').trim()||full;
  return s.replace(/(\p{L}.*?)(?:\s+[\d-]{2,})+$/u,'$1').split(' ').map(caps).join(' ').slice(0,60).trim()}

// ---- whose accounts these are
// Money between one's own accounts is not spent. The owner's name and account number are in ING's file, above the columns;
// only a fingerprint of them is kept, so that later files can be compared.
const OWN='own-',mark=s=>OWN+hash(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ')),ibanMark=s=>OWN+hash(s.replace(/\s/g,'').toUpperCase());
function owner(rows){
  const of=k=>rows.find(r=>r[0]?.toLowerCase()===k&&r[1])?.[1],iban=of('iban'),name=of('kunde');
  return[iban&&ibanMark(iban),name&&mark(name)].filter(Boolean)}

// What of Trade Republic's cash lines can be a purchase. Securities, savings plans, interest, dividends, Saveback and taxes are not
const TR_CARD=/^CARD_/,TR_PAY=/^(?:CARD_|TRANSFER_|CUSTOMER_|VIBAN_|PAYMENT|GENERAL_|MANUAL_CASH|FEE$)/;
function tradeRepublic(rows,cur){
  const names=rows[0].map(x=>x.toLowerCase()),get=(r,k)=>r[names.indexOf(k)]||'',seen=new Map,lines=[];
  for(const r of rows.slice(1)){
    // Amounts come as "-53.060000", and what was charged on top stands next to it
    const cents=Math.round(['amount','fee','tax'].reduce((s,k)=>s+(Number(get(r,k))||0),0)*100),date=readDate(get(r,'date')||get(r,'datetime')),type=get(r,'type').toUpperCase(),text=get(r,'description');
    if(!date||!cents)continue;
    const who=text.match(/\btransfer (?:from|for|to) (.+?)\s*(?:\(([A-Z]{2}\d{2}[A-Z\d ]+)\))?$/i),iban=get(r,'counterparty_iban')||who?.[2]||'',name=get(r,'name')||get(r,'counterparty_name')||who?.[1]||text;
    lines.push({...line(seen,date,cents,name,get(r,'payment_reference')||text),cur:get(r,'currency')||cur,wait:false,broker:true,card:TR_CARD.test(type),iban,skip:get(r,'category').toUpperCase()!=='CASH'||!TR_PAY.test(type)?'invest':''})}
  return{lines,own:[]}}
function line(seen,date,cents,name,purpose,day=date){
  const key=[day,cents,name,purpose].join('|').toLowerCase().replace(/[^\p{L}\p{N}|-]/gu,''),n=(seen.get(key)||0)+1;seen.set(key,n);
  return{id:BANK+hash(key+'#'+n),date,cents,shop:shopOf(name,purpose),name,text:name+' '+purpose}}

// {lines, own} of the file, or null if it has no columns for the day and the amount.
// `cents` is as on the statement: below zero for what was paid. `wait` is a line the bank has not booked yet.
export function readStatement(text,cur='EUR'){
  text=text.replace(/^\ufeff/,'');if(/\u0000/.test(text))return null;
  for(const sep of[';',',','\t']){
    const rows=table(text,sep),at=rows.findIndex((r,i)=>i<60&&r.length>2&&columns(r));if(at<0)continue;
    if(rows[at].includes('transaction_id')&&rows[at].includes('category'))return tradeRepublic(rows.slice(at),cur);
    const c=columns(rows[at]),get=(r,k)=>c[k]>=0?r[c[k]]||'':'',seen=new Map,lines=[];
    for(const r of rows.slice(at+1)){
      let cents;
      if(c.amount>=0){cents=readAmount(get(r,'amount'));if(cents!==null&&/^s/i.test(get(r,'side')))cents=-Math.abs(cents)}
      else{const a=readAmount(get(r,'out')),b=readAmount(get(r,'into'));cents=a?-Math.abs(a):b}
      const state=get(r,'state'),rawDate=get(r,'date'),wait=/vorgemerkt|pending|offen|ausstehend/i.test(state+' '+rawDate);
      // Another date column may be filled where this one is not
      let date=readDate(rawDate);
      if(!date&&!wait||!cents||/reverted|declined|failed|storniert|abgelehnt/i.test(state))continue;
      const name=get(r,'name')||(cents<0?get(r,'to'):get(r,'by')),kind=get(r,'kind'),purpose=get(r,'text')||kind;
      // Card payments often carry the day of the payment, which is earlier than the day it was booked. ING leaves out the year
      const short=purpose.match(/KAUFUMSATZ\s*(\d\d)\.(\d\d)/),y=+date.slice(0,4),of=y=>short?readDate(`${short[1]}.${short[2]}.${y}`):'';
      const paid=readDate(purpose.match(/\b\d{4}-\d\d-\d\d(?=T\d\d[:.]\d\d)/)?.[0]||'')||(of(y)>date?of(y-1):of(y)),gap=paid&&date?daysFrom(paid,date):-1;
      lines.push({...line(seen,date,cents,name,purpose,date),date:gap>=0&&gap<=10?paid:date,cur:c.own||get(r,'cur').replace('€','EUR')||cur,wait,card:/KAUFUMSATZ|^VISA /i.test(name+' '+purpose),iban:'',...(SECURITIES.test([name,kind,purpose].join(' '))?{skip:'invest'}:{})})}
    return{lines,own:owner(rows.slice(0,at))}}
  return null}
function hash(s){
  let a=2166136261,b=0x9e3779b9;
  for(const ch of s){const c=ch.codePointAt(0);a=Math.imul(a^c,16777619)>>>0;b=Math.imul(b^c,0x85ebca6b)>>>0;b=(b^b>>>13)>>>0}
  return a.toString(36)+b.toString(36)}
const daysFrom=(a,b)=>Math.round((new Date(b+'T12:00')-new Date(a+'T12:00'))/864e5);

// ---- what is new
const words=s=>shopKey(s).split(' ').filter(Boolean);
// "Rewe" and "Rewe sagt Danke" are one shop, "Deutsche Bahn" and "Deutsche Post" are not
const kin=(a,b)=>{const x=words(a),y=words(b),n=Math.min(x.length,y.length);return n>0&&x.slice(0,n).join(' ').length>2&&x.slice(0,n).every((w,i)=>w===y[i])};
// With the same amount and about the same day, the first word is enough
const alike=(a,b)=>!!a&&!!b&&(kin(a,b)||words(a)[0]===words(b)[0]&&words(a)[0]?.length>3);
const names=b=>[b.what,b.shop].filter(Boolean);
// These stand between the shop and the bank, so their name says nothing about the envelope
const AGENT=/^(?:paypal|klarna)$/i;
function envelopeOf(buys,shop,usable){
  if(!shop||AGENT.test(shop))return null;
  const same=learned(buys,shop,usable);if(same)return same;
  const near=buys.filter(b=>b.cents>0&&names(b).some(n=>kin(n,shop))).sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at)[0];
  return near&&usable(near.cat)?{cat:near.cat,what:shop}:null}
// A bank books a payment up to a week after it was made
const BEFORE=7,near=(made,booked)=>{const n=daysFrom(made,booked);return n>=-1&&n<=BEFORE};

// A friend who sends the same amount in the same week is no transfer of one's own: two names have to have a word in common
const nameless=n=>!n.trim()||/^(?:incoming|outgoing) transfer\b|trade republic/i.test(n),person=n=>n.toLowerCase().split(/[^\p{L}]+/u).filter(w=>w.length>2);
const oneself=(a,b)=>nameless(a)||nameless(b)||person(a).some(w=>person(b).includes(w));
// One's own transfers: to a marked name or account, to Trade Republic, or out of one file and into another within days
export function ownMoves(files,own){
  const known=new Set([...own,...files.flatMap(f=>f.own)]),out=new Set,all=files.flatMap((f,i)=>f.lines.filter(l=>!l.skip&&!l.wait).map(l=>({l,i}))),taken=new Set;
  for(const{l}of all)if(l.iban&&known.has(ibanMark(l.iban))||!l.card&&l.name&&known.has(mark(l.name))||!l.broker&&/\btrade republic\b/i.test(l.name))out.add(l.id);
  for(const a of all)if(a.l.cents<0&&!a.l.card){
    const b=all.find(b=>b.i!==a.i&&b.l.cents===-a.l.cents&&!b.l.card&&!taken.has(b.l)&&oneself(a.l.name,b.l.name)&&Math.abs(daysFrom(a.l.date,b.l.date))<=4);
    if(b){taken.add(b.l);out.add(a.l.id).add(b.l.id)}}
  return out}

// Sorts the lines against what is in the app. `done` are the records of lines that were left out before.
// Each row: {line, cat, what, out, why, match, tap}. `out` is left out unless someone chooses otherwise, `why` says for
// what reason: 'buy' (a purchase like it is here), 'stock' (a stock like it was noted under Investing), 'cost' (a recurring
// cost, which the app takes out itself) or 'before' (this name was left out last time). `tap` is the Apple Pay payment this line belongs to.
// What needs no question is only counted in `here`, and comes back in `known` to be remembered.
export function sortOut(files,{buys,taps,costs,done,cur,from,usable,stocks=[]}){
  const own=ownMoves(files,done.map(d=>d.id)),lines=[...new Map(files.flatMap(f=>f.lines).map(l=>[l.id,l])).values()];
  const rows=[],known=[],count={own:0,invest:0,back:0,here:0,income:0,wait:0,early:0,foreign:0};
  const ids=new Set(lines.map(l=>l.id)),decided=new Set([...done.map(d=>d.id),...buys.map(b=>b.id)]),used=new Set(done.map(d=>d.as).filter(Boolean));
  const open=[];
  for(const l of[...lines].sort((a,b)=>a.date.localeCompare(b.date))){
    if(l.wait)count.wait++;
    else if(l.date<from)count.early++;
    else if(l.skip)count.invest++;
    else if(own.has(l.id))count.own++;
    else if(decided.has(l.id))count.here++;
    else if(l.cur!==cur)count.foreign++;
    else open.push({line:l,cents:-l.cents})}
  // The surest pairs first, so that a purchase with the right name is not taken by another line with the same amount
  const pair=(list,ok)=>{for(const r of open){
    if(r.match)continue;
    const fits=list.filter(x=>!used.has(x.id)&&ok(r,x)).sort((a,b)=>Math.abs(daysFrom(a.date,r.line.date))-Math.abs(daysFrom(b.date,r.line.date)));
    if(fits[0]){r.match=fits[0];used.add(fits[0].id)}}};
  const was=buys.filter(b=>!ids.has(b.id)).map(b=>({...b,type:'buy'}));
  const waiting=taps.map(t=>({...t,type:'tap',date:dayOf(t.at),cents:amountOf(t.paid,cur)}));
  const about=(r,x)=>names(x).some(n=>alike(n,r.line.shop));
  // What an earlier file brought is only the same if its day is, too: another export of the bank may word a line differently
  const fits=(r,x)=>x.cents===r.cents&&(x.id.startsWith(BANK)?x.date===r.line.date&&about(r,x):near(x.date,r.line.date));
  const all=[...was,...waiting];
  // Paid and given back in full before it was ever taken in: nothing to log. A payment that is here already, typed in
  // or from the phone, stays, and so does its refund, which belongs in the same envelope
  for(const r of[...open])if(r.cents<0){
    const b=open.find(b=>b.cents===-r.cents&&!b.refunded&&b.line.date<=r.line.date&&r.line.shop&&shopKey(b.line.shop)===shopKey(r.line.shop));
    if(!b)continue;
    if(all.some(x=>!used.has(x.id)&&fits(b,x))){b.refunded=true;r.of=b}
    else{count.back+=2;open.splice(open.indexOf(r),1);open.splice(open.indexOf(b),1)}}
  pair(all,(r,x)=>fits(r,x)&&about(r,x));
  // A stock that was noted under Investing is no spending. Under its own name that needs no question
  const bought=stocks.map(s=>({...s,type:'stock'}));
  pair(bought,(r,x)=>fits(r,x)&&about(r,x));
  // Recurring costs are taken out every month without a purchase, so their bill must not be one
  for(const r of open){
    if(r.match||r.cents<=0)continue;
    const month=r.line.date.slice(0,7),soon=dayOf(new Date(r.line.date+'T12:00').getTime()+6*864e5).slice(0,7);
    for(const m of new Set([month,soon])){
      const hit=costs.map(c=>{const t=termIn(c,m);if(!t)return null;
        const id='cost:'+c.id+':'+m,named=words(c.what).length>0&&(' '+shopKey(r.line.text)+' ').includes(' '+words(c.what).join(' ')+' '),before=done.some(d=>d.as?.startsWith('cost:'+c.id+':')&&shopKey(d.what||'')===shopKey(r.line.shop));
        return used.has(id)||!((t.total||t.cents)===r.cents||named||before)?null:{type:'cost',id,what:c.what,sure:before||named&&(t.total||t.cents)===r.cents,n:before*4+named*2+((t.total||t.cents)===r.cents)}}).filter(Boolean).sort((a,b)=>b.n-a.n)[0];
      if(hit){r.match=hit;used.add(hit.id);break}}}
  pair(all,fits);
  pair(bought,fits);
  // A payment whose amount the phone did not get: the bank knows it
  pair(waiting.filter(t=>t.cents===null),(r,x)=>r.cents>0&&near(x.date,r.line.date)&&about(r,x));
  for(const{line,cents,match:m,of}of open){
    const can=id=>usable(id,line.date.slice(0,7)),paid=of?.match?.cat;
    const to=(paid&&can(paid)?{cat:paid,what:line.shop}:null)||envelopeOf(buys,line.shop,can);
    if(m?.type==='tap'){const k=envelopeOf(buys,m.what,id=>usable(id,m.date.slice(0,7)))||to;rows.push({line,cents,tap:m,date:m.date,cat:k?.cat||'',what:k?.what||m.what||line.shop});continue}
    if(m&&(m.type==='cost'?m.sure:about({line},m))&&!m.id.startsWith(BANK)){count.here++;known.push({id:line.id,as:m.id,what:line.shop});continue}
    // Money that comes in is a refund only from a shop that is known
    if(cents<0&&!m&&!to&&!of){count.income++;continue}
    const before=!m&&!to&&line.shop&&!AGENT.test(line.shop)&&done.some(d=>!d.as&&d.what&&shopKey(d.what)===shopKey(line.shop));
    rows.push({line,cents,date:line.date,cat:to?.cat||'',what:to?.what||line.shop,out:!!m||before,why:m?m.type:before?'before':'',match:m||null})}
  return{rows,known,count}}
