import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import T from '../web/table-data.js';
const samples=JSON.parse(fs.readFileSync('web/table-samples.json','utf8'));
const folder=process.argv[2];
const data=Object.fromEntries(Object.entries(samples).map(([kind,s])=>{
  const path=kind==='materials'&&process.argv[3]?process.argv[3]:folder?folder+'/'+s.name:null;
  return [kind,path?{...s,...T.fromCSV(fs.readFileSync(path,'utf8'))}:s];
}));
class Element {
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.events={};this.attrs={};this.classList={add(){},toggle(){}};this.value='';}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=[...x];}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,f){this.events[k]=f;}
  focus(){}
}
const elements={};
for(const match of fs.readFileSync('web/tables.html','utf8').matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g))elements[match[2]]=new Element(match[1]);
const ctx={document:{getElementById:id=>elements[id],createElement:t=>new Element(t)},fetch:async()=>({ok:true,json:async()=>samples}),
 PrintIQTables:T,PrintIQFolder:{load:async()=>data,restore:async()=>({name:'PrintIQ'}),permission:async()=> 'granted',role:()=> 'owner',supported:()=>true},
 confirm:()=>true,structuredClone};ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('web/tables.js','utf8'),ctx);
await new Promise(r=>setImmediate(r));
for(const [index,[kind,d]] of Object.entries(data).entries()){
  elements.datasets.children[index].events.click();
  assert.deepEqual(elements.tableHead.children[0].children.map(x=>x.textContent),d.headers||d.fields);
  assert.equal(elements.tableBody.children[0].children.length,d.fields.length);
  assert.equal(elements.editSelected.disabled,true);
  elements.tableBody.children[0].events.click();
  assert.equal(elements.editSelected.disabled,kind==='jobs'&&T.frozen(d.rows[0]));
  console.log('PASS rendered exact grid:',d.name,d.fields.length,'columns');
}

const job=samples.jobs.rows[0];
job.snapshot_json=JSON.stringify({printiqWeb:1,quote:{id:job.job_id,inputs:{product:job.product},results:{cost:{total:5},pickup:{total:8}}}});
elements.datasets.children[2].events.click();
if(!folder){
  const row=elements.tableBody.children[0];
  const controls=row.children.flatMap(td=>td.children).filter(x=>x.tagName==='DETAILS');
  assert.deepEqual(controls.map(d=>d.children[0].textContent),['Filament details','Quote snapshot']);
  for(const control of controls){
    for(const [type,key] of [['click',undefined],['keydown','Enter'],['keydown',' ']]){
      let bubbles=true, prevented=false;
      const event={key,stopPropagation(){bubbles=false;},preventDefault(){prevented=true;}};
      const old=elements.tableBody.children[0];
      control.events[type](event);
      if(bubbles)row.events[type](event);
      assert.equal(bubbles,false);
      assert.equal(prevented,false,'Native details default action must not be cancelled');
      assert.equal(elements.tableBody.children[0],old,'Summary must not trigger a row rebuild');
    }
    assert.equal(control.children[1].tagName,'PRE');
    assert.ok(control.children[1].textContent.includes('\n'));
  }
  assert.ok(!elements.tableHead.children[0].children.some(x=>x.textContent==='legacy_json'));
  console.log('PASS detail controls keep native click and keyboard expansion without rebuilding the row.');
}
