import test from 'node:test';
import assert from 'node:assert/strict';
import {termIn,change,stop,closeFor,withoutEnvelope,pace,part,spread} from '../plan.js';

const rent={what:'Rent',at:1,terms:{'2027-01':{cat:'home',cents:90000}}};

test('a recurring cost counts once in every month from its first',()=>{
  assert.equal(termIn(rent,'2026-12'),null);
  for(const m of['2027-01','2027-02','2028-07'])assert.deepEqual(termIn(rent,m),{cat:'home',cents:90000});
});
test('a new amount or envelope leaves earlier months alone',()=>{
  const r=change(rent,'2027-03',{cat:'flat',cents:95000});
  assert.deepEqual(termIn(r,'2027-02'),{cat:'home',cents:90000});assert.deepEqual(termIn(r,'2027-03'),{cat:'flat',cents:95000});
});
test('saving without a change adds no new term',()=>{
  assert.deepEqual(change(rent,'2027-03',{cat:'home',cents:90000}).terms,rent.terms);
});
test('stopping keeps earlier months and cancels planned changes',()=>{
  const r=stop(change(rent,'2027-06',{cat:'home',cents:95000}),'2027-03');
  assert.equal(termIn(r,'2027-02').cents,90000);assert.equal(termIn(r,'2027-03'),null);assert.equal(termIn(r,'2027-07'),null);
});
test('stopping in the first month leaves nothing to keep',()=>assert.equal(stop(rent,'2027-01'),null));
test('deleting an envelope removes only what came out of it',()=>{
  assert.equal(withoutEnvelope(rent,'home'),null);assert.equal(withoutEnvelope(rent,'food'),rent);
  const r=withoutEnvelope(change(rent,'2027-03',{cat:'flat',cents:95000}),'flat');
  assert.equal(termIn(r,'2027-02').cents,90000);assert.equal(termIn(r,'2027-03'),null);
});

const at=(date,spent,o={})=>pace({budget:31000,fixed:0,spent,...o},date);
test('the pace spreads what is left over the remaining days, today included',()=>{
  assert.deepEqual(at('2027-01-01',0),{perDay:1000,last:31,fast:false});
  assert.deepEqual(at('2027-01-31',30000),{perDay:1000,last:31,fast:false});
  assert.equal(pace({budget:28000,fixed:0,spent:0},'2027-02-28').last,28);
});
test('recurring costs are set aside first',()=>{
  assert.equal(at('2027-01-01',0,{budget:121000,fixed:90000}).perDay,1000);
  assert.equal(at('2027-01-16',15000,{budget:121000,fixed:90000}).fast,false);
});
test('spending evenly never warns, on any day',()=>{
  for(let d=1;d<=31;d++)assert.equal(at('2027-01-'+String(d).padStart(2,'0'),d*1000).fast,false,'day '+d);
});
test('one weekly shop on the first day does not warn, half the budget does',()=>{
  assert.equal(at('2027-01-01',7700).fast,false);assert.equal(at('2027-01-01',15500).fast,true);
});
test('spending well ahead of the month warns, with the smaller amount per day',()=>{
  assert.deepEqual(at('2027-01-12',25000),{perDay:300,last:31,fast:true});
  assert.deepEqual(at('2027-01-12',31000),{perDay:0,last:31,fast:true});
});
test('no pace when over budget or when only recurring costs come out',()=>{
  assert.equal(at('2027-01-12',31001),null);assert.equal(at('2027-01-12',0,{fixed:31000}),null);
});

test('a yearly cost is set aside in twelve parts that add up exactly, round after round',()=>{
  const cost={what:'Insurance',terms:{'2027-03':spread('home',25000,12)}};
  assert.equal(termIn(cost,'2027-02'),null);
  const months=['2027-03','2027-04','2027-05','2027-06','2027-07','2027-08','2027-09','2027-10','2027-11','2027-12','2028-01','2028-02'];
  const parts=months.map(m=>termIn(cost,m).cents);
  assert.equal(parts.reduce((a,b)=>a+b),25000);
  assert.ok(parts.every(p=>p===2083||p===2084));
  assert.equal(termIn(cost,'2028-03').cents,parts[0],'the next round starts the same way');
  assert.equal(cost.terms['2027-03'].cents,2083,'an older version takes the rounded-down part');
});
test('a quarterly cost comes in three parts, and a monthly one stays as it was',()=>{
  assert.deepEqual([0,1,2].map(i=>part(1000,3,i)),[333,333,334]);
  assert.deepEqual(spread('home',8500,1),{cat:'home',cents:8500});
});
test('changing only how often a cost comes starts a new term, and saving it unchanged does not',()=>{
  const cost={what:'Fee',terms:{'2027-01':{cat:'home',cents:1200}}};
  assert.equal(change(cost,'2027-02',{cat:'home',cents:1200}),cost);
  const yearly=change(cost,'2027-02',spread('home',1200,12));
  assert.equal(termIn(yearly,'2027-01').cents,1200);assert.equal(termIn(yearly,'2027-02').cents,100);
  assert.equal(change(yearly,'2027-05',spread('home',1200,12)),yearly);
  assert.equal(termIn(stop(yearly,'2027-06'),'2027-06'),null);
});

test('closing an envelope ends its costs now and later, and leaves other envelopes alone',()=>{
  const later={id:'x',what:'Gym',terms:{'2027-03':{cat:'fun',cents:2500}}};
  assert.equal(closeFor(later,'fun','2027-02'),null);
  assert.equal(closeFor(later,'home','2027-02'),later);
  const moved=closeFor({id:'y',what:'Net',terms:{'2027-01':{cat:'home',cents:3000},'2027-04':{cat:'fun',cents:3000}}},'home','2027-02');
  assert.equal(termIn(moved,'2027-01').cents,3000);
  assert.equal(termIn(moved,'2027-02'),null);
  assert.equal(termIn(moved,'2027-04').cat,'fun')});
