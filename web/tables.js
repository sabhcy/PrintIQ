'use strict';
const T=window.PrintIQTables,F=window.PrintIQFolder,$=id=>document.getElementById(id);
const metadata={
 materials:{title:'Materials',desc:'Manage filament availability and prices used in new quotes.',cols:['material_id','variant','colour','status','costing_price_unit','currency','net_g']},
 equipment:{title:'Equipment',desc:'Review printers, accessories and maintenance records.',cols:['equipment_id','label','category','printer_id','amount_original','currency','include_in_quote']},
 jobs:{title:'Print Jobs',desc:'Compare saved costs and selling prices, with and without shipping. Approved and completed records are read-only.',cols:['job_id','product','quantity','printer_id','job_status','job_date','record_kind']},
 settings:{title:'Settings',desc:'Review the rates used by your costing model.',cols:['settings_id','base_currency','chf_per_eur','labour_chf_h','electricity_chf_kwh','target_margin_pct','selling_fee_pct']},
};
const names={material_id:'Material SKU',variant:'Material type',colour:'Colour',costing_price_unit:'Price per spool',net_g:'Net weight (g)',status:'Status',chf_per_eur:'CHF per EUR',labour_chf_h:'Labour CHF/h',electricity_chf_kwh:'Electricity CHF/kWh'};
const title=f=>names[f]||f.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;};
let samples={}, all={}, current='materials', open=null, folder=null, linked=false, busy=false, selectedId=null, selectedRow=null;
const table=()=>all[current];
const initialSearch=typeof URLSearchParams==='function'?new URLSearchParams(window.location?.search||''):null;
if(initialSearch?.get('table')==='jobs')current='jobs';
const requestedRow=current==='jobs'?initialSearch?.get('id'):null;
if(requestedRow)selectedId=requestedRow;
function showSnapshot(row){
  const panel=$('quoteSnapshot');panel.hidden=true;panel.replaceChildren();
  let quote;try{quote=JSON.parse(row?.snapshot_json||'null')?.quote;}catch{}
  if(!quote||!Number.isFinite(quote.results?.pickup?.total))return;
  const fmt=n=>'CHF '+n.toFixed(2);
  panel.append(el('strong',quote.id+' · '+quote.inputs.product));
  const {cost,pickup,shipping}=quote.results;
  panel.append(el('div','Without shipping · Cost '+fmt(cost.total)+' · Selling price '+fmt(pickup.total)));
  if(Number.isFinite(shipping?.total))panel.append(el('div','With shipping · Cost '+fmt(cost.total+quote.inputs.post)+' · Selling price '+fmt(shipping.total)));
  panel.hidden=false;
}

