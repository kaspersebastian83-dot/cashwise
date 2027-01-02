import test from 'node:test';
import assert from 'node:assert/strict';
import {decode,readStatement,readAmount,readDate,shopOf,sortOut} from '../bank.js';
import {twin,brought,favourites} from '../wallet.js';

// Every statement here is made up. The column names are those the banks use.
const SPARKASSE='"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"\n';
const spk=(day,name,amount,text='',info='Umsatz gebucht')=>`"DE00";"${day}";"${day}";"KARTENZAHLUNG";"${text}";"";"";"";"";"";"";"${name}";"";"";"${amount}";"EUR";"${info}"\n`;
const lines=(t,c)=>readStatement(t,c).lines;
const spkFile=(...rows)=>lines(SPARKASSE+rows.map(r=>spk(...r)).join(''));
const short=ls=>ls.map(l=>[l.date,l.cents,l.shop]);

test('a Sparkasse file, with the day of the card payment from its text',()=>{
  const ls=spkFile(['15.01.27','REWE SAGT DANKE 1234//BERLIN/DE','-23,40','2027-01-12T18:32 Debitk.1 2029-12'],['16.01.27','Muster GmbH','2.500,00','Gehalt'],['17.01.27','Shop','-5,00','','Umsatz vorgemerkt']);
  assert.deepEqual(short(ls),[['2027-01-12',-2340,'Rewe Sagt Danke'],['2027-01-16',250000,'Muster'],['2027-01-17',-500,'Shop']]);
  assert.deepEqual(ls.map(l=>l.wait),[false,false,true])});
test('files of other banks, with lines above the columns',()=>{
  const dkb='"Girokonto";"DE00"\n""\n"Kontostand vom 20.01.2027:";"1.234,56 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID"\n"12.01.27";"12.01.27";"Gebucht";"Ich";"Buchladen Seite";"VISA Debitkartenumsatz";"Ausgang";"";"-1.019,99";""\n';
  assert.deepEqual(short(lines(dkb)),[['2027-01-12',-101999,'Buchladen Seite']]);
  const ing='Umsatzanzeige;Datei erstellt am: 20.01.2027\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n12.01.2027;12.01.2027;VISA BAECKEREI KRUME;Lastschrift;NR 1;900,00;EUR;-3,20;EUR\n';
  assert.deepEqual(short(lines(ing)),[['2027-01-12',-320,'Baeckerei Krume']]);
  const com=';\n"Umsätze Girokonto";"Zeitraum: 30 Tage";\n"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";\n"12.01.2027";"12.01.2027";"Lastschrift / Belastung";"Auftraggeber: Stromwerk AG Buchungstext: Abschlag Januar Ref. X1";"-85,00";\n"offen";"13.01.2027";"Kartenverfügung";"Buchungstext: Kino Ref. X2";"-12,00";\n';
  const c=lines(com);assert.deepEqual(short(c)[0],['2027-01-12',-8500,'Stromwerk']);assert.equal(c[1].wait,true);
  const n26='"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2027-01-12,2027-01-12,"Cafe, Ecke",,Presentment,,Main,-4.5,,,\n';
  assert.deepEqual(short(lines(n26)),[['2027-01-12',-450,'Cafe, Ecke']]);
  assert.deepEqual(short(lines('Datum;Text;Soll;Haben\n12.01.2027;x;10,00;\n13.01.2027;x;;7,00\n')).map(l=>l[1]),[-1000,700])});
test('a file without transactions is refused',()=>{
  for(const t of['','hello','%PDF-1.7 \u0000','a;b;c\n1;2;3',JSON.stringify({v:1})])assert.equal(readStatement(t),null)});
test('letters, amounts and days',()=>{
  assert.equal(decode(Uint8Array.from([0x42,0xe4,0x63])),'Bäc');assert.equal(decode(new TextEncoder().encode('Bäc')),'Bäc');
  assert.deepEqual(['-1.234,56','12,50-','−12.50 €','1.234','-4.5','+7','abc',''].map(readAmount),[-123456,-1250,-1250,123400,-450,700,null,null]);
  assert.deepEqual(['31.12.26','2027-01-02T10:00','31.02.2027','x'].map(readDate),['2026-12-31','2027-01-02','',''])});
test('the shop is found behind PayPal and card words',()=>{
  assert.equal(shopOf('PayPal Europe S.a.r.l. et Cie S.C.A','1041/PP.1.PP/. Spotify AB, Ihr Einkauf bei Spotify AB'),'Spotify');
  assert.equal(shopOf('PayPal Europe S.a.r.l. et Cie S.C.A','irgendwas'),'PayPal');
  assert.equal(shopOf('SumUp *Eisdiele'),'Eisdiele');assert.equal(shopOf('H&M'),'H&M');assert.equal(shopOf('Seifert'),'Seifert')});

