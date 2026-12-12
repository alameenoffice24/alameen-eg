const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const window={getComputedStyle:el=>el.style || {visibility:'visible',opacity:'1'}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../chat/transport.js'),'utf8'),{window,URLSearchParams,Promise});
function bubble(text,role='customer',hidden=false,style){return {innerText:text,textContent:'HIDDEN-SECRET',style,getClientRects:()=>hidden?[]:[{}],closest:()=>null,parentNode:{classList:{contains:k=>role==='customer'&&k==='me'}}};}
test('visible bubbles only; ordered last 40; text capped at 300; no hidden textContent',()=>{
 const items=[bubble('hidden','bot',true),...Array.from({length:45},(_,i)=>bubble(String(i)+'x'.repeat(400),i%2?'bot':'customer'))];
 const out=window.ChatVisibleTranscript({querySelectorAll:()=>items});
 assert.equal(out.length,40);assert.ok(out[0].text.startsWith('5x'));assert.equal(out[0].role,'bot');assert.equal(out.at(-1).role,'customer');assert.ok(out.every(x=>x.text.length===300));assert.doesNotMatch(JSON.stringify(out),/HIDDEN|hidden/);
});
test('CSS invisible and aria-hidden bubbles excluded',()=>{
 const aria=bubble('aria secret');aria.closest=()=>({});
 const out=window.ChatVisibleTranscript({querySelectorAll:()=>[bubble('opacity secret','bot',false,{opacity:'0'}),bubble('visibility secret','bot',false,{visibility:'hidden'}),aria,bubble('shown')]});
 assert.equal(out.length,1);assert.equal(out[0].text,'shown');
});
test('real handoff transport sends transcript unchanged',async()=>{
 const sent=[];window.fetch=async(url,options)=>{sent.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true,id:'hof-test'})}};
 const transport=Object.create(window.Transport.RealHandoffTransport.prototype);transport.visitorId='web-test';transport.base='http://test';transport.proofHeaders=async()=>({});
 await transport.requestHandoff({transcript:[{role:'bot',text:'hello'}]});assert.equal(sent[0].transcript[0].text,'hello');assert.equal(sent[0].visitor_id,'web-test');
});
