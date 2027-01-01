import test from 'node:test';
import assert from 'node:assert/strict';
import {book,choiceId,monthAfter} from '../carry.js';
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
