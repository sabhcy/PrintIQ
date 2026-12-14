(function(root){
  'use strict';
  const statuses=['in use','new','used fully'];
  const key='printiq.preview.datasets.v2';
  function read(){try{return JSON.parse(root.sessionStorage.getItem(key)||'{}');}catch{return {};}}
  function save(k,d){const all=read();all[k]=d;root.sessionStorage.setItem(key,JSON.stringify(all));}
  function clear(k){const all=read();delete all[k];root.sessionStorage.setItem(key,JSON.stringify(all));}
  const schemaRequired={
    materials:['material_id','variant','colour','status','costing_price_unit','currency','net_g'],
    equipment:['equipment_id','category','label','currency','amount_original'],
    jobs:['job_id','product','quantity','job_status'],
    settings:['settings_id','base_currency','chf_per_eur']
  };
  const aliases={material_sku:'material_id',material_type:'variant',color:'colour',availability:'status',
    filament_status:'status',price_per_spool:'costing_price_unit',net_weight_g:'net_g',net_weight_in_g:'net_g'};
  const header=x=>x.trim().toLowerCase().replace(/[\s\-()]+/g,'_').replace(/^_+|_+$/g,'');
  const canonicalHeader=x=>{const name=header(x);return Object.hasOwn(aliases,name)?aliases[name]:name;};
  function fromCSV(text){
    let rows=[],row=[],value='',quote=false;
    const add=()=>{row.push(value);if(row.some(x=>x.trim()!==''))rows.push(row);row=[];value='';};
    text=text.replace(/^\uFEFF/,'').replace(/^(?:[ \t]*\r?\n)+/,'');
    if(text.startsWith('PK\x03\x04'))throw Error('This is an Excel workbook. Export the sheet as CSV first.');
    const directive=text.match(/^sep\s*=\s*([,;\t])[^\S\r\n]*(?:\r\n|\n|\r)/i);
    const first=text.split(/\r\n|\n|\r/,1)[0]||'';
    let inHeaderQuote=false;
    const counts={',':0,';':0,'\t':0};
    for(const ch of first){if(ch==='"')inHeaderQuote=!inHeaderQuote;else if(!inHeaderQuote&&Object.hasOwn(counts,ch))counts[ch]++;}
    const delimiter=directive?.[1]||Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
    if(directive)text=text.slice(directive[0].length);
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(ch==='"'){if(quote&&text[i+1]==='"'){value+='"';i++;}else quote=!quote;}
      else if(!quote&&ch===delimiter){row.push(value);value='';}
      else if(!quote&&(ch==='\r'||ch==='\n')){if(ch==='\r'&&text[i+1]==='\n')i++;add();}
      else value+=ch;
    }
    if(quote)throw Error('The CSV has an unclosed quote. Export it as CSV again.');
    add();
    const headers=rows.shift()||[];
    const fields=headers.map(canonicalHeader);
    if(fields.length<2)throw Error('No CSV header found. Export the table as comma-, semicolon-, or tab-separated CSV.');
    if(fields.some(x=>!x||['__proto__','prototype','constructor'].includes(x)))throw Error('One or more CSV column headers are blank or invalid.');
    if(new Set(fields).size!==fields.length)throw Error('The CSV has duplicate column names.');
    const wrong=rows.findIndex(r=>r.length!==fields.length);
    if(wrong>=0)throw Error('Data row '+(wrong+1)+' has '+rows[wrong].length+' values; there are '+fields.length+' columns.');
    return {fields,headers,rows:rows.map(row=>Object.fromEntries(fields.map((f,i)=>[f,row[i]]))),delimiter};
  }
  function decodeCSV(buffer){
    const b=new Uint8Array(buffer);
    const encoding=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8';
    if(b[0]===80&&b[1]===75&&b[2]===3&&b[3]===4)throw Error('This is an Excel workbook. Export the sheet as CSV first.');
    try{return new TextDecoder(encoding,{fatal:true}).decode(b);}
    catch{throw Error('Please save the table as CSV UTF-8 and import it again.');}
  }
  function prepareImport(text, selected, schemas, current={}){
    const {fields,headers,rows,delimiter}=fromCSV(text);
    const matches=Object.keys(schemas).filter(k=>fields.includes(schemas[k].key));
    const kind=matches.includes(selected)?selected:matches.length===1?matches[0]:selected;
    const base=schemas[kind];
    const missing=schemaRequired[kind].filter(f=>!fields.includes(f)&&!(kind==='materials'&&f==='status'));
    if(missing.length)throw Error(base.name+' is missing '+missing.join(', ')+'. Use the matching project CSV or export that table from PrintIQ.');
    const stable=[...fields];
    const displayed=[...headers];
    if(kind==='materials'&&!stable.includes('status')){stable.push('status');displayed.push('status');}
    const prior=new Map((current[kind]?.rows||[]).map(r=>[r[base.key],r]));
    const numeric=/^(quantity|net_g|plate_id|chf_per_eur|costing_price_unit|price_paid_unit|amount_original|useful_life_h|average_print_kw|slicer_estimated_seconds|slicer_total_grams|[a-z_]+_pct|[a-z_]+_chf_h)$/;
    const merged=rows.map(r=>{
      const existing=prior.get((r[base.key]||'').trim());
      return Object.fromEntries(stable.map(f=>{
        let v=Object.hasOwn(r,f)?r[f]:existing?.[f]??'';
        if(f==='currency'||f==='base_currency')v=v.trim().toUpperCase();
        if(delimiter!==','&&numeric.test(f)&&/^[+-]?\d+,\d+$/.test(v.trim()))v=v.trim().replace(',','.');
        return [f,v];
      }));
    });
    const raw={name:base.name,key:base.key,fields:stable,headers:displayed,rows:merged,origin:'import'};
    const dataset=validate(kind,kind==='jobs'?jobsDataset(raw):raw);
    return {kind,dataset,missingStatus:kind==='materials'&&!fields.includes('status')};
  }
  // The same ordered schema backs the grid, downloads, imports and quote saving.
  const jobFields=Object.freeze([
    'job_id','job_date','product','quantity','job_status','record_kind','printer_id',
    'cost_without_shipping_chf_order','cost_with_shipping_chf_order',
    'selling_price_without_shipping_chf_order','selling_price_with_shipping_chf_order',
    'cost_without_shipping_chf_unit','cost_with_shipping_chf_unit',
    'selling_price_without_shipping_chf_unit','selling_price_with_shipping_chf_unit',
    'shipping_needed','postage_chf_order','target_margin_pct',
    'weight_g_unit','print_hours_order','total_filament_g_order',
    'filament_chf_order','machine_chf_order','electricity_chf_order',
    'labour_chf_order','packaging_and_supplies_chf_order','reprint_allowance_chf_order',
    'materials_json','snapshot_json'
  ]);
  function savedQuote(snapshot){
    try{const x=JSON.parse(snapshot||'null');return x?.printiqWeb===1?x.quote:null;}catch{return null;}
  }
  function jobRow(r){
    const next=Object.fromEntries(jobFields.map(f=>[f,String(r[f]??'')]));
    const q=savedQuote(next.snapshot_json);
    const i=q?.inputs,a=q?.results,m=a?.material,c=a?.cost,p=a?.pickup,s=a?.shipping;
    const put=(f,v)=>{if(v!==null&&v!==undefined&&(typeof v!=='number'||Number.isFinite(v)))next[f]=String(v);};
    const money=(f,v)=>{if(Number.isFinite(v))next[f]=v.toFixed(2);};
    if(i&&m&&c&&p&&Number.isFinite(i.qty)&&i.qty>0){
      put('shipping_needed',i.ship===true);
      if(i.ship===true)money('postage_chf_order',i.post);else next.postage_chf_order='';
      put('target_margin_pct',i.margin);put('weight_g_unit',i.weight);
      put('print_hours_order',i.hours);put('total_filament_g_order',m.totalGrams);
      money('filament_chf_order',m.filament);money('machine_chf_order',c.machine);
      money('electricity_chf_order',c.electricity);money('labour_chf_order',c.labour);
      money('packaging_and_supplies_chf_order',c.packing);money('reprint_allowance_chf_order',c.reprints);
      money('cost_without_shipping_chf_order',c.total);money('cost_without_shipping_chf_unit',c.total/i.qty);
      money('selling_price_without_shipping_chf_order',p.total);money('selling_price_without_shipping_chf_unit',p.unit);
      if(i.ship===true&&s&&Number.isFinite(i.post)){
        money('cost_with_shipping_chf_order',c.total+i.post);money('cost_with_shipping_chf_unit',(c.total+i.post)/i.qty);
        money('selling_price_with_shipping_chf_order',s.total);money('selling_price_with_shipping_chf_unit',s.unit);
      }else for(const f of jobFields.filter(f=>f.includes('_with_shipping_'))) next[f]='';
      if(Array.isArray(i.materials)&&Array.isArray(m.lines))next.materials_json=JSON.stringify(i.materials.map((line,n)=>({
        material_id:line.id,label:line.label,share_pct:line.share,total_g:m.lines[n]?.grams,chf_per_g:m.lines[n]?.rate
      })));
    }else{
      // Historical rows keep the original calculation snapshot and inputs;
      // do not guess shipping, unit weight, or reprice an old job.
      if(!Object.hasOwn(r,'print_hours_order')&&r.slicer_hours_for_job)next.print_hours_order=r.slicer_hours_for_job;
      let old;try{old=JSON.parse(next.snapshot_json||'null');}catch{}
      if(old?.model_version&&Number.isFinite(old.total_chf)){
        if(!Object.hasOwn(r,'cost_without_shipping_chf_order'))money('cost_without_shipping_chf_order',old.total_chf);
        if(!Object.hasOwn(r,'cost_without_shipping_chf_unit'))money('cost_without_shipping_chf_unit',old.cost_per_unit_chf);
      }
    }
    return next;
  }
  function jobsDataset(d){
    return {...d,fields:[...jobFields],headers:[...jobFields],rows:d.rows.map(jobRow)};
  }
  function toCSV(d){
    const wrap=v=>'"'+String(v??'').replaceAll('"','""')+'"';
    return [(d.headers||d.fields).map(wrap),...d.rows.map(r=>d.fields.map(f=>wrap(r[f])))].map(x=>x.join(',')).join('\r\n')+'\r\n';
  }
  function frozen(r){return ['approved','completed','sold','fulfilled'].includes((r.job_status||'').toLowerCase());}
  const positive=x=>x!==''&&Number.isFinite(Number(x))&&Number(x)>0;
  function validate(kind,d){
    const missing=schemaRequired[kind]?.filter(f=>!d.fields.includes(f));
    if(!missing)throw Error('Unknown table.');
    if(missing.length)throw Error(d.name+' is missing: '+missing.join(', ')+'.');
    let ids=new Set();
    if(kind==='settings'&&d.rows.length!==1)throw Error('Keep exactly one settings profile.');
    for(const r of d.rows){
      const id=String(r[d.key]||'').trim();if(!id||ids.has(id))throw Error('Each row needs a unique '+d.key+'.');
      r[d.key]=id;ids.add(id);
      if(kind==='materials'){
        r.status=(r.status||'').trim().toLowerCase();
        if(r.status&&!statuses.includes(r.status))throw Error(id+': select In use, New or Used fully.');
        if(!r.variant?.trim()||!r.colour?.trim())throw Error(id+': fill in the material type and colour.');
        if(!positive(r.net_g)||!positive(r.costing_price_unit)||!['CHF','EUR'].includes(r.currency))throw Error(id+': enter positive net grams, price and CHF or EUR.');
      }
      if(kind==='equipment'&&(!r.label?.trim()||!r.category?.trim()||r.amount_original===''||!Number.isFinite(Number(r.amount_original))||Number(r.amount_original)<0||!['CHF','EUR'].includes(r.currency)))throw Error(id+': enter a label, category and valid price.');
      if(kind==='jobs'){
        if(!r.product?.trim()||!Number.isInteger(Number(r.quantity))||Number(r.quantity)<1)throw Error(id+': enter a product and whole quantity.');
        if(r.materials_json){try{if(!Array.isArray(JSON.parse(r.materials_json)))throw Error();}catch{throw Error(id+': Materials JSON must be a list.');}}
      }
      if(kind==='settings'&&(r.base_currency!=='CHF'||!positive(r.chf_per_eur)))throw Error(id+': use CHF and a positive exchange rate.');
      if(kind==='recipes'&&!r.source_file?.trim())throw Error(id+': enter the source file name.');
    }
    return d;
  }
  function allowedDelete(kind,r,all){
    if(kind==='settings')return 'Edit the settings profile rather than deleting it.';
    if(kind==='jobs'&&frozen(r))return 'Approved or completed jobs cannot be deleted.';
    if(kind==='materials'){
      for(const j of all.jobs?.rows||[]){
        let lines;try{lines=JSON.parse(j.materials_json||'[]');}catch{return 'Check the loaded job references before deleting.';}
        if(lines.some(x=>x.material_id===r.material_id))return 'A loaded job uses this filament. Set it to Used fully instead.';
      }
    }
    if(kind==='equipment'&&r.category==='printer'&&r.printer_id&&(all.jobs?.rows||[]).some(j=>j.printer_id===r.printer_id))return 'A loaded job uses this printer.';
    return '';
  }
  function sameFrozen(prev,next){
    return prev.rows.filter(frozen).every(r=>{
      const n=next.rows.find(x=>x.job_id===r.job_id);
      return n&&prev.fields.every(f=>(r[f]??'')===(n[f]??''));
    });
  }
  const api={jobsDataset,jobRow,jobFields,savedQuote,fromCSV,decodeCSV,prepareImport,canonicalHeader,toCSV,validate,statuses,frozen,allowedDelete,sameFrozen,read,save,clear};if(typeof module!=='undefined')module.exports=api;else root.PrintIQTables=api;
})(globalThis);
