'use strict';
const $=id=>document.getElementById(id), calc=window.PrintIQ;
const num=id=>$(id).value===''?NaN:Number($(id).value);
const chf=n=>'CHF '+n.toFixed(2), g=n=>n.toFixed(2)+' g';
let materials=[], entries=[];
let pendingDemo=true, connected=false, realSettings=null, printers=[], currentParent=null, candidate=null, inSave=false, workspaceReady=false;
const rateLabel=m=>m.currency==='EUR'&&!(num('fx')>0)?'Enter CHF/EUR':chf(m.price*(m.currency==='EUR'?num('fx'):1)*1000/m.grams)+'/kg';
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function label(text,input){let l=el('label',text);l.append(input);return l;}
function renderMix(){
  $('mix').replaceChildren();
  entries.forEach((entry,i)=>{
    const row=el('div',undefined,'row'), select=el('select'), share=el('input'), remove=el('button','×');
    const blank=el('option','Choose filament');blank.value='';select.append(blank);
    for(const m of materials){const opt=el('option',m.label+' · '+rateLabel(m)+' · '+m.status);opt.value=m.id;select.append(opt);}
    select.value=entry.id;select.addEventListener('change',()=>{entry.id=select.value;$('review').checked=false;update();});
    share.type='number';share.min=0;share.max=100;share.step='any';share.disabled=entries.length===1;share.value=entry.share;
    share.addEventListener('input',()=>{entry.share=share.value;$('review').checked=false;update();});
    remove.type='button';remove.disabled=entries.length===1;remove.setAttribute('aria-label','Remove filament '+(i+1));remove.addEventListener('click',()=>{entries.splice(i,1);if(entries.length===1)entries[0].share=100;$('review').checked=false;renderMix();update();});
    row.append(label('Filament '+(i+1),select),label('Share %',share),remove);$('mix').append(row);
  });
  $('add').disabled=entries.length>=materials.length;
  $('example').disabled=materials.length===0;
}
function rows(container, data){for(const [name,value] of data){const line=el('div',undefined,'line');line.append(el('span',name),el('strong',value));container.append(line);}}
function box(name,val,shipped,style){
  const b=el('div',undefined,'total-card '+style+(shipped?' shipped':'')+(!val?' pending':''));
  b.append(el('span',name,'total-label'));
  if(val)b.append(el('strong',chf(val.total)),el('span',chf(val.unit)+' / unit · order total above','total-help'));
  else b.append(el('strong','Enter postage'),el('span','Shipping total pending','total-help'));
  return b;
}
const inputsList=['qty','weight','fx','hours','machineRate','powerKw','electricityRate','labourRate','design','prep','pack','finish','supplies','loss','margin','fee'];
function quoteInputs(){
  const n=Object.fromEntries(inputsList.map(key=>[key,num(key)]));
  return {...n,product:$('product').value.trim(),materials:entries.map(x=>({id:x.id,share:Number(x.share)})),
    printerId:$('printer').value,ship:$('ship').checked,post:$('ship').checked?num('post'):0,
    offerUnit:$('offerUnit').value===''?null:num('offerUnit'),offerFor:$('offerFor').value};
}
function canSave(){
  const role=window.PrintIQFolder?.role?.();
  return workspaceReady&&!inSave&&!!candidate&&$('review').checked&&['owner','editor'].includes(role);
}
function update(){
  candidate=null;$('saveQuote').disabled=true;

  const ship=$('ship').checked;$('shipField').hidden=!ship;
  for(const id of ['grams','cost','costSummary','quote'])$(id).replaceChildren();
  $('quoteKindLabel').textContent=$('quoteKind').value==='actual'?'Business estimate':'Demo estimate';
  $('mixStatus').textContent='Mix: '+entries.reduce((sum,x)=>sum+Number(x.share),0)+'% / 100%';
  const qty=num('qty');
  let m;
  try{m=calc.estimate(qty,num('weight'),entries.map(x=>({item:materials.find(y=>y.id===x.id),share:Number(x.share)})),num('fx'));}
  catch(e){$('grams').append(el('p',e.message,'placeholder'));$('costSummary').append(el('p','Enter the order details to see total costs.','placeholder'));$('quote').append(el('p','Add a valid estimate first.','placeholder'));return;}
  $('grams').append(el('strong',g(m.totalGrams)+' total'));rows($('grams'),m.lines.map(x=>[x.name,g(x.grams)]));rows($('cost'),[['Filament',chf(m.filament)]]);
  let c;
  try{if(connected&&printers.length&&!$('printer').value)throw Error('Select an active printer from Equipment.');c=calc.cost(m,Object.fromEntries(['qty','hours','machineRate','powerKw','electricityRate','labourRate','design','prep','pack','finish','supplies','loss'].map(key=>[key,num(key)])));}
  catch(e){$('costSummary').append(el('p',e.message,'placeholder'));$('quote').append(el('p','Awaiting the full cost estimate.','placeholder'));return;}
  rows($('cost'),[['Printer, maintenance & overhead',chf(c.machine)],['Electricity',chf(c.electricity)]]);
  $('cost').append(el('p',num('hours')+' h × '+num('powerKw')+' kW × '+num('electricityRate')+' CHF/kWh','muted'));
  rows($('cost'),[['Labour',chf(c.labour)],['Packaging & components',chf(c.packing)],['Expected reprints',chf(c.reprints)]]);
  const orderCost=total=>({total,unit:total/qty});
  const postage=num('post'),withCost=ship&&Number.isFinite(postage)&&postage>=0;
  $('costSummary').append(box('Without shipping',orderCost(c.total),false,'cost-total'));
  if(ship)$('costSummary').append(box('With shipping',withCost?orderCost(c.total+postage):null,true,'cost-total'));
  if(withCost)rows($('cost'),[['Postage',chf(postage)]]);
  const margin=num('margin'),fee=num('fee');
  try{
    const input=quoteInputs();
    const pickup=calc.quote(c.total,qty,margin,fee),shipped=withCost?calc.quote(c.total+input.post,qty,margin,fee):null;
    if(input.offerUnit!==null){
      if(!Number.isFinite(input.offerUnit)||input.offerUnit<0)throw Error('Enter a non-negative selling price override.');
      const line=input.offerFor==='shipping'?shipped:pickup;
      if(!line)throw Error('Enter postage and enable shipping before overriding the shipped price.');
      line.unit=Math.round((input.offerUnit+Number.EPSILON)*100)/100;
      line.total=Math.round(line.unit*qty*100)/100;
    }
    $('quote').append(box('Without shipping',pickup,false,'selling-total'));
    if(ship)$('quote').append(box('With shipping',shipped,true,'selling-total'));
    if(input.product&&(!ship||withCost))candidate=input;
    $('saveQuote').disabled=!canSave();
  }catch(e){$('quote').append(el('p',e.message,'error'));}
}
$('fx').addEventListener('input',()=>{$('review').checked=false;renderMix();update();});
for(const id of ['product','qty','weight','ship','post','hours','design','prep','pack','finish','supplies','machineRate','powerKw','electricityRate','labourRate','loss','margin','fee','offerUnit','offerFor','quoteKind'])$(id).addEventListener('input',()=>{$('review').checked=false;update();});
$('review').addEventListener('change',update);
$('saveQuote').addEventListener('click',async()=>{
  if(!canSave())return;
  const F=window.PrintIQFolder,payload={action:'approve',revision:F.revision(),parent:currentParent,kind:$('quoteKind').value,inputs:candidate};
  if(!confirm('Save this approved internal quote? No message will be sent.'))return;
  inSave=true;update();$('saveStatus').textContent='Saving the reviewed quote…';$('openSaved').hidden=true;
  try{
    const response=await fetch('./api/quotes',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not save quote.');
    F.syncRevision?.(data.revision);
    $('review').checked=false;
    $('saveStatus').textContent=data.quote.id+' saved. Nothing was sent.';
    $('openSaved').href='./tables.html?table=jobs&id='+encodeURIComponent(data.quote.id);$('openSaved').hidden=false;
    currentParent=data.quote.id;$('revisionLabel').textContent='Saved as '+currentParent+'. Further edits create a new revision.';$('revisionLabel').hidden=false;
  }catch(e){$('saveStatus').textContent=e.message;}
  finally{inSave=false;update();}
});
$('add').addEventListener('click',()=>{if(entries.length<materials.length){entries.push({id:'',share:''});$('review').checked=false;renderMix();update();}});
$('example').addEventListener('click',()=>{
  currentParent=null;$('revisionLabel').hidden=true;$('review').checked=false;$('offerUnit').value='';$('offerControls').open=false;$('openSaved').hidden=true;$('saveStatus').textContent='';$('quoteKind').value='synthetic';
  $('product').value='Personalised keyrings';$('qty').value=20;$('weight').value=5;$('hours').value=4;
  $('design').value=5;$('prep').value=5;$('finish').value=.5;$('pack').value=5;$('supplies').value=.2;$('ship').checked=false;
  entries=materials.slice(0,2).map((m,i)=>({id:m.id,share:materials.length===1?100:i===0?70:30}));renderMix();update();
});
$('csv').addEventListener('change',async()=>{
  const file=$('csv').files[0];if(!file)return;
  try{if(connected)throw Error('Use Data & Settings to import Materials into the private workspace.');if(file.size>2*1024*1024)throw Error('Use a Materials CSV smaller than 2 MB.');const text=await file.text();
    const loaded=calc.csv(text), T=window.PrintIQTables;
    const working=T.validate('materials',{...T.fromCSV(text),key:'material_id',name:'materials.csv',origin:'import'});
    T.save('materials',working);materials=loaded;pendingDemo=false;
    $('source').textContent='Source: your Materials CSV (this browser only).';
    entries=[{id:'',share:100}];
    $('csvStatus').textContent=materials.length?materials.length+' eligible filaments loaded.':'None are marked in use or new with a valid price. Set statuses in the CSV and reload it.';
    renderMix();update();}
  catch(e){$('csvStatus').textContent=e.message;}
});
entries=[{id:'',share:100}];renderMix();update();
function useWorkingMaterials(){
  const T=window.PrintIQTables,d=T.read().materials;
  if(!d)return false;
  materials=calc.csv(T.toCSV({...d,headers:d.fields}));pendingDemo=false;
  const ids=new Set(materials.map(x=>x.id));
  entries=entries.map(x=>ids.has(x.id)?x:{...x,id:''});
  $('source').textContent=d.origin==='import'?'Source: your Materials working copy.':'Source: edited Materials sample.';
  if(!materials.length)$('csvStatus').textContent='No available priced filaments. Set statuses in Data & Settings.';
  renderMix();update();return true;
}
function usePrinter(){
  const p=printers.find(x=>x.printer_id===$('printer').value);
  try{
    const rates=p?calc.machineRates(p,realSettings):null;
    $('machineRate').value=rates?rates.base:'';
    $('powerKw').value=rates?.powerKw??'';
    $('electricityRate').value=rates?.tariff??realSettings?.electricity_chf_kwh??'';
  }
  catch(e){$('machineRate').value='';$('powerKw').value='';$('csvStatus').textContent=e.message;}
  update();
}
$('printer').addEventListener('change',()=>{$('review').checked=false;usePrinter();});
async function start(){
  const F=window.PrintIQFolder,T=window.PrintIQTables;
  const folder=await F.restore();
  if(folder){
    pendingDemo=false;connected=true;materials=[];renderMix();update();
    $('csv').closest('details').hidden=true;
    const note=$('quoteSourceNote'), settings=el('a','Data & Settings');settings.href='./tables.html';note.replaceChildren(el('strong','Private workspace. '),settings,el('span',' to edit or import rates. Approved quotes are saved privately.'));
    await F.load(folder,T);
    const [m,e,s]=await Promise.all(['materials','equipment','settings'].map(k=>F.readOne(folder,k,T)));
    if(s.rows.length!==1)throw Error('settings.csv needs exactly one profile.');
    realSettings=s.rows[0];
    materials=calc.csv(T.toCSV({...m,headers:m.fields}));
    printers=e.rows.filter(x=>x.category==='printer'&&x.printer_id&&x.include_in_quote?.toLowerCase()==='true');
    if(!e.origin)printers=[];
    $('printerWrap').hidden=!printers.length;
    const blank=el('option','Select a printer');blank.value='';$('printer').append(blank);
    for(const p of printers){const opt=el('option',p.label||p.printer_id);opt.value=p.printer_id;$('printer').append(opt);}
    $('printer').value=printers.length===1?printers[0].printer_id:'';
    for(const [id,key] of Object.entries({fx:'chf_per_eur',labourRate:'labour_chf_h',loss:'default_failure_pct',margin:'target_margin_pct',fee:'selling_fee_pct',electricityRate:'electricity_chf_kwh'}))$(id).value=realSettings[key]??'';
    $('source').textContent=m.origin==='import'?'Source: your saved Materials CSV.':m.origin==='edited'?'Source: edited sample Materials.':'Source: sample Materials CSV.';
    if(!materials.length)$('source').textContent+=' No priced In use or New filaments.';
    if(printers.length)usePrinter();workspaceReady=true;renderMix();update();return;
  }
  if(useWorkingMaterials())return;
  const raw=await fetch('./demo-materials.csv');if(!raw.ok)throw Error('Sample CSV unavailable.');
  const data=await raw.text();if(!pendingDemo)return;
  materials=calc.csv(data);$('source').textContent='Source: sample Materials CSV.';renderMix();update();
}
start().catch(e=>{$('source').textContent=e.message;const source=$('source');const link=el('a',' Data & Settings');link.href='./tables.html';source.append(link);});
window.addEventListener('pageshow',ev=>{if(ev.persisted){window.location.reload();}});
