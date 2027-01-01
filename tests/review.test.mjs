import test from 'node:test';
import assert from 'node:assert/strict';
import {review,statement,monthBefore} from '../review.js';
import {quiet} from '../review.js';

const cats=[{id:'food',name:'Food',budgets:{'2027-01':40000}},{id:'home',name:'Home',budgets:{'2027-01':90000}}];
const rent={id:'r',what:'Rent',at:1,terms:{'2027-01':{cat:'home',cents:80000}}};
const buy=(cat,cents,date)=>({cat,cents,date,month:date.slice(0,7)});
const of=o=>review({cats,costs:[],buys:[],before:[],month:'2027-02',today:'2027-03-10',...o});

test('the month before, also across a year',()=>{
  assert.equal(monthBefore('2027-01'),'2026-12');assert.equal(monthBefore('2027-11'),'2027-10');
});
test('the first month has nothing to compare with',()=>{
  const r=of({month:'2027-01',today:'2027-01-01',buys:[buy('food',500,'2027-01-01')]});
  assert.equal(r.was,null);assert.deepEqual(r.rows,[{id:'food',name:'Food',cents:500,was:null}]);
});
test('an earlier month in which nothing was spent still counts as one',()=>assert.equal(of({}).was,0));
test('a finished month is compared with the whole month before, most expensive first',()=>{
  const r=of({costs:[rent],buys:[buy('food',500,'2027-02-03'),buy('food',700,'2027-02-20')],before:[buy('food',900,'2027-01-31')]});
  assert.deepEqual(r,{total:81200,was:80900,upto:null,rows:[{id:'home',name:'Home',cents:80000,was:80000},{id:'food',name:'Food',cents:1200,was:900}]});
});
test('a running month is compared up to the same day, with recurring costs in full',()=>{
  const r=of({today:'2027-02-10',costs:[rent],buys:[buy('food',500,'2027-02-03')],before:[buy('food',300,'2027-01-10'),buy('food',900,'2027-01-11')]});
  assert.equal(r.upto,10);assert.equal(r.was,80300);assert.equal(r.total,80500);
});
test('from the last day of a shorter month before, all of it counts',()=>{
  const r=of({month:'2027-03',today:'2027-03-28',before:[buy('food',300,'2027-02-28')]});
  assert.equal(r.upto,null);assert.equal(r.was,300);
});
test('an envelope used only in the month before stays in the list',()=>{
  assert.deepEqual(of({before:[buy('food',300,'2027-01-05')]}).rows,[{id:'food',name:'Food',cents:0,was:300}]);
});
test('a purchase from a savings goal is spending, a goal alone is not a month of its own',()=>{
  const trip={id:'trip',name:'Holiday',budgets:{},goal:{cents:100000,since:'2026-12'}};
  const r=of({cats:[...cats,trip],month:'2027-01',today:'2027-01-20',buys:[buy('trip',500,'2027-01-05')]});
  assert.equal(r.was,null);assert.deepEqual(r.rows.map(x=>[x.name,x.cents]),[['Holiday',500]]);
});
test('a purchase dated later in the running month is not spent yet',()=>{
  const r=of({today:'2027-02-10',buys:[buy('food',500,'2027-02-10'),buy('food',700,'2027-02-20')],before:[buy('food',700,'2027-01-20')]});
  assert.equal(r.total,500);assert.equal(r.was,0);
});

test('days without a purchase are counted up to today, and a refund is not a purchase',()=>{
  const buys=[{date:'2027-02-02',cents:500},{date:'2027-02-02',cents:700},{date:'2027-02-05',cents:-300},{date:'2027-02-09',cents:100},{date:'2027-02-20',cents:100}];
  assert.deepEqual(quiet(buys,'2027-02','2027-02-14'),{of:14,days:12});
  assert.deepEqual(quiet(buys,'2027-02','2027-03-03'),{of:28,days:25});
  assert.deepEqual(quiet([],'2027-03','2027-02-14'),{of:0,days:0});
});

const books=o=>statement({own:['food','home'],goals:['trip'],opening:0,budget:130000,due:[],flows:[],buys:[],month:'2027-02',today:'2027-03-10',...o});
test('the statement runs from the opening to the closing balance in the order of the days',()=>{
  const s=books({opening:2000,due:[{what:'Rent',cat:'home',cents:80000}],buys:[buy('food',700,'2027-02-20'),buy('food',500,'2027-02-03'),buy('food',-200,'2027-02-21')]});
  assert.deepEqual(s.entries.map(e=>[e.kind,e.date.slice(8),e.cents]),[['budget','01',130000],['cost','01',-80000],['buy','03',-500],['buy','20',-700],['buy','21',200]]);
  assert.equal(s.closing,2000+130000-80000-500-700+200);assert.equal(s.available,s.closing);
});
test('only moves that change the balance are on it, and money carried in is not counted again',()=>{
  const at=Date.parse('2027-02-09T12:00:00');
  const s=books({flows:[{from:'food',to:'home',cents:100,month:'2027-02',at},{from:'food',to:'trip',cents:300,month:'2027-02',at},{from:'trip',to:'food',cents:50,month:'2027-02',at:5},
    {from:'food',to:'trip',cents:999,month:'2027-01',at},{choice:{},from:'',to:'food',cents:700,month:'2027-02'}]});
  assert.deepEqual(s.entries.slice(1).map(e=>[e.kind,e.date,e.cents,e.other]),[['in','2027-02-01',50,'trip'],['out','2027-02-09',-300,'trip']]);
});
test('purchases dated ahead and those from savings stand apart',()=>{
  const s=books({today:'2027-02-10',buys:[buy('food',500,'2027-02-10'),buy('food',700,'2027-02-11'),buy('trip',900,'2027-02-02')]});
  assert.equal(s.closing,129500);assert.equal(s.available,128800);assert.equal(s.pending.length,1);assert.equal(s.savings[0].cents,-900);
});