const editable=()=>['owner','editor'].includes(F.role());
function note(text,error=false){$('feedback').textContent=text;$('feedback').classList.toggle('error',error);}
function initial(){const stored=T.read();for(const [k,d] of Object.entries(samples))all[k]=stored[k]||structuredClone(d);}
function tabs(){
  $('datasets').replaceChildren();
  for(const [k,m] of Object.entries(metadata)){
    const b=button(m.title,()=>{if(busy||!all[k])return;if(open&&!confirm('Discard unsaved row edits?'))return;current=k;selectedId=null;$('search').value='';$('statusFilter').value='';close();note('');render();});
    b.disabled=busy||!all[k]; b.setAttribute('aria-pressed',String(current===k));$('datasets').append(b);
  }
}
function render(){
  tabs();const d=table(),m=metadata[current];if(!d)return;
  $('workspace').hidden=!linked;
  $('exportBtn').disabled=!d;
  $('importBtn').hidden=!linked||!editable();
  $('addRow').hidden=!editable();$('resetTable').hidden=true;
  $('tableTitle').textContent=m.title;$('tableDescription').textContent=m.desc;
  $('statusWrap').hidden=current!=='materials';$('materialNote').hidden=current!=='materials';
  $('sourceLabel').textContent=(d.origin==='folder'?'Private workspace':d.origin==='import'?'Saved imported data':d.origin==='edited'?'Edited sample copy':'Sample data')+' · '+d.name;
  $('addRow').textContent=current==='materials'?'Add filament':'Add row';
  $('addRow').disabled=busy||(current==='settings'&&d.rows.length>=1);
  const cols=d.fields;
  const headers=d.headers||cols;
  const header=el('tr');
  headers.forEach(c=>{const th=el('th',c);th.scope='col';header.append(th);});
  $('schemaCount').textContent=cols.length+' CSV columns · scroll to see all'+(editable()?' · select a row to edit':'');
  $('tableHead').replaceChildren(header);$('tableBody').replaceChildren();
  const query=$('search').value.trim().toLowerCase(),filter=current==='materials'?$('statusFilter').value:'';
  const show=d.rows.filter(r=>(!query||Object.values(r).some(v=>String(v).toLowerCase().includes(query)))&&(!filter||(filter==='_blank'?!r.status:r.status===filter)));
  selectedRow=show.find(r=>r[d.key]===selectedId)||null;
  showSnapshot(current==='jobs'?selectedRow:null);
  const lock=!editable()||!selectedRow||(current==='jobs'&&T.frozen(selectedRow));
  $('editSelected').hidden=!editable();$('deleteSelected').hidden=!editable();
  $('editSelected').disabled=lock;$('deleteSelected').disabled=lock;
  for(const r of show){
    const tr=el('tr');
    tr.tabIndex=0;
    const selected=r===selectedRow;
    if(selected)tr.classList.add('selected-row');
    tr.setAttribute('aria-label',(selected?'Selected: ':'Select row ')+r[d.key]);
    const pick=()=>{
      if(busy)return;
      selectedId=r[d.key];render();
      if(!$('editSelected').disabled)$('editSelected').focus();
    };
    tr.addEventListener('click',pick);
    tr.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick();}});
    for(const f of cols){
      const td=el('td');
      const value=r[f]??'';
      if(f==='status'&&value)td.append(el('span',value,'pill '+(['new','in use'].includes(value)?'available':value==='used fully'?'retired':'')));
      else if(current==='jobs'&&['materials_json','snapshot_json'].includes(f)&&value){
        const detail=el('details');
        detail.className='job-details';
        detail.append(el('summary',f==='snapshot_json'?'Quote snapshot':'Filament details'));
        // Keep native mouse/keyboard disclosure behavior; row selection rebuilds the grid.
        for(const event of ['click','keydown'])detail.addEventListener(event,e=>e.stopPropagation());
        let content=value;try{content=JSON.stringify(JSON.parse(value),null,2);}catch{}
        detail.append(el('pre',content,'csv-cell job-detail-body'));td.append(detail);
      }else td.append(el('div',value,'csv-cell'));
      tr.append(td);
    }
    $('tableBody').append(tr);
  }
  if(!show.length){const tr=el('tr'),td=el('td','No matching rows. Clear filters or add a row.');td.colSpan=cols.length;tr.append(td);$('tableBody').append(tr);}
  $('rowCount').textContent=show.length+' of '+d.rows.length+' rows';
}
$('editSelected').addEventListener('click',()=>{
  if(!busy&&selectedRow&&(!$('editSelected').disabled)&&(!open||confirm('Discard unsaved row edits?')))edit(selectedRow);
});
$('deleteSelected').addEventListener('click',async()=>{
  if(busy||!selectedRow||$('deleteSelected').disabled)return;
  if(open&&!confirm('Discard unsaved row edits?'))return;
  const d=table(),r=selectedRow,reason=T.allowedDelete(current,r,all);
  if(reason){note(reason,true);return;}
  if(!confirm('Delete '+r[d.key]+' from this workspace?'))return;
  try{await persist(d.rows.filter(x=>x!==r));selectedId=null;close();note('Row removed from the private workspace.');render();}
  catch(e){note(e.message,true);}
});
async function persist(rows){
  if(!editable())throw Error('Only the owner and editors can change rows.');
  if(busy)throw Error('Please wait for the current operation.');
  const k=current,d=table(),next=T.validate(k,{...d,rows:rows.map(r=>({...r})),origin:d.origin==='folder'?'folder':d.origin==='import'?'import':'edited'});
  busy=true;
  try{
    if(folder){
      if(!linked)throw Error('Reconnect the CSV folder before saving.');
      all[k]=await F.write(folder,k,d,next,T);
    }else{T.save(k,next);all[k]=next;}
  }finally{busy=false;}
}
function close(){open=null;$('editor').hidden=true;$('formError').textContent='';}
function edit(row){
  const d=table(), common=d.fields.slice(0,9);
  if(current==='materials'&&d.fields.includes('status')&&!common.includes('status'))common.push('status');
  const empty=current==='materials'?{currency:'CHF',net_g:'1000',status:'new'}:current==='jobs'?{job_status:'draft'}:{};
  open={original:row,inputs:new Map()};
  $('editor').hidden=false;$('editTitle').textContent=row?'Edit '+row[d.key]:'Add '+(current==='materials'?'filament':'row');
  $('formInputs').replaceChildren();$('advancedInputs').replaceChildren();$('formError').textContent='';
  let advanced=0;
  for(const f of [...common.filter(x=>d.fields.includes(x)),...d.fields.filter(x=>!common.includes(x))]){
    const basic=common.includes(f), input=el(['status','currency','job_status'].includes(f)?'select':f.endsWith('_json')||f==='notes'?'textarea':'input');
    if(input.tagName==='SELECT'){
      const options=f==='status'?['',...T.statuses]:f==='currency'?['CHF','EUR']:['draft','scenario','estimated'];
      if(row&&row[f]&&!options.includes(row[f]))options.push(row[f]);
      for(const v of options){const o=el('option',v===''?'Not set':v);o.value=v;input.append(o);}
    }
    if(f===d.key&&row)input.readOnly=true;
    input.value=row?.[f]??empty[f]??'';
    const label=el('label',(d.headers||d.fields)[d.fields.indexOf(f)]);label.append(input);open.inputs.set(f,input);
    $(basic?'formInputs':'advancedInputs').append(label);if(!basic)advanced++;
  }
  $('moreFields').hidden=!advanced;$('moreFields').open=false;
  $('editor').scrollIntoView({block:'nearest'});open.inputs.values().next().value?.focus();
}
$('editor').addEventListener('submit',async ev=>{
  ev.preventDefault();if(!open||busy)return;
  const d=table(),r=Object.fromEntries([...open.inputs].map(([f,i])=>[f,i.value]));
  if(current==='jobs'&&T.frozen(r)){$('formError').textContent='Use the production app to approve or complete a job.';return;}
  try{
    await persist(open.original?d.rows.map(x=>x===open.original?r:x):[...d.rows,r]);
    $('search').value='';$('statusFilter').value='';close();
    note(linked?'Saved online to '+d.name+' in the private workspace.':('Saved to this tab. '+(current==='materials'?'New Quote now uses this list. ':'')+'Download CSV to keep a copy.'));render();
  }catch(e){$('formError').textContent=e.message;}
});
$('closeEditor').addEventListener('click',()=>{if(!busy)close();});
$('addRow').addEventListener('click',()=>{if(!busy&&(!open||confirm('Discard unsaved row edits?')))edit(null);});
$('search').addEventListener('input',render);$('statusFilter').addEventListener('change',render);
$('importBtn').addEventListener('click',()=>{if(!linked||busy||open&&!confirm('Discard unsaved row edits?'))return;$('inputFile').click();});
$('inputFile').addEventListener('change',async()=>{
  const file=$('inputFile').files[0];if(!file||!linked||busy)return;
  const selected=current;
  try{
    if(file.size>4*1024*1024)throw Error('Choose a CSV smaller than 4 MB.');
    const upload=await file.arrayBuffer();
    if(selected!==current||busy)return;
    const {kind:k,dataset:next,missingStatus}=T.prepareImport(T.decodeCSV(upload),selected,samples,all);
    const d=all[k];
    if(k==='jobs'&&d.origin==='import'&&!T.sameFrozen(d,next))throw Error('Import would remove or change a protected job.');
    if(['materials','equipment'].includes(k)&&d.origin==='import'&&all.jobs?.origin==='import'){
      for(const row of d.rows)if(!next.rows.some(x=>x[d.key]===row[d.key])){const reason=T.allowedDelete(k,row,all);if(reason)throw Error(reason);}
    }
    if(!confirm('Recognized '+next.name+' ('+next.rows.length+' rows). Replace '+metadata[k].title+' in your private workspace?'+(missingStatus?' This older file has no Status column. Existing statuses are kept for matching IDs; otherwise the status stays blank.':'')))return;
    busy=true;
    try{all[k]=await F.write(folder,k,d,next);}
    finally{busy=false;}
    current=k;selectedId=null;close();$('search').value='';$('statusFilter').value='';render();note(next.rows.length+' rows imported into '+next.name+'. Your original CSV is unchanged.');
  }catch(e){note(e.message,true);}
  finally{$('inputFile').value='';}
});
$('exportBtn').addEventListener('click',()=>{
  const d=table(),blob=new Blob([T.toCSV(d)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=d.name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);note('Downloaded '+d.name+'. Google Drive was not changed.');
});
$('resetTable').addEventListener('click',()=>{
  if(folder||busy)return;
  if(!confirm('Discard this table’s working copy in this tab and restore sample rows?'))return;
  try{T.clear(current);all[current]=structuredClone(samples[current]);close();render();note('Sample data restored.');}catch(e){note(e.message,true);}
});
function mode(message){
  $('connectionTitle').textContent=linked?'Private PrintIQ workspace · '+({owner:'Owner',editor:'Editor',viewer:'Viewer'}[F.role()]||''):'Workspace unavailable';
  $('teamPanel').hidden=!linked||F.role()!=='owner';
  $('connectionNote').textContent=message||(linked?(editable()?'Changes are saved to the shared workspace. Import CSV to bring in data and Download CSV for a backup.':'View-only access. You can browse and download CSVs.'):'Retry to reload your saved tables. Samples are not used when the workspace is unavailable.');
  $('connectFolder').disabled=busy||!F.supported();
  $('connectFolder').hidden=linked;$('connectFolder').textContent='Retry workspace';
  $('refreshFolder').hidden=!linked;$('disconnectFolder').hidden=true;
  $('workspace').hidden=!linked;
}
async function sync(handle){
  all=await F.load(handle,T);
  linked=true;folder=handle;
  if(!all[current])current='materials';
  close();mode();render();
}
$('connectFolder').addEventListener('click',async()=>{
  if(busy||open&&!confirm('Discard unsaved row edits?'))return;
  const previous=folder;busy=true;let failure='';
  try{
    let picked=previous&&!linked?previous:null;
    if(picked){
      if(await F.prompt(picked)!=='granted')throw Error('Permission not granted. Reconnect to edit these files.');
    }else picked=await F.pick();
    const next=await F.load(picked,T);
    await F.remember(picked);
    all=next;folder=picked;linked=true;current='materials';close();
    note('Loaded the private workspace.');
  }catch(e){if(e.name!=='AbortError'){failure=e.message;note(e.message,true);}}
  finally{busy=false;mode(failure||undefined);render();}
});
$('refreshFolder').addEventListener('click',async()=>{
  if(busy||!linked||(open&&!confirm('Discard unsaved row edits?')))return;
  busy=true;let failure='';
  try{await sync(folder);note('Reloaded saved tables.');}
  catch(e){linked=false;failure=e.message;}
  finally{busy=false;mode(failure||undefined);render();}
});
$('disconnectFolder').addEventListener('click',async()=>{
  if(busy||open&&!confirm('Discard unsaved row edits?'))return;
  try{await F.forget();folder=null;linked=false;initial();close();render();mode();note('Disconnected. No files changed.');}
  catch(e){mode('Could not disconnect: '+e.message);}
});
for(const id of ['importBtn','exportBtn','addRow','resetTable','connectFolder'])$(id).disabled=true;
fetch('./table-samples.json').then(r=>{if(!r.ok)throw Error('Could not load table templates.');return r.json();}).then(async x=>{
  samples=x;initial();
  if(requestedRow)$('search').value=requestedRow;
  for(const id of ['importBtn','exportBtn','addRow','resetTable'])$(id).disabled=false;
  let failure='';
  try{
    folder=await F.restore();
    if(folder&&await F.permission(folder)==='granted')await sync(folder);
  }catch(e){failure=e.message;}
  mode(failure||undefined);render();
}).catch(e=>note(e.message,true));

async function teamRequest(args){
  const r=await fetch('./api/members',{credentials:'same-origin',cache:'no-store',...args});
  const x=await r.json();
  if(!r.ok)throw Error(x.error||'Could not load team roles.');
  return x;
}
function teamNote(text,error=false){$('teamNote').textContent=text;$('teamNote').classList.toggle('error',error);}
async function teamReload(){
  const {members}=await teamRequest();
  $('teamList').replaceChildren();
  if(!members.length)$('teamList').append(el('p','Only the owner is in this workspace.','muted'));
  for(const m of members){
    const row=el('div',undefined,'headrow team-row');
    row.append(el('span',m.email+' · '+(m.role==='editor'?'Editor':'Viewer')));
    row.append(button('Remove role',async()=>{
      if(!confirm('Remove '+m.email+' from the shared PrintIQ workspace?'))return;
      try{
        await teamRequest({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:m.email,role:'remove'})});
        await teamReload();teamNote('Removed the workspace role.');
      }catch(e){teamNote(e.message,true);}
    }));
    $('teamList').append(row);
  }
}
$('teamPanel').addEventListener('toggle',()=>{
  if($('teamPanel').open&&F.role()==='owner')teamReload().catch(e=>teamNote(e.message,true));
});
$('teamForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  if(F.role()!=='owner'||$('teamSave').disabled)return;
  const email=$('teamEmail').value.trim(),role=$('teamRole').value;
  if(!confirm('Assign '+role+' access to '+email+'? This does not send a Site invitation.'))return;
  $('teamSave').disabled=true;
  try{
    await teamRequest({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,role})});
    $('teamEmail').value='';await teamReload();teamNote('Role saved. Site access is managed separately.');
  }catch(e){teamNote(e.message,true);}
  finally{$('teamSave').disabled=false;}
});
