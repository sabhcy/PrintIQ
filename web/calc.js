(function(root){
  function csv(text){
    let rows=[], row=[], val='', quoted=false;
    text=text.replace(/^\uFEFF/,'');
    for(let i=0;i<text.length;i++){
      let c=text[i];
      if(c==='"'){ if(quoted&&text[i+1]==='"'){val+='"';i++;}else quoted=!quoted; }
      else if(!quoted&&c===','){row.push(val);val='';}
      else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(val);if(row.some(Boolean))rows.push(row);row=[];val='';}
      else val+=c;
    }
    if(quoted)throw Error('CSV has an unclosed quote.');
    row.push(val);if(row.some(Boolean))rows.push(row);
    let head=rows.shift()||[];
    let required=['material_id','variant','colour','costing_price_unit','currency','net_g','status'];
    if(required.some(x=>!head.includes(x))||new Set(head).size!==head.length)throw Error('Use the PrintIQ materials.csv.');
    if(rows.some(row=>row.length!==head.length))throw Error('A Materials CSV row has the wrong number of columns.');
    const parsed=rows.map(row=>Object.fromEntries(head.map((key,i)=>[key,row[i]])));
    for(const x of parsed){
      x.status=x.status.trim().toLowerCase();
      if(x.status&&!['in use','new','used fully'].includes(x.status))throw Error('Status must be in use, new, or used fully.');
    }
    if(new Set(parsed.map(x=>x.material_id)).size!==parsed.length)throw Error('Materials CSV contains duplicate material IDs.');
    return parsed.filter(x=>['in use','new'].includes(x.status)&&x.material_id&&['CHF','EUR'].includes(x.currency)&&
      Number.isFinite(Number(x.costing_price_unit))&&Number(x.costing_price_unit)>0&&Number.isFinite(Number(x.net_g))&&Number(x.net_g)>0)
      .map(x=>({id:x.material_id,label:[x.variant,x.colour,x.material_id].filter(Boolean).join(' · '),price:Number(x.costing_price_unit),currency:x.currency,grams:Number(x.net_g),status:x.status}));
  }
  function estimate(q,w,mix,fx){
    if(!(Number.isInteger(q)&&q>0&&w>0))throw Error('Enter quantity and expected printed weight.');
    if(!mix.length||mix.some(x=>!x.item))throw Error('Select a filament for each line.');
    if(new Set(mix.map(x=>x.item.id)).size!==mix.length)throw Error('Choose each filament just once.');
    if(mix.some(x=>!(x.share>0&&x.share<=100)))throw Error('Enter a positive percentage for each filament.');
    const share=mix.reduce((n,x)=>n+x.share,0);
    if(Math.abs(share-100)>1e-6)throw Error('Filament shares must add to 100%.');
    if(mix.some(x=>x.item.currency==='EUR')&&!(fx>0))throw Error('Enter a positive CHF per EUR rate.');
    const lines=mix.map(x=>({name:x.item.label,grams:q*w*x.share/share,rate:x.item.price*(x.item.currency==='EUR'?fx:1)/x.item.grams}));
    return {totalGrams:q*w,lines,filament:lines.reduce((n,x)=>n+x.grams*x.rate,0)};
  }
  function cost(mat,x){
    if(!(x.hours>0))throw Error('Enter machine hours for the full cost estimate.');
    const powerKw=x.powerKw===undefined?0:x.powerKw,tariff=x.electricityRate===undefined?0:x.electricityRate;
    if(!Number.isFinite(powerKw)||powerKw<0||!Number.isFinite(tariff)||tariff<0)throw Error('Enter printer power and the electricity tariff.');
    if([x.machineRate,x.labourRate,x.design,x.prep,x.pack,x.finish,x.supplies,x.loss].some(n=>!Number.isFinite(n)||n<0)||x.loss>=100)throw Error('Check the effort, costs and reprint percentage.');
    let machine=x.hours*x.machineRate, labour=(x.design+x.prep+x.pack+x.finish*x.qty)/60*x.labourRate, packing=x.qty*x.supplies;
    const electricity=x.hours*powerKw*tariff;
    let reprints=(mat.filament+machine+electricity)*(1/(1-x.loss/100)-1);
    return {machine,electricity,labour,packing,reprints,total:mat.filament+machine+electricity+labour+packing+reprints};
  }
  function quote(costPerOrder,q,margin,fee){
    if(!Number.isFinite(margin)||!Number.isFinite(fee)||margin<0||fee<0||margin+fee>=100)throw Error('Target margin plus fees must be below 100%.');
    let unit=Math.ceil(costPerOrder/q/(1-(margin+fee)/100)*100-1e-10)/100;
    return {unit,total:unit*q};
  }
  function machineRates(p,s){
    function read(row,k,positive=false,optional=false){
      const raw=row[k];
      if(optional&&(raw===''||raw==null))return 0;
      const v=Number(raw);
      if(raw===''||raw==null||!Number.isFinite(v)||v<0||(positive&&v===0))throw Error('Check '+k+' in your CSVs.');
      return v;
    }
    const fx=p.currency==='CHF'?1:p.currency==='EUR'?read(s,'chf_per_eur',true):NaN;
    const capital=(read(p,'amount_original')+read(p,'delivery_allocation',false,true))*fx;
    const residual=read(p,'residual_value',false,true)*fx;
    if(!Number.isFinite(capital)||residual>capital)throw Error('Check printer currency and residual value.');
    const base=(capital-residual)/read(p,'useful_life_h',true)
      + read(p,'annual_maintenance_chf',false,true)/read(p,'expected_annual_h',true)
      + read(s,'overhead_chf_machine_h');
    const powerKw=p.average_print_kw===''||p.average_print_kw==null?null:read(p,'average_print_kw');
    const tariff=s.electricity_chf_kwh===''||s.electricity_chf_kwh==null?null:read(s,'electricity_chf_kwh');
    return {base,powerKw,tariff};
  }
  function machineRate(p,s){const r=machineRates(p,s);return r.base+(r.powerKw??0)*(r.tariff??0);}
  const api={csv,estimate,cost,quote,machineRate,machineRates};if(typeof module!=='undefined')module.exports=api;else root.PrintIQ=api;
})(globalThis);
