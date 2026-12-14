import fs from 'node:fs';
import assert from 'node:assert/strict';
import T from '../web/table-data.js';
const schemas=JSON.parse(fs.readFileSync('web/table-samples.json','utf8'));
for(const [kind,table] of Object.entries(schemas)){
 const out=T.prepareImport(T.toCSV(table),'materials',schemas);
 assert.equal(out.kind,kind);
 assert.equal(out.dataset.rows.length,table.rows.length);
 assert.deepEqual(out.dataset.fields,table.fields);
 if(process.argv[2]){
   const actual=fs.readFileSync(process.argv[2]+'/'+table.name,'utf8');
   const checked=T.prepareImport(actual,'materials',schemas);
   const parsed=T.fromCSV(actual);
   assert.equal(checked.kind,kind);
   assert.deepEqual(checked.dataset.fields,parsed.fields);
   assert.deepEqual(checked.dataset.rows,parsed.rows);
   console.log('PASS approved project file:',table.name,checked.dataset.rows.length,'rows');
 }
}
const older={...schemas.materials,fields:schemas.materials.fields.filter(f=>f!=='status')};
let legacy=T.prepareImport(T.toCSV(older),'materials',schemas);
assert.equal(legacy.missingStatus,true);
assert.ok(legacy.dataset.rows.every(r=>r.status===''));
legacy=T.prepareImport(T.toCSV(older),'materials',schemas,{materials:schemas.materials});
assert.equal(legacy.dataset.rows[0].status,'in use');
const excel='sep=;\r\n Material SKU ; Material Type ; Color ; Price per spool ; Currency ; Net weight (g); Availability\r\nTEST;PLA;Gold;9,49; chf ;1000;NEW\r\n';
const excelResult=T.prepareImport(excel,'equipment',schemas);
assert.equal(excelResult.kind,'materials');
assert.equal(excelResult.dataset.rows[0].costing_price_unit,'9.49');
assert.equal(excelResult.dataset.rows[0].status,'new');
const utf16=Buffer.concat([Buffer.from([255,254]),Buffer.from(excel,'utf16le')]);
assert.equal(T.decodeCSV(utf16),excel);
assert.throws(()=>T.prepareImport('material_id,variant\nM1,PLA','materials',schemas),/missing colour.*costing_price_unit/);
assert.throws(()=>T.fromCSV('a,b,c\n1,2'),/Data row 1/);
assert.throws(()=>T.fromCSV('Material SKU,material_id\n1,2'),/duplicate/);
assert.throws(()=>T.decodeCSV(Buffer.from([80,75,3,4])),/Excel workbook/);
console.log('PASS all four schemas, old Materials without Status, Excel separators and encoding, and descriptive validation errors.');
const reordered='Status,Colour,material_id,variant,net_g,currency,costing_price_unit,extra_trace\nnew,Gold,TEST,PLA,1000,CHF,10,retain\n';
const order=T.prepareImport(reordered,'materials',schemas).dataset;
assert.deepEqual(order.headers,reordered.split('\n')[0].split(','));
assert.deepEqual(T.fromCSV(T.toCSV(order)).headers,order.headers);
assert.equal(order.rows[0].extra_trace,'retain');
assert.equal(order.headers.length,8);
console.log('PASS user-supplied CSV header labels, extra columns and source order round-trip without artificial columns.');
