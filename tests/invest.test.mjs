import test from 'node:test';
import assert from 'node:assert/strict';
import {STOCK,stocks,waitingIn,extraAvg,project,futureEach,waitFrom,ready,step,share,DAY,INVEST,future,rough,rateOf,yearsOf,baseIn,extraIn,monthOf,total,streak,setBase,mark} from '../invest.js';

test('an amount grows by the rate every year',()=>{
  assert.equal(future(6000,5,20),15920);
  assert.equal(future(6000,0.0001,1),6000);
  assert.equal(future(10000),26533);
  assert.equal(rough(15920),15900);assert.equal(rough(265330),265000);
});
test('a rate or a number of years that makes no sense falls back to the usual one',()=>{
  assert.equal(rateOf({rate:7}),7);assert.equal(rateOf({rate:-2}),5);assert.equal(rateOf({rate:'x'}),5);assert.equal(rateOf(null),5);
  assert.equal(yearsOf({years:10}),10);assert.equal(yearsOf({years:0}),20);assert.equal(yearsOf({}),20);
});
test('the monthly amount holds until a later month changes it',()=>{
  const plan={months:{'2027-01':40000,'2027-03':50000,'2027-06':0}};
  assert.equal(baseIn(plan,'2026-12'),0);assert.equal(baseIn(plan,'2027-02'),40000);
  assert.equal(baseIn(plan,'2027-04'),50000);assert.equal(baseIn(plan,'2027-07'),0);assert.equal(baseIn(null,'2027-01'),0);
});
test('what is invested on top is what was moved there in that month',()=>{
  const flows=[{from:'fun',to:INVEST,cents:3000,month:'2027-02'},{from:'',to:INVEST,cents:1500,month:'2027-02'},{from:'fun',to:'holiday',cents:900,month:'2027-02'},{from:'fun',to:INVEST,cents:700,month:'2027-03'}];
  assert.equal(extraIn(flows,'2027-02'),4500);assert.equal(extraIn(flows,'2027-03'),700);assert.equal(extraIn(flows,'2027-04'),0);
  const m=monthOf({months:{'2027-01':40000},sent:{'2027-02':40000}},flows,'2027-02');
  assert.deepEqual(m,{base:40000,extra:4500,due:44500,sent:40000,open:4500});
});
test('sent months add up, and count in a row',()=>{
  const plan={sent:{'2026-11':100,'2026-12':200,'2027-01':300}};
  assert.equal(total(plan),600);assert.equal(total(plan,'2026-12'),300);
  assert.equal(streak(plan,'2027-01'),3);
  assert.equal(streak(plan,'2027-02'),3,'the running month does not break the row');
  assert.equal(streak(plan,'2027-03'),0);
  assert.equal(streak({sent:{'2026-10':5,'2026-12':5}},'2026-12'),1);
  assert.equal(streak(null,'2027-01'),0);
});
test('changing the plan keeps the rest of it',()=>{
  const plan={months:{'2027-01':40000},sent:{'2027-01':40000},rate:6};
  assert.deepEqual(setBase(plan,'2027-03',50000),{months:{'2027-01':40000,'2027-03':50000},sent:{'2027-01':40000},rate:6});
  assert.deepEqual(setBase(plan,'2027-02',40000).months,{'2027-01':40000},'the same amount writes no new month');
  assert.deepEqual(mark(plan,'2027-02',41000).sent,{'2027-01':40000,'2027-02':41000});
  assert.deepEqual(mark(plan,'2027-01',0).sent,{});
});

test('a yearly cost invested every year instead adds up with its growth',()=>{
  assert.equal(futureEach(30000,5,1),30000);assert.equal(futureEach(30000,5,2),61500);
  assert.equal(futureEach(30000,5,20),991979);
});
test('a purchase offers to wait from the chosen amount, and is ready after a day',()=>{
  assert.equal(waitFrom({}),10000);assert.equal(waitFrom({waitFrom:25000}),25000);assert.equal(waitFrom({waitFrom:-1}),10000);
  assert.equal(ready({at:1000},1000+DAY-1),false);assert.equal(ready({at:1000},1000+DAY),true);
});
test('a budget is lowered by half of what was left, in whole fives',()=>{
  assert.equal(step(8117,45000),4000);assert.equal(step(1000,45000),500);assert.equal(step(999,45000),0);
  assert.equal(step(8000,4000),0,'never the whole budget');
});
test('half of a rise goes to investing, in whole units',()=>{
  assert.equal(share(20000),10000);assert.equal(share(15050),7500);assert.equal(share(-500)<=0,true);assert.equal(share(150),0);
});

test('the years ahead add the monthly amount and let it grow',()=>{
  assert.deepEqual(project(10000,0,5,2),[{paid:10000,worth:10000},{paid:10000,worth:10500},{paid:10000,worth:11025}]);
  assert.equal(project(6000,0,5,20)[20].worth,future(6000,5,20),'a single amount agrees with the purchase window');
  const p=project(0,10000,5,1);assert.equal(p[1].paid,120000);assert.ok(p[1].worth>120000&&p[1].worth<126000);
  const long=project(40000,40000,5,20)[20];assert.equal(long.paid,9640000);assert.ok(long.worth>long.paid*1.5);
  assert.equal(project(0,0).length,21);
});
test('what goes in on top is averaged over the months that were sent',()=>{
  assert.equal(extraAvg({months:{'2027-01':40000},sent:{'2027-01':40000,'2027-02':46000}}),3000);
  assert.equal(extraAvg({months:{'2027-01':40000},sent:{'2027-01':30000}}),0);assert.equal(extraAvg({}),0);
});
test('a stock bought now and then counts at once and leaves the plan as it is',()=>{
  const plan={months:{'2027-01':40000},sent:{'2027-01':40000}},top={from:'fun',to:INVEST,cents:6000,month:'2027-02'};
  const extra={from:'',to:STOCK,cents:32550,month:'2027-02',date:'2027-02-14'},early={from:'fun',to:STOCK,cents:5000,month:'2027-01',date:'2027-01-03'};
  const flows=[top,extra,early];
  assert.equal(stocks(flows),37550);assert.equal(stocks(flows,'2027-02'),32550);
  assert.deepEqual(monthOf(plan,flows,'2027-02'),monthOf(plan,[top],'2027-02'));
  assert.equal(total(plan),40000);assert.equal(extraAvg(plan),0);
  // Paid with what was waiting: that money is not asked for again
  assert.equal(waitingIn(plan,flows,'2027-02'),6000);
  const used=[...flows,{from:INVEST,to:STOCK,cents:6000,month:'2027-02',date:'2027-02-14'}];
  assert.equal(monthOf(plan,used,'2027-02').due,40000);assert.equal(waitingIn(plan,used,'2027-02'),0);
  assert.equal(waitingIn(mark(plan,'2027-02',46000),flows,'2027-02'),0,'what was sent no longer waits');
});
