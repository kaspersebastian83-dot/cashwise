import test from 'node:test';
import assert from 'node:assert/strict';
import {ASK,book,choiceId,monthAfter,ruleIn,setRule} from '../carry.js';
import {movedIn,saved} from '../moves.js';
import {createStore,merge,parseFile,serialize} from '../sync.js';

const food={id:'food',name:'Food',budgets:{'2027-01':40000}},fun={id:'fun',name:'Fun',budgets:{'2027-01':10000}},trip={id:'trip',name:'Holiday',budgets:{},goal:{cents:80000,since:'2027-01'}};
const buy=(cat,cents,month)=>({cat,cents,month});
const choose=(cat,month,to=cat,more)=>({id:choiceId(cat,month),cat,month,to,at:1,...more});
const of=o=>book({cats:[food,fun,trip],costs:[],moves:[],buys:[],choices:[],...o});

test('the month after, also across a year',()=>assert.deepEqual(['2027-01','2027-12'].map(monthAfter),['2027-02','2028-01']));
test('without a choice nothing is carried, and the rest waits',()=>{
  const b=of({buys:[buy('food',36200,'2027-01')]});
  assert.deepEqual(b.carried,[]);assert.equal(b.left(food,'2027-02'),40000);
  assert.deepEqual(b.waiting('2027-02'),[{cat:'food',month:'2027-01',cents:3800},{cat:'fun',month:'2027-01',cents:10000}]);
  assert.deepEqual(b.waiting('2027-01'),[],'not before the month has ended');
});
test('money that stays adds to the next month and is part of its rest',()=>{
  const b=of({buys:[buy('food',36200,'2027-01')],choices:[choose('food','2027-02'),choose('food','2027-01')]});
  assert.equal(b.left(food,'2027-01'),3800);assert.equal(b.left(food,'2027-02'),43800);assert.equal(b.left(food,'2027-03'),83800);
});
test('money that is saved goes to the goal and not into the next month',()=>{
  const b=of({choices:[choose('fun','2027-01','trip')]});
  assert.equal(b.left(fun,'2027-02'),10000);
  assert.equal(saved(b.carried,[],'trip','2027-01'),0);assert.equal(saved(b.carried,[],'trip'),10000);
});
test('recurring costs and moves of the month count',()=>{
  const costs=[{id:'r',what:'Box',terms:{'2027-01':{cat:'food',cents:5000}}}],moves=[{from:'food',to:'fun',cents:1000,month:'2027-01'}];
  assert.deepEqual(of({costs,moves}).waiting('2027-02').map(w=>w.cents),[34000,11000]);
});
test('a purchase added to the old month later changes what was carried',()=>{
  const choices=[choose('food','2027-01')],carried=buys=>movedIn(of({choices,buys}).carried,'food','2027-02');
  assert.equal(carried([buy('food',30000,'2027-01')]),10000);
  assert.equal(carried([buy('food',30000,'2027-01'),buy('food',4000,'2027-01')]),6000);
  assert.equal(carried([buy('food',45000,'2027-01')]),0,'an overspent envelope carries nothing');
});
test('the amount of a deleted envelope stays in the goal',()=>{
  const b=book({cats:[trip],costs:[],moves:[],buys:[],choices:[choose('fun','2027-01','trip',{cents:10000})]});
  assert.equal(saved(b.carried,[],'trip'),10000);assert.deepEqual(b.waiting('2027-03'),[]);
});
test('a month nobody opened the app in still waits, months before Cashwise do not',()=>{
  assert.deepEqual(of({cats:[{...food,budgets:{'2026-11':40000}}]}).waiting('2027-03').map(w=>w.month),['2027-01','2027-02']);
});
test('two devices that choose for the same envelope carry it once',async()=>{
  const dev=t=>createStore({storage:(m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}))(new Map),now:()=>t}),a=dev(1),b=dev(2);
  for(const[d,to]of[[a,'food'],[b,'trip']])await d.collection('carry').doc(choiceId('food','2027-01')).set({cat:'food',month:'2027-01',to,at:1});
  const both=parseFile(serialize(merge(a.read(),b.read())));assert.equal(Object.keys(both.settings).length,1);
  a.adopt(both);const choices=(await a.collection('carry').get()).docs.map(d=>({...d.data(),id:d.id}));
  const c=of({choices}).carried;assert.equal(c.length,1);assert.equal(c[0].to,'trip');assert.equal(c[0].cents,40000);
});

test('a closed envelope gets no budget from the month it was closed in, and keeps what it had before',()=>{
  const cats=[{id:'fun',name:'Fun',budgets:{'2027-01':10000},closed:'2027-03'}];
  const b=book({cats,costs:[],moves:[],buys:[{cat:'fun',cents:4000,month:'2027-02'}],choices:[]});
  assert.equal(b.left(cats[0],'2027-02'),6000);
  assert.equal(b.left(cats[0],'2027-03'),0);
  assert.deepEqual(b.waiting('2027-05'),[{cat:'fun',month:'2027-01',cents:10000},{cat:'fun',month:'2027-02',cents:6000}]);
});

