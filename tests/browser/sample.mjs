// A made-up budget for the browser test and for previews: January and half of February 2027.
export const NOW='2027-02-14T10:00:00+01:00';
export function sample(){
  const t=1,envelopes={},purchases={},settings={};let n=0;
  const env=(id,name,cents)=>{envelopes[id]={name,budgets:{'2027-01':cents},order:++n,tint:n,t};return id};
  const buy=(cat,cents,what,date)=>{purchases['p'+(++n)]={cat,cents,what,date,month:date.slice(0,7),at:Date.parse(date)+n,t}};
  const g=env('groceries','Groceries',45000),eo=env('eating','Eating out',18000),tr=env('transport','Transport',9000),ho=env('home','Home',120000),cl=env('clothes','Clothes',10000),fu=env('fun','Fun',12000);
  envelopes.holiday={name:'Holiday in Portugal',budgets:{},goal:{cents:150000,since:'2027-01'},order:99,tint:9,t};
  buy(g,6423,'Rewe','2027-01-04');buy(g,8210,'Edeka','2027-01-11');buy(g,12350,'Wochenmarkt','2027-01-20');buy(g,9900,'','2027-01-27');
  buy(eo,4250,'Pizza','2027-01-09');buy(eo,9900,'Birthday dinner','2027-01-22');buy(tr,4900,'Deutschlandticket','2027-01-02');
  buy(cl,15900,'Winter jacket','2027-01-15');buy(fu,2400,'Cinema','2027-01-17');
  buy(g,7312,'Rewe','2027-02-02');buy(g,5640,'Edeka','2027-02-06');buy(g,11890,'Großeinkauf','2027-02-12');buy(g,2315,'Bäcker','2027-02-14');
  buy(eo,16500,'Dinner with friends','2027-02-05');buy(eo,3200,'Lunch','2027-02-10');buy(tr,4900,'Deutschlandticket','2027-02-01');buy(fu,3900,'Concert','2027-02-08');buy(cl,4999,'Shoes','2027-02-13');
  settings['recurring:rent']={what:'Rent',at:1,terms:{'2027-01':{cat:ho,cents:95000}},t};
  settings['recurring:power']={what:'Electricity',at:2,terms:{'2027-01':{cat:ho,cents:8500}},t};
  settings['recurring:gym']={what:'Gym',at:3,terms:{'2027-01':{cat:fu,cents:2500}},t};
  settings['move:m1']={from:fu,to:'holiday',cents:5000,month:'2027-01',at:5,t};
  settings['carry:2027-01_fun']={cat:fu,month:'2027-01',to:'holiday',at:6,t};
  settings.invest={months:{'2027-01':40000},sent:{'2027-01':40000},rate:5,years:20,t};
  settings.main={currency:'EUR',t};
  return{v:1,envelopes,purchases,settings}}
