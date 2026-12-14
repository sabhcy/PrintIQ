const basic={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const json=(body,status=200)=>Response.json(body,{status,headers:basic});
const fail=(message,status)=>json({error:message},status);
const siteOrigin='https://printiq.example.test';
const tableNames=Object.keys(SEEDS);
const maxSize=800000;
function usable(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function normalize(kind,draft,prior){
  if(!usable(draft)||!Array.isArray(draft.fields)||!Array.isArray(draft.rows)||draft.rows.length>5000)throw Error('Invalid CSV table.');
  const fields=draft.fields.map(x=>typeof x==='string'?x:'');
  if(fields.length>80||fields.some(f=>!f||f.length>100||['__proto__','prototype','constructor'].includes(f))||new Set(fields).size!==fields.length)throw Error('Invalid CSV columns.');
  const base=SEEDS[kind];
  if(!fields.includes(base.key))throw Error('Missing ID column.');
  const headers=draft.headers??fields;
  if(!Array.isArray(headers)||headers.length!==fields.length||headers.some((h,i)=>typeof h!=='string'||h.length>120||PrintIQTables.canonicalHeader(h)!==fields[i]))throw Error('Column names do not match the imported schema.');
  const shape=x=>Object.fromEntries(fields.map(f=>[f,x[f]??'']));
  const rows=draft.rows.map(row=>{
    if(!usable(row)||Object.values(row).some(v=>typeof v!=='string'||v.length>200000))throw Error('Invalid CSV row.');
    return shape(row);
  });
  const raw={fields,headers,rows,key:base.key,name:base.name,origin:draft.origin==='import'?'import':prior.origin==='import'?'import':'edited'};
  const dataset=kind==='jobs'?PrintIQTables.jobsDataset(raw):raw;
  PrintIQTables.validate(kind,dataset);
  if(kind==='jobs'&&!PrintIQTables.sameFrozen(prior,dataset))throw Error('Approved and completed jobs cannot be changed or removed.');
  if(kind==='jobs'&&draft.origin!=='import'&&rows.some(j=>PrintIQTables.frozen(j)&&!prior.rows.some(p=>p.job_id===j.job_id&&PrintIQTables.frozen(p))))throw Error('Approve or complete jobs through the production quote workflow.');
  return dataset;
}
const workspaceId='printiq:shared:v1';
function ownerEmail(env){return (env.PRINTIQ_OWNER_EMAIL||'').trim().toLowerCase();}
function identity(req){
  return {id:req.headers.get('oai-authenticated-user-id'),email:(req.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase()};
}
async function roleFor(env,who){
  if(who.email===ownerEmail(env))return 'owner';
  return (await env.DB.prepare('SELECT role FROM printiq_members WHERE email = ?').bind(who.email).first())?.role||null;
}
async function workspaceRow(env,id){
  return env.DB.prepare('SELECT revision, datasets FROM printiq_workspaces WHERE user_id = ?').bind(id).first();
}
async function readWorkspace(env,who){
  let row=await workspaceRow(env,workspaceId);
  // Read existing owner's data during migration; other visitors cannot see legacy accounts.
  if(!row&&who?.email===ownerEmail(env))row=await workspaceRow(env,who.id);
  if(!row)return {revision:0,data:structuredClone(SEEDS)};
  const saved=JSON.parse(row.datasets);
  const data=Object.fromEntries(tableNames.map(k=>[k,saved[k]??structuredClone(SEEDS[k])]));
  data.jobs=PrintIQTables.jobsDataset(data.jobs);
  return {revision:row.revision,data};
}
async function migrateOwner(env,who){
  await env.DB.prepare('INSERT OR IGNORE INTO printiq_workspaces (user_id, revision, datasets) SELECT ?, revision, datasets FROM printiq_workspaces WHERE user_id = ?').bind(workspaceId,who.id).run();
}
function sameOrigin(req,env){
  return req.headers.get('origin')===(env.PRINTIQ_APP_ORIGIN||siteOrigin)&&req.headers.get('content-type')?.startsWith('application/json');
}
async function members(req,env,who){
  if(who.email!==ownerEmail(env))return fail('Only the workspace owner can manage roles.',403);
  if(req.method==='GET'){
    const result=await env.DB.prepare('SELECT email, role FROM printiq_members ORDER BY email').all();
    return json({members:result.results||[]});
  }
  if(req.method!=='POST')return fail('Method not allowed.',405);
  if(!sameOrigin(req,env))return fail('Only this workspace can manage roles.',403);
  if(Number(req.headers.get('content-length'))>2048)return fail('Invalid member request.',400);
  const body=await req.text();if(body.length>2048)return fail('Invalid member request.',400);
  let input;try{input=JSON.parse(body);}catch{return fail('Invalid member request.',400);}
  const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
  const role=input?.role;
  if(email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email===ownerEmail(env)||!['editor','viewer','remove'].includes(role))return fail('Enter a team member email and an Editor or Viewer role.',400);
  if(role==='remove'){
    await env.DB.prepare('DELETE FROM printiq_members WHERE email = ?').bind(email).run();
  }else{
    // Copy the old workspace before another account can access the shared version.
    await migrateOwner(env,who);
    await env.DB.prepare('INSERT INTO printiq_members (email, role) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET role=excluded.role').bind(email,role).run();
  }
  return json({ok:true});
}
async function api(req,env,url){
  const who=identity(req);
  if(!who.id||!who.email)return fail('Sign in to open this private PrintIQ workspace.',401);
  if(!env.DB||!ownerEmail(env))return fail('Private storage is unavailable. No edits were made.',503);
  try {
    if(url.pathname==='/api/members')return await members(req,env,who);
    const role=await roleFor(env,who);
    if(!role)return fail('The owner hasn’t assigned you a PrintIQ workspace role.',403);
    const quotesRoute=url.pathname==='/api/quotes';
    if(req.method==='GET'){
      const state=await readWorkspace(env,who);
      return quotesRoute?fail('Find saved quotes in Data & Settings → Print Jobs.',405):json({...state,role});
    }
    if(req.method!=='POST')return fail('Method not allowed.',405);
    if(role==='viewer')return fail('Viewers can browse and download CSVs but cannot save edits.',403);
    if(!sameOrigin(req,env))return fail('Only this workspace can submit edits.',403);
    if(Number(req.headers.get('content-length'))>maxSize)return fail('The table is too large.',413);
    const body=await req.text();if(body.length>maxSize)return fail('The table is too large.',413);
    let input;try{input=JSON.parse(body);}catch{return fail('Invalid request.',400);}
    if(!usable(input)||(!quotesRoute&&!tableNames.includes(input.kind))||!Number.isSafeInteger(input.revision)||input.revision<0)return fail('Choose a known table and reload its current revision.',400);
    if(role==='owner')await migrateOwner(env,who);
    const live=await readWorkspace(env,who);
    if(input.revision!==live.revision)return fail('This table changed in another tab. Reload before saving.',409);
    let responseData=null;
    if(quotesRoute){
      try{
        if(input.action==='approve')responseData=approveQuote(live.data,input);
        else throw Error('Choose a known quote operation.');
      }catch(e){return fail(e.message,400);}
    }else{
    const prior=live.data[input.kind];
    let next;
    try{
      next=normalize(input.kind,input.dataset,prior);
      const remaining=new Set(next.rows.map(r=>r[prior.key]));
      for(const row of prior.rows){if(!remaining.has(row[prior.key])){
        const replacingSettings=input.kind==='settings'&&input.dataset.origin==='import'&&next.rows.length===1;
        const guard=replacingSettings?'':PrintIQTables.allowedDelete(input.kind,row,live.data);
        // Replacing a demo catalogue with the user's CSV needn't preserve demo draft references.
        if(guard&&!(input.dataset.origin==='import'&&input.kind!=='jobs'&&prior.origin!=='import'&&live.data.jobs.origin!=='import'))throw Error(guard);
      }}
    }catch(e){return fail(e.message,400);}
    live.data[input.kind]=next;
    }
    const value=JSON.stringify(live.data);
    if(new TextEncoder().encode(value).length>maxSize)return fail('The workspace is over its storage limit. Export a copy before reducing it.',413);
    const result=await env.DB.prepare("INSERT INTO printiq_workspaces (user_id, revision, datasets) SELECT ?,1,? WHERE ? = 'owner' OR EXISTS (SELECT 1 FROM printiq_members WHERE email=? AND role='editor') ON CONFLICT(user_id) DO UPDATE SET revision=revision+1, datasets=excluded.datasets WHERE revision=?")
      .bind(workspaceId,value,role,who.email,live.revision).run();
    if(result.meta?.changes!==1)return fail('This table changed in another tab. Reload before saving.',409);
    return json(quotesRoute?{...responseData,revision:live.revision+1,role}:{revision:live.revision+1,data:live.data,role});
  }catch{return fail('Could not verify storage. Reload before retrying an edit.',503);}
}
async function retireRecipes(req,env){
  // Explicit, owner-approved, idempotent maintenance operation. It modifies only
  // the obsolete top-level recipe table, not jobs, snapshots or other CSV data.
  if(req.method!=='POST')return fail('Not found.',404);
  const secret=env.PRINTIQ_RETIRE_RECIPES_KEY;
  const candidate=req.headers.get('x-printiq-maintenance');
  if(typeof secret!=='string'||secret.length<32||!candidate||candidate.length!==secret.length)return fail('Not found.',404);
  let mismatch=0;for(let i=0;i<secret.length;i++)mismatch|=secret.charCodeAt(i)^candidate.charCodeAt(i);
  if(mismatch)return fail('Not found.',404);
  if(!env.DB)return fail('Workspace is not available.',503);
  try{
    const updated=await env.DB.prepare("UPDATE printiq_workspaces SET datasets=json_remove(datasets, '$.recipes'), revision=revision+1 WHERE json_type(datasets, '$.recipes') IS NOT NULL").run();
    const found=await env.DB.prepare("SELECT COUNT(*) AS pending FROM printiq_workspaces WHERE json_type(datasets, '$.recipes') IS NOT NULL").first();
    return json({removedFrom:updated.meta.changes,remaining:found.pending});
  }catch{return fail('Could not verify recipe retirement.',503);}
}
export default {async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname==='/api/retire-recipes')return retireRecipes(req,env);
  if(req.method==='GET'&&['/quotes.html','/simulator.html','/analytics.html'].includes(url.pathname)){
    const target=url.pathname==='/quotes.html'?'/tables.html?table=jobs':'/';
    return new Response(null,{status:302,headers:{...basic,Location:target}});
  }
  if(url.pathname==='/api/workspace'||url.pathname==='/api/members'||url.pathname==='/api/quotes')return api(req,env,url);
  if(!['GET','HEAD'].includes(req.method))return fail('Method not allowed.',405);
  const item=ASSETS[url.pathname==='/'?'/index.html':url.pathname];
  if(!item||!Object.prototype.hasOwnProperty.call(ASSETS,url.pathname==='/'?'/index.html':url.pathname))return fail('Not found.',404);
  const body=req.method==='HEAD'?null:item.binary?Uint8Array.from(atob(item.data),x=>x.charCodeAt(0)):item.data;
  return new Response(body,{headers:{...basic,'content-type':item.type}});
}};
