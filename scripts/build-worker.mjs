import fs from 'node:fs';
const assetTypes={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',json:'application/json; charset=utf-8',csv:'text/csv; charset=utf-8',txt:'text/plain; charset=utf-8',ttf:'font/ttf'};
const assets={};
for(const f of fs.readdirSync('web')){
  const ext=f.split('.').pop();if(!assetTypes[ext])throw Error('Unexpected asset: '+f);
  const binary=ext==='ttf';assets['/'+f]={type:assetTypes[ext],binary,data:fs.readFileSync('web/'+f,binary?'base64':'utf8')};
}
let shared=fs.readFileSync('web/table-data.js','utf8').replace("if(typeof module!=='undefined')module.exports=api;else root.PrintIQTables=api;","root.PrintIQTables=api;");
const calculator=fs.readFileSync('web/calc.js','utf8').replace("if(typeof module!=='undefined')module.exports=api;else root.PrintIQ=api;","root.PrintIQ=api;");
const source=shared+'\n'+calculator+'\n'+fs.readFileSync('worker/quotes.mjs','utf8')+'\nconst ASSETS='+JSON.stringify(assets)+';\nconst SEEDS='+assets['/table-samples.json'].data+';\n'+fs.readFileSync('worker/server.mjs','utf8');
fs.writeFileSync('dist/server/index.js',source);