const buy=(id,cents,what,date,x={})=>({id,cat:'g',cents,what,date,month:date.slice(0,7),at:Date.parse(date+'T12:00'),...x});
const sort=(lines,x={})=>sortOut(Array.isArray(lines)?[{lines,own:[]}]:lines.files,{buys:[],taps:[],costs:[],done:[],cur:'EUR',from:'2027-01-01',usable:()=>true,...x});
const row=r=>[r.what,r.cat,r.out||false,r.why||''];

test('the same line has the same id in a later file, and two equal lines stay two',()=>{
  const a=['12.01.27','Automat','-2,00'],b=['13.01.27','Kiosk','-3,00'];
  const one=spkFile(a,a),two_=spkFile(b,a,a);
  assert.equal(new Set(one.map(l=>l.id)).size,2);assert.deepEqual(two_.slice(1).map(l=>l.id),one.map(l=>l.id));
  const done=sort(two_,{buys:[buy(one[0].id,200,'Automat','2027-01-12')],done:[{id:one[1].id,at:1}]});
  assert.equal(done.count.here,2);assert.deepEqual(done.rows.map(r=>r.what),['Kiosk'])});
test('what Apple Pay or a person logged is not taken in again',()=>{
  const ls=spkFile(['15.01.27','REWE Markt GmbH','-23,40'],['15.01.27','Edeka Muster','-8,00'],['15.01.27','Online AG','-50,00']);
  const r=sort(ls,{buys:[buy('pay-1',2340,'Rewe','2027-01-12',{shop:'REWE SAGT DANKE 99'}),buy('p2',800,'','2027-01-14')]});
  assert.equal(r.count.here,1);assert.deepEqual(r.known.map(k=>k.as),['pay-1']);
  assert.deepEqual(r.rows.map(row),[['Edeka Muster','',true,'buy'],['Online','',false,'']])});
test('one purchase answers for one line only, and the right name comes first',()=>{
  const ls=spkFile(['13.01.27','Kiosk Nord','-5,00'],['14.01.27','Cafe Ecke','-5,00']);
  const r=sort(ls,{buys:[buy('p1',500,'Cafe Ecke','2027-01-13')]});
  assert.equal(r.count.here,1);assert.deepEqual(r.rows.map(row),[['Kiosk Nord','',false,'']])});
test('a purchase from long before, or after, is another one',()=>{
  const ls=spkFile(['20.01.27','Cafe Ecke','-5,00']);
  for(const d of['2027-01-12','2027-01-22'])assert.equal(sort(ls,{buys:[buy('p1',500,'Cafe Ecke',d)]}).rows[0].cat,'g')});
test('a waiting Apple Pay payment and its line become one, also without an amount',()=>{
  const at=new Date('2027-01-12T18:00').getTime(),ls=spkFile(['15.01.27','REWE SAGT DANKE','-23,40']);
  for(const paid of['23,40 €','']){const r=sort(ls,{taps:[{id:'pay-9',paid,what:'Rewe',at}]}).rows[0];assert.equal(r.tap.id,'pay-9');assert.equal(r.date,'2027-01-12');assert.equal(r.cents,2340)}});
test('recurring costs stay out, and after the first time without a question',()=>{
  const costs=[{id:'rent',what:'Miete',terms:{'2027-01':{cat:'h',cents:95000}}},{id:'gym',what:'Sport',terms:{'2027-01':{cat:'f',cents:2500}}}];
  const ls=spkFile(['02.01.27','Hausverwaltung','-950,00','Miete Januar'],['04.01.27','Fitwerk','-25,00']);
  const r=sort(ls,{costs});assert.deepEqual(r.known.map(k=>k.as),['cost:rent:2027-01']);assert.deepEqual(r.rows.map(row),[['Fitwerk','',true,'cost']]);
  const next=sort(spkFile(['04.02.27','Fitwerk','-27,00']),{costs,done:[{id:'bank-x',what:'Fitwerk',as:'cost:gym:2027-01',at:1}]});
  assert.equal(next.count.here,1)});
test('envelopes are learned, names that were left out stay out, income and early lines are not listed',()=>{
  const ls=spkFile(['12.01.27','Edeka Muster GmbH','-10,00'],['12.01.27','Broker AG','-400,00'],['12.01.27','Arbeit GmbH','2000,00'],['13.01.27','Edeka Muster GmbH','4,00'],['30.12.26','Alt','-1,00'],['12.01.27','Deutsche Post','-3,00']);
  const r=sort(ls,{buys:[buy('p1',777,'Edeka','2027-01-02'),buy('p2',900,'Deutsche Bahn','2027-01-02')],done:[{id:'bank-z',what:'Broker',at:1}]});
  assert.deepEqual(r.rows.map(row),[['Edeka Muster','g',false,''],['Broker','',true,'before'],['Deutsche Post','',false,''],['Edeka Muster','g',false,'']]);
  assert.equal(r.rows[3].cents,-400);assert.deepEqual([r.count.income,r.count.early],[1,1])});
