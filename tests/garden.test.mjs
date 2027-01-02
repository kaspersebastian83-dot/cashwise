import test from 'node:test';
import assert from 'node:assert/strict';
import {woodOf,leavesOf,coinsOf} from '../garden.js';

test('the tree grows with every payment and never beyond its full size',()=>{
  const paid=[0,5000,40000,80000,960000,9640000,14440000,30000000],size=paid.map(woodOf);
  assert.ok(size[0]>0,'a plan alone already has a shoot');
  for(let i=1;i<size.length;i++)assert.ok(size[i]>size[i-1],paid[i]+'');
  assert.ok(size[3]-size[2]>.03,'the second payment shows');
  assert.equal(size.at(-1),1);assert.equal(woodOf(9e9),1);
});
test('leaves come from growth alone',()=>{
  assert.equal(leavesOf(40000,0),0);assert.equal(leavesOf(0,0),0);
  assert.ok(leavesOf(9640000,6698000)>leavesOf(2440000,324000));assert.equal(leavesOf(100,500),1);
});
test('a jar is empty only without money and full only at its goal',()=>{
  assert.equal(coinsOf(0,50),0);assert.equal(coinsOf(-.2,50),0);assert.equal(coinsOf(.001,50),1);assert.equal(coinsOf(.5,50),25);assert.equal(coinsOf(.999,50),49);assert.equal(coinsOf(1,50),50);
});
