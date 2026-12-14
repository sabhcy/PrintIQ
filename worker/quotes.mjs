const C=globalThis.PrintIQ;
const roundCHF=n=>Math.round((n+Number.EPSILON)*100)/100;
const quoteDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function numberIn(value,label,min=0,max=1000000){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error('Enter a valid '+label+'.');
  return value;
}
function records(data){
  const quotes=[];
  for(const row of data.jobs.rows){
    const quote=PrintIQTables.savedQuote(row.snapshot_json);
    if(quote)quotes.push(quote);
  }
  return {quotes};
}
function computeQuote(data,input){
  if(!usable(input))throw Error('Complete the quote inputs.');
  const product=typeof input.product==='string'?input.product.trim():'';
  if(!product||product.length>180)throw Error('Enter a product name between 1 and 180 characters.');
  const qty=numberIn(input.qty,'quantity',1,100000);
  if(!Number.isSafeInteger(qty))throw Error('Quantity must be a whole number.');
  const weight=numberIn(input.weight,'expected grams per unit',.0001);
  const n={product,qty,weight};
  const bounds={fx:[.000001,100],hours:[.0001,100000],machineRate:[0,10000],powerKw:[0,1000],electricityRate:[0,100],labourRate:[0,10000],design:[0,100000],prep:[0,100000],pack:[0,100000],finish:[0,100000],supplies:[0,100000],loss:[0,99.99],margin:[0,99.99],fee:[0,99.99]};
  for(const [key,range] of Object.entries(bounds))n[key]=numberIn(input[key],key,...range);
  if(n.margin+n.fee>=100)throw Error('Margin plus selling fee must be below 100%.');
  n.ship=input.ship===true;n.post=n.ship?numberIn(input.post,'shipping cost',0,100000):0;
  n.printerId=typeof input.printerId==='string'?input.printerId:'';
  const sourcePrinters=data.equipment.rows.filter(r=>r.category==='printer'&&r.printer_id&&r.include_in_quote==='true');
  if(data.equipment.origin&&!sourcePrinters.some(r=>r.printer_id===n.printerId))throw Error('Choose an active printer from Equipment.');
  if(n.printerId&&!sourcePrinters.some(r=>r.printer_id===n.printerId))throw Error('Choose an available printer.');
  const available=C.csv(PrintIQTables.toCSV({...data.materials,headers:data.materials.fields}));
  if(!Array.isArray(input.materials)||input.materials.length<1||input.materials.length>100)throw Error('Select the filaments for this quote.');
  const mix=input.materials.map(m=>({item:available.find(x=>x.id===m?.id),share:numberIn(m?.share,'filament weight share',.000001,100)}));
  const material=C.estimate(qty,weight,mix,n.fx);
  n.materials=mix.map((line,i)=>({id:line.item.id,label:line.item.label,share:line.share,rate:material.lines[i].rate}));
  const cost=C.cost(material,n);
  const pickup=C.quote(cost.total,qty,n.margin,n.fee);
  const shipping=n.ship?C.quote(cost.total+n.post,qty,n.margin,n.fee):null;
  if(input.offerUnit!==null&&input.offerUnit!==undefined){
    n.offerUnit=roundCHF(numberIn(input.offerUnit,'selling price override',0));
    n.offerFor=input.offerFor==='shipping'?'shipping':'pickup';
    if(n.offerFor==='shipping'&&!shipping)throw Error('Enable shipping before overriding its price.');
    const line=n.offerFor==='shipping'?shipping:pickup;
    line.suggestedUnit=line.unit;line.unit=n.offerUnit;line.total=roundCHF(line.unit*qty);
  }
  return {inputs:n,results:{material,cost,pickup,shipping}};
}
function approveQuote(data,cmd){
  const {quotes}=records(data),parent=cmd.parent==null?null:quotes.find(q=>q.id===cmd.parent);
  if(cmd.parent!=null&&!parent)throw Error('That approved version is no longer available.');
  const group=parent?.group||'Q-'+crypto.randomUUID().replaceAll('-','').slice(0,10).toUpperCase();
  const version=1+Math.max(0,...quotes.filter(q=>q.group===group).map(q=>q.version));
  const id=group+'-V'+version;
  const kind=parent?.kind||(cmd.kind==='actual'?'actual':'synthetic');
  // Samples are unable to be recorded as revenue-producing business quotes.
  if(kind==='actual'&&(!data.materials.origin||data.materials.origin!=='import'||data.settings.origin!=='import'||data.equipment.origin!=='import'))throw Error('Import your actual Materials, Equipment and Settings CSVs before saving a business quote. You can save a demo quote now.');
  const q={id,group,version,parent:parent?.id||null,date:quoteDate(),kind,...computeQuote(data,cmd.inputs)};
  data.jobs.rows.push(PrintIQTables.jobRow({
    job_id:id,job_date:q.date,product:q.inputs.product,quantity:q.inputs.qty,printer_id:q.inputs.printerId,
    job_status:'approved',record_kind:kind,snapshot_json:JSON.stringify({printiqWeb:1,quote:q})
  }));
  return {quote:q};
}