test('what the bank brought is noticed when Apple Pay or a person brings it later, and is no favourite',()=>{
  const b=buy('bank-1',2340,'Rewe','2027-01-15'),tap={id:'pay-1',paid:'23,40 €',what:'Rewe',at:new Date('2027-01-12T18:00').getTime()};
  assert.equal(twin([b],[tap],tap,2340,'EUR'),b);assert.equal(brought([b],[],'2027-01-12',2340,'EUR'),b);assert.equal(brought([b],[],'2027-01-16',2340,'EUR'),null);
  assert.deepEqual(favourites([1,2,3].map(i=>({...b,id:'bank-'+i})),[],'2027-01-20',()=>true),[])});

// ---- ING and Trade Republic together
const ING=(...rows)=>'Umsatzanzeige;Datei erstellt am: 31.01.2027 09:00\n\nIBAN;DE00 1111 2222 3333 4444 55\nKontoname;Girokonto\nBank;ING\nKunde;Erika Beispiel\nZeitraum;01.01.2027 - 31.01.2027\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n'+rows.map(([d,n,t,a,k='Lastschrift'])=>`${d};${d};${n};${k};${t};1.000,00;EUR;${a};EUR\n`).join('');
const COLS='datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id,counterparty_name,counterparty_iban,payment_reference,mcc_code'.split(',');
const TR=(...rows)=>[COLS,...rows.map(r=>COLS.map(c=>({account_type:'DEFAULT',category:'CASH',currency:'EUR',...r})[c]??''))].map(r=>r.map(c=>`"${c}"`).join(',')).join('\n')+'\n';

test('ING: nothing is quoted, and the day of the payment stands in the text without a year',()=>{
  const ls=lines(ING(['04.01.2027','VISA LIDL SAGT DANKE','NR XXXX 1234 MUSTERSTADT DE KAUFUMSATZ 31.12 14.20 123456 ARN000 Apple Pay','-14,20'],['05.01.2027','"Cafe" Ecke','Kaffee','-3,00'],['05.01.2027','VISA AMZN MKTP DE*CB3UF2VD5','x','-7,00']));
  assert.deepEqual(short(ls),[['2026-12-31',-1420,'Lidl Sagt Danke'],['2027-01-05',-300,'"Cafe" Ecke'],['2027-01-05',-700,'Amzn Mktp DE']]);
  const ref=ING(['05.01.2027','Shop','x','-3,00']).replace('Verwendungszweck;','Verwendungszweck;Referenz;').replace(';x;',';x;R1;');
  assert.equal(lines(ref)[0].id,lines(ING(['05.01.2027','Shop','x','-3,00']))[0].id)});
test('Trade Republic: card payments count, securities and interest do not',()=>{
  const f=readStatement(TR(
    {date:'2027-01-08',type:'CARD_TRANSACTION',name:'Kiosk Nord',amount:'-53.060000',description:'Kiosk Nord'},
    {date:'2027-01-08',type:'CARD_TRANSACTION_INTERNATIONAL',name:'Shop Abroad',amount:'-10.00',fee:'-0.50',original_amount:'-11',original_currency:'USD'},
    {date:'2027-01-09',category:'TRADING',type:'BUY',name:'World ETF',amount:'-400.00',fee:'-1.00'},{date:'2027-01-09',type:'INTEREST_PAYMENT',amount:'3.10'},{date:'2027-01-09',type:'BENEFITS_SAVEBACK',amount:'-2.00'},{date:'2027-01-09',type:'PRIVATE_MARKET_BUY',amount:'-20.00'},
    {date:'2027-01-10',type:'CARD_TRANSACTION',name:'Moebel Ost',amount:'-80.00'},{date:'2027-01-12',type:'CARD_TRANSACTION',name:'Moebel Ost',amount:'80.00'}));
  const r=sort({files:[f]});
  assert.deepEqual(r.rows.map(x=>[x.what,x.cents]),[['Kiosk Nord',5306],['Shop Abroad',1050]]);assert.deepEqual([r.count.invest,r.count.back],[4,2])});