const ruled=(c,rest)=>({...c,rest}),carriedTo=b=>b.carried.map(v=>[v.choice.cat,v.choice.month,v.to,v.cents]);
test('a rule carries the leftover of every month that has ended, without asking',()=>{
  const cats=[ruled(food,{'2027-01':'food'}),ruled(fun,{'2027-01':'trip','2027-02':'invest'}),trip],b=of({cats,now:'2027-03',buys:[buy('food',36200,'2027-01')]});
  assert.deepEqual(carriedTo(b),[['food','2027-01','food',3800],['fun','2027-01','trip',10000],['food','2027-02','food',43800],['fun','2027-02','invest',10000]]);
  assert.deepEqual(b.waiting('2027-03'),[]);assert.deepEqual(of({cats,now:'2027-01'}).carried,[],'not before the month has ended');
});
test('a choice for one month comes before the rule, and ASK or a deleted goal asks',()=>{
  const one=of({cats:[ruled(fun,{'2027-01':'fun'}),trip],now:'2027-03',choices:[choose('fun','2027-01','trip')]});
  assert.deepEqual(carriedTo(one),[['fun','2027-01','trip',10000],['fun','2027-02','fun',10000]]);
  for(const to of[ASK,'gone'])assert.deepEqual(of({cats:[ruled(fun,{'2027-01':to}),trip],now:'2027-02'}).waiting('2027-02').map(w=>w.cents),[10000]);
  assert.equal(of({cats:[ruled(fun,{'2027-01':'trip'}),{...trip,closed:'2027-02'}],now:'2027-02'}).carried.length,0,'nothing goes into a closed goal');
});
test('a closed envelope does not keep its leftover month after month',()=>{
  const b=of({cats:[{...ruled(fun,{'2027-01':'fun'}),closed:'2027-02'}],now:'2027-04'});
  assert.deepEqual(carriedTo(b),[['fun','2027-01','fun',10000]]);assert.deepEqual(b.waiting('2027-04').map(w=>w.month),['2027-02']);
});
test('a new rule settles what waits and leaves what an earlier rule did',()=>{
  assert.deepEqual(setRule({},'invest','2027-03',['2027-01']),{'2027-01':'invest'});
  assert.deepEqual(setRule({rest:{'2027-01':'food'}},'invest','2027-03'),{'2027-01':'food','2027-03':'invest'});
  const rest=setRule({rest:{'2027-01':'gone','2027-02':'food'}},'invest','2027-04',['2027-01']);
  assert.deepEqual(['2027-01','2027-02','2027-03','2027-04','2027-09'].map(m=>ruleIn({rest},m)),['invest','food','food','invest','invest']);
});
test('what is missing waits for an answer and then comes out of the next month',()=>{
  const buys=[buy('fun',15900,'2027-01')],cats=[ruled(fun,{'2027-01':'fun'})],now='2027-02';
  assert.deepEqual(of({cats,buys,now}).waiting(now),[{cat:'fun',month:'2027-01',cents:-5900}],'a rule never takes it by itself');
  const debt=of({cats,buys,now,choices:[choose('fun','2027-01','fun',{over:true})]});
  assert.equal(debt.left(fun,now),4100);assert.equal(movedIn(debt.carried,'fun',now),-5900);assert.deepEqual(debt.waiting(now),[]);
  const fresh=of({cats,buys,now,choices:[choose('fun','2027-01','',{over:true})]});
  assert.equal(fresh.left(fun,now),10000);assert.deepEqual(fresh.waiting(now),[]);
});
test('a late purchase or refund that turns the month around brings up the other question',()=>{
  const now='2027-02',cats=[fun];
  assert.deepEqual(of({cats,now,buys:[buy('fun',12000,'2027-01')],choices:[choose('fun','2027-01')]}).waiting(now).map(w=>w.cents),[-2000]);
  assert.deepEqual(of({cats,now,buys:[buy('fun',7000,'2027-01')],choices:[choose('fun','2027-01','fun',{over:true})]}).waiting(now).map(w=>w.cents),[3000]);
});
test('an envelope closed by the next month has nothing to take it from',()=>
  assert.deepEqual(of({cats:[{...fun,closed:'2027-02'}],now:'2027-02',buys:[buy('fun',12000,'2027-01')]}).waiting('2027-02'),[]));
test('a file with rules is read, and a broken rule is refused',()=>{
  const file=rest=>JSON.stringify({v:1,envelopes:{fun:{...fun,rest,t:1}},purchases:{},settings:{}});
  assert.ok(parseFile(file({'2027-01':'invest'})));assert.throws(()=>parseFile(file({'2027-01':5})));
});
