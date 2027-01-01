import test from 'node:test';
import assert from 'node:assert/strict';
import {movedIn,saved,spare,monthly} from '../moves.js';

const mv=(from,to,cents,month='2027-01')=>({from,to,cents,month,at:1});
const buy=(cat,cents,month)=>({cat,cents,month});

test('a move takes from one envelope exactly what it adds to the other',()=>{
  const m=[mv('fun','food',2000),mv('food','fun',500)];
  assert.equal(movedIn(m,'food','2027-01'),1500);assert.equal(movedIn(m,'fun','2027-01'),-1500);
  assert.equal(movedIn(m,'home','2027-01'),0);
});
test('a move counts only in its own month',()=>assert.equal(movedIn([mv('fun','food',2000)],'food','2027-02'),0));
test('a goal keeps its money from month to month',()=>{
  const m=[mv('fun','trip',2000),mv('food','trip',3000,'2027-02'),mv('trip','food',1000,'2027-03')],b=[buy('trip',1500,'2027-03'),buy('food',900,'2027-01')];
  assert.deepEqual(['2026-12','2027-01','2027-02','2027-03','2028-01'].map(x=>saved(m,b,'trip',x)),[0,2000,5000,2500,2500]);
  assert.equal(saved(m,b,'trip'),2500);
});
test('money a goal spent later cannot be taken out of an earlier month',()=>{
  const m=[mv('fun','trip',5000)],b=[buy('trip',4000,'2027-03')];
  assert.equal(spare(m,b,'trip','2027-01'),1000);assert.equal(spare(m,[],'trip','2027-01'),5000);
  assert.equal(spare([mv('fun','trip',5000,'2027-02')],[],'trip','2027-01'),0);
});

test('a goal with a date says what to put in each month, and when the date has passed',()=>{
  const goal={cents:150000,since:'2027-01',by:'2027-08'};
  assert.deepEqual(monthly(goal,9600,'2027-02'),{late:false,cents:23400,months:6});
  assert.deepEqual(monthly(goal,149999,'2027-07'),{late:false,cents:1,months:1});
  assert.deepEqual(monthly(goal,100000,'2027-08'),{late:true,cents:50000});
  assert.equal(monthly(goal,150000,'2027-02'),null);
  assert.equal(monthly({cents:150000,since:'2027-01'},0,'2027-02'),null);
});
