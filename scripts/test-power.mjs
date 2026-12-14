import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import c from '../web/calc.js';
const p={currency:'CHF',amount_original:'2245',delivery_allocation:'90',residual_value:'0',useful_life_h:'5000',average_print_kw:'.3',annual_maintenance_chf:'120',expected_annual_h:'1000'};
const cfg={electricity_chf_kwh:'.30',overhead_chf_machine_h:'1.20'};
const rates=c.machineRates(p,cfg);
assert.equal(rates.powerKw,.30);
assert.equal(rates.tariff,.30);
assert.ok(Math.abs(rates.base-1.787)<1e-9);
const m={filament:1.52},args={qty:20,hours:4,labourRate:30,design:5,prep:5,pack:5,finish:.5,supplies:.2,loss:5};
const full=c.cost(m,{...args,machineRate:c.machineRate(p,cfg)});
const split=c.cost(m,{...args,machineRate:rates.base,powerKw:rates.powerKw,electricityRate:rates.tariff});
assert.equal(split.electricity,.36);
assert.ok(Math.abs(split.total-full.total)<1e-9);
assert.ok(Math.abs(split.reprints-full.reprints)<1e-9);
assert.throws(()=>c.cost(m,{...args,machineRate:rates.base,powerKw:NaN,electricityRate:.30}),/tariff/);
class E {
  constructor(){this.children=[];this.handlers={};this.value='';this.textContent='';this.checked=false;}
  append(...x){this.children.push(...x);}replaceChildren(...x){this.children=[...x];}
  addEventListener(k,f){this.handlers[k]=f;}
  setAttribute(){}
}
const tags={};
for(const match of fs.readFileSync('web/index.html','utf8').matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){
  const n=new E();n.value=match[0].match(/\bvalue="([^"]*)"/)?.[1]??'';tags[match[1]]=n;
}
const demo=fs.readFileSync('web/demo-materials.csv','utf8');
const ctx={PrintIQ:c,PrintIQFolder:{restore:async()=>null},PrintIQTables:{read:()=>({})},addEventListener(){},document:{getElementById:id=>tags[id],createElement:()=>new E()},fetch:async()=>({ok:true,text:async()=>demo})};ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('web/app.js','utf8'),ctx);
await new Promise(r=>setImmediate(r));
tags.example.handlers.click();
const content=t=>t.textContent+' '+t.children.map(content).join(' ');
assert.match(content(tags.cost),/Electricity\s+CHF 0\.36/);
tags.electricityRate.value='.50';tags.electricityRate.handlers.input();
assert.match(content(tags.cost),/Electricity\s+CHF 0\.60/);
console.log('PASS: electricity has its own rendered row, follows hours/power/tariff, updates live, and leaves same-rate totals/reprints unchanged.');
const labelOf=n=>n.children[0].textContent;
const amountOf=n=>n.children[1].textContent;
const moneyOf=n=>Number(amountOf(n).replace('CHF ',''));
assert.equal(tags.costSummary.children.length,1);
assert.equal(tags.quote.children.length,1);
assert.equal(labelOf(tags.costSummary.children[0]),'Without shipping');
tags.ship.checked=true;tags.ship.handlers.input();
assert.equal(amountOf(tags.costSummary.children[1]),'Enter postage');
assert.equal(amountOf(tags.quote.children[1]),'Enter postage');
assert.equal(tags.saveQuote.disabled,true);
tags.post.value='7.50';tags.post.handlers.input();
assert.equal(labelOf(tags.costSummary.children[1]),'With shipping');
assert.equal(labelOf(tags.quote.children[1]),'With shipping');
assert.ok(Math.abs(moneyOf(tags.costSummary.children[1])-moneyOf(tags.costSummary.children[0])-7.5)<.001);
assert.ok(moneyOf(tags.quote.children[1])>moneyOf(tags.quote.children[0]));
const oldCost=moneyOf(tags.costSummary.children[0]);
tags.offerFor.value='pickup';tags.offerUnit.value='3.00';tags.offerUnit.handlers.input();
assert.equal(moneyOf(tags.quote.children[0]),60);
assert.equal(moneyOf(tags.costSummary.children[0]),oldCost);
assert.equal(tags.quoteKindLabel.textContent,'Demo estimate');
tags.quoteKind.value='actual';tags.quoteKind.handlers.input();
assert.equal(tags.quoteKindLabel.textContent,'Business estimate');
console.log('PASS prominent cost and selling cards, pending postage, shipping arithmetic, quote type label, and price override independent of cost.');
