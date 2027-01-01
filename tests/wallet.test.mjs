import test from 'node:test';
import assert from 'node:assert/strict';
import {amountOf,brought,favId,favourites,learned,readFile,shopKey,twin} from '../wallet.js';

const at=s=>new Date(s).getTime();
const buy=(id,cat,cents,what,date,more={})=>({id,cat,cents,what,date,month:date.slice(0,7),at:at(date+'T12:00'),...more});
const any=()=>true;

test('the file of the automation is read, also without an amount or a shop',()=>{
  assert.deepEqual(readFile('€12,50\nREWE Markt'),{paid:'€12,50',what:'REWE Markt'});
  assert.deepEqual(readFile('12.50 EUR\r\n\r\nAmazon 24/7\r\n'),{paid:'12.50 EUR',what:'Amazon 24/7'});
  assert.deepEqual(readFile('\nBäcker'),{paid:'',what:'Bäcker'});
  assert.deepEqual(readFile('3,50 €'),{paid:'3,50 €',what:''});
  assert.deepEqual(readFile('3,50 € Bäcker Kamps'),{paid:'3,50 €',what:'Bäcker Kamps'});
  assert.deepEqual(readFile('\n'),{paid:'',what:''});
  for(const other of['{"v":1}','Dear diary','x'.repeat(600),'1\n2\n3\n4'])assert.equal(readFile(other),null,other)});

test('amounts are read in both notations, and another currency is not taken for the own one',()=>{
  for(const[t,c]of[['€12,50',1250],['12.50 €',1250],['1.234,56 €',123456],['€1,234.56',123456],['12,50 EUR',1250],['3,5',350],['EUR 7',700]])assert.equal(amountOf(t,'EUR'),c,t);
  for(const t of['','0,00 €','$3.00','3.00 CHF'])assert.equal(amountOf(t,'EUR'),null,t);
  assert.equal(amountOf('CHF 3.00','CHF'),300);assert.equal(amountOf('$3.00','USD'),300)});

test('a shop goes where its last purchase went, under the name it was given',()=>{
  assert.equal(shopKey('REWE SAGT DANKE 44123'),shopKey('Rewe sagt Danke 871'));
  const buys=[buy('a','food',900,'Rewe','2027-01-02',{shop:'REWE SAGT DANKE 44123'}),buy('b','fun',500,'Rewe','2027-01-01')];
  assert.deepEqual(learned(buys,'REWE SAGT DANKE 9',any),{cat:'food',what:'Rewe'});
  assert.equal(learned(buys,'Rewe',any).cat,'food','the later one counts');
  assert.equal(learned(buys,'Edeka',any),null);assert.equal(learned(buys,'',any),null);
  assert.equal(learned(buys,'Rewe',id=>id!=='food'),null,'a closed envelope takes nothing')});

test('the same payment is recognised when the automation ran twice or it was typed by hand',()=>{
  const tap=(id,time,paid='€3,50',what='Bäcker')=>({id,paid,what,at:at('2027-01-05T'+time)}),p=tap('pay-2','08:02');
  assert.equal(twin([],[tap('pay-1','08:00'),p],p,350,'EUR').id,'pay-1');
  assert.equal(twin([],[tap('pay-3','08:03'),p],p,350,'EUR'),null,'the first of two is the real one');
  assert.equal(twin([],[tap('pay-1','07:30'),p],p,350,'EUR'),null,'another coffee later is another coffee');
  assert.equal(twin([],[tap('pay-1','08:00','€3,50','Kiosk'),p],p,350,'EUR'),null);
  assert.equal(twin([buy('x','eat',350,'Coffee','2027-01-05')],[p],p,350,'EUR').id,'x');
  assert.equal(twin([buy('x','eat',350,'Coffee','2027-01-04')],[p],p,350,'EUR'),null,'yesterday’s coffee');
  assert.equal(twin([buy('pay-1','eat',350,'Coffee','2027-01-05',{shop:'Bäcker',at:at('2027-01-05T08:00')})],[p],p,350,'EUR').id,'pay-1');
  assert.equal(brought([buy('pay-1','eat',350,'Coffee','2027-01-05')],[],'2027-01-05',350,'EUR').id,'pay-1');
  assert.equal(brought([],[p],'2027-01-05',350,'EUR').id,'pay-2');
  assert.equal(brought([buy('x','eat',350,'Coffee','2027-01-05')],[p],'2027-01-06',350,'EUR'),null)});

test('favourites are what was typed three times for one amount, and what was chosen',()=>{
  const day=n=>'2027-01-0'+n,c=(n,cents=350,what='Coffee',id='c'+n)=>buy(id,'eat',cents,what,day(n));
  const f=(buys,marks=[],usable=any)=>favourites(buys,marks,'2027-01-09',usable).map(x=>[x.what,x.cents]);
  assert.deepEqual(f([c(1),c(2)]),[]);
  assert.deepEqual(f([c(1),c(2),c(3,350,'coffee ')]),[['coffee',350]]);
  assert.deepEqual(f([c(1),c(2,400),c(3,500)]),[],'a weekly shop differs each time');
  assert.deepEqual(f([1,2,3].map(n=>c(n,350,'Coffee','pay-'+n))),[],'Apple Pay logs itself');
  const mark=(on,what='Coffee',cents=350)=>({cat:'eat',what,cents,on,at:1});
  assert.deepEqual(f([c(1),c(2),c(3)],[mark(false)]),[],'taken away for good');
  assert.deepEqual(f([c(1),c(5,380)],[mark(true)]),[['Coffee',380]],'the price follows the last purchase');
  assert.deepEqual(f([],[mark(true,'Tea',200)]),[['Tea',200]]);
  assert.deepEqual(f([c(1),c(2),c(3)],[mark(true)],()=>false),[]);
  assert.equal(favId('eat','Coffee '),favId('eat','coffee'))});
