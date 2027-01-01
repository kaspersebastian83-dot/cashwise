import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Every text the page can show has to be in the German list, with the same number of values.
globalThis.window={};
await import('../lang.js');
const DE=window.CASHWISE_DE;
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const page=read('index.html'),script=page.slice(page.indexOf('const $=id=>'));
const VALUE=/\$\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g;
const keys=new Set;
for(const m of script.matchAll(/T\('((?:[^'\\]|\\.)*)'\)/g))keys.add(m[1].replace(/\\'/g,"'"));
for(const m of script.matchAll(/T`((?:[^`\\]|\\.)*)`/g))keys.add(m[1].replace(VALUE,'{}'));
const html=page.slice(page.indexOf('<body>'),page.indexOf('<script>'));
const fixed=new Set([...html.matchAll(/>([^<>]*[A-Za-z]{2}[^<>]*)</g)].map(m=>m[1].trim()).concat([...html.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)].map(m=>m[1])));
for(const own of['','Cashwise','Dropbox','0.00'])fixed.delete(own);
// What sync.js says about itself reaches the page as finished sentences
for(const m of read('sync.js').matchAll(/(?:onNotice\(|:)'([A-Z][^']{12,})'/g))keys.add(m[1]);

test('every text of the page is in the German list',()=>{
  assert.ok(keys.size>200&&fixed.size>60,'the texts were found');
  assert.deepEqual([...keys,...fixed].filter(k=>!(k in DE)),[]);
});
test('a German sentence uses exactly the values its English one has',()=>{
  const wrong=[];
  for(const[en,de]of Object.entries(DE)){
    const n=en.split('{}').length-1,named=[...de.matchAll(/\{(\d+)\}/g)].map(m=>+m[1]),plain=de.split('{}').length-1;
    const ok=named.length?!plain&&named.length===n&&new Set(named).size===n&&Math.max(...named)===n-1:plain===n;
    if(!ok)wrong.push(en)}
  assert.deepEqual(wrong,[]);
});
