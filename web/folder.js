// The hosted edition uses its private workspace; no local file handles or Drive APIs.
(function(root){
  'use strict';
  let current=null;
  const handle={name:'Private workspace'};
  async function request(options){
    const response=await fetch('./api/workspace',{credentials:'same-origin',cache:'no-store',...options});
    const value=await response.json();
    if(!response.ok)throw Error(value.error||'Could not open private storage.');
    return value;
  }
  async function load(){current=await request();return current.data;}
  async function readOne(_handle,key){
    if(!current)await load();
    return current.data[key];
  }
  async function write(_handle,kind,_prior,next){
    if(!current)await load();
    const payload=JSON.stringify({kind,revision:current.revision,dataset:next});
    current=await request({method:'POST',headers:{'Content-Type':'application/json'},body:payload});
    return current.data[kind];
  }
  root.PrintIQFolder={
    restore:async()=>handle,permission:async()=> 'granted',supported:()=>true,prompt:async()=> 'granted',
    load,readOne,write,syncRevision:n=>{if(current&&Number.isSafeInteger(n))current.revision=n;},revision:()=>current?.revision??null,role:()=>current?.role||null,remember:async()=>{},pick:async()=>handle
  };
})(globalThis);