test('money between the two accounts is not spent, also when only one file is read later',()=>{
  const ing=readStatement(ING(['05.01.2027','Trade Republic Bank GmbH','Sparen','-400,00'],['20.01.2027','Jemand','Eingang','150,00','Gutschrift'],['21.01.2027','Vermieter','Nebenkosten','-150,00']));
  const out=(date,x)=>({date,type:'TRANSFER_INSTANT_OUTBOUND',amount:'-150.00',...x});
  const tr=readStatement(TR({date:'2027-01-05',type:'TRANSFER_INBOUND',amount:'400.00',description:'Incoming transfer from Erika Beispiel (DE00111122223333444455)'},out('2027-01-19',{description:'Outgoing transfer'}),out('2027-01-20',{description:'Outgoing transfer for Anna Anders (DE99000000000000000000)'})));
  const both=sort({files:[ing,tr]});assert.deepEqual(both.rows.map(r=>r.what),['Anna Anders','Vermieter']);assert.equal(both.count.own,4);
  assert.equal(ing.own.length,2);assert.ok(!JSON.stringify(ing.own).includes('Beispiel'));
  const own=ing.own.map(id=>({id,at:1}));
  for(const x of[{counterparty_iban:'DE00 1111 2222 3333 4444 55'},{counterparty_name:'BEISPIEL ERIKA'},{description:'Outgoing transfer for Erika Beispiel (DE00111122223333444455)'}]){
    const r=sort({files:[readStatement(TR(out('2027-01-28',x)))]},{done:own});assert.deepEqual([r.rows.length,r.count.own],[0,1])}});
test('a stock noted under Investing is not spent a second time',()=>{
  const stocks=[{id:'s1',cents:32550,what:'Muster AG',date:'2027-01-12'},{id:'s2',cents:20000,what:'',date:'2027-01-12'}];
  const ls=spkFile(['13.01.27','Muster AG','-325,50'],['13.01.27','Broker Beispiel','-200,00'],['13.01.27','Rewe','-20,00']);
  const r=sort(ls,{stocks});
  assert.equal(r.count.here,1);assert.deepEqual(r.known.map(k=>k.as),['s1']);
  assert.deepEqual(r.rows.map(row),[['Broker Beispiel','',true,'stock'],['Rewe','',false,'']]);
  // Once left out, it stays away
  assert.equal(sort(ls,{stocks,done:[{id:r.rows[0].line.id,as:'s2'},...r.known]}).rows.length,1)});
test('a bank that keeps the depot, too, names its securities, and they are not spending',()=>{
  const ing='Umsatzanzeige;Datei erstellt am: 20.01.2027\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n12.01.2027;12.01.2027;Bank;Wertpapierkauf;ISIN DE0000000000 Muster;900,00;EUR;-325,50;EUR\n12.01.2027;12.01.2027;Laden;Lastschrift;Papier;900,00;EUR;-3,20;EUR\n';
  const r=sort(lines(ing));assert.equal(r.count.invest,1);assert.deepEqual(r.rows.map(x=>x.what),['Laden'])});
test('a statement with nothing but incoming money suggests no purchases',()=>{
  const f=readStatement(ING(...[['10,00','A'],['20,00','B'],['30,00','C']].map(([a,n])=>['05.01.2027',n,'Eingang',a,'Gutschrift'])));
  assert.deepEqual(f.lines.map(l=>l.cents),[1000,2000,3000]);
  const r=sort({files:[f]});assert.deepEqual([r.rows.length,r.count.income],[0,3])});
test('a refund counts when its purchase is here already',()=>{
  const ls=spkFile(['05.02.27','Schuhhaus Muster','-80,00'],['15.02.27','Schuhhaus Muster','80,00']);
  assert.deepEqual([sort(ls).rows.length,sort(ls).count.back],[0,2]);
  // Typed in under the shop's name: only the refund is new
  let r=sort(ls,{buys:[buy('a',8000,'Schuhhaus','2027-02-04')]});
  assert.deepEqual(r.rows.map(x=>[x.cents,x.cat,x.out]),[[-8000,'g',false]]);assert.deepEqual([r.known.map(k=>k.as),r.count.back],[['a'],0]);
  // Under another name: the purchase is asked about, and the refund goes where it came from
  r=sort(ls,{buys:[buy('a',8000,'Stiefel','2027-02-04')]});
  assert.deepEqual(r.rows.map(x=>[x.cents,x.cat,x.out]),[[8000,'',true],[-8000,'g',false]]);
  // Paid by phone and still without an envelope: both are listed
  r=sort(ls,{taps:[{id:'pay-1',paid:'80,00 €',what:'Schuhhaus Muster',at:Date.parse('2027-02-04T12:00')}]});
  assert.deepEqual(r.rows.map(x=>[x.cents,x.cat,!!x.tap]),[[8000,'',true],[-8000,'',false]])});
