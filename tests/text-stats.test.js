import test from 'node:test';
import assert from 'node:assert/strict';
import { characterCount, countTextTokens } from '../text-stats.js';
import { webcrypto } from 'node:crypto';
import { newUuid, writeClipboardText } from '../browser-compat.js';
import { installTextTools } from '../text-tools.js';
import { readdirSync, readFileSync } from 'node:fs';

test('character count includes punctuation, spaces, newlines and astral characters once',()=>{
    assert.equal(characterCount('中 a\n😀 '),6);
    assert.equal(characterCount(''),0);
});

test('UUID prefers the native method with its receiver, then falls back on absence or restriction',()=>{
    let nativeCalls=0;
    const provider={randomUUID(){assert.equal(this,provider);nativeCalls++;return 'native-result';},getRandomValues(){throw new Error('unused');}};
    assert.equal(newUuid(provider),'native-result');assert.equal(nativeCalls,1);
    for(const fill of [0,255]){
        const provider={getRandomValues(bytes){assert.equal(this,provider);assert.equal(bytes.length,16);bytes.fill(fill);return bytes;}};
        const expected=fill?'ffffffff-ffff-4fff-bfff-ffffffffffff':'00000000-0000-4000-8000-000000000000';
        assert.equal(newUuid(provider),expected);
        provider.randomUUID=()=>{throw new Error('restricted');};assert.equal(newUuid(provider),expected);
    }
    const insecure={getRandomValues:bytes=>webcrypto.getRandomValues(bytes)},ids=new Set(Array.from({length:1000},()=>newUuid(insecure)));
    assert.equal(ids.size,1000);for(const id of ids)assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.throws(()=>newUuid({}),/安全随机数/);
});

test('LAN HTTP without randomUUID still installs the complete text toolbar and later event handlers',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const oldCrypto=Object.getOwnPropertyDescriptor(globalThis,'crypto'),oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document'),oldSecure=Object.getOwnPropertyDescriptor(globalThis,'isSecureContext');
    class Node extends EventTarget {
        constructor(){super();this.attributes=new Map();this.children=[];this.value='初始正文';this.style={};}
        setAttribute(k,v){this.attributes.set(k,v);}getAttribute(k){return this.attributes.get(k);}
        append(...nodes){this.children.push(...nodes);}after(node){this.next=node;}remove(){this.removed=true;}focus(){}
    }
    const wrapper=new Node(),input=new Node();input.closest=()=>wrapper;
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:bytes=>webcrypto.getRandomValues(bytes)}});
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>new Node()}});
    Object.defineProperty(globalThis,'isSecureContext',{configurable:true,value:false});
    let tools;
    try{
        tools=installTextTools(input,()=>({}),{key:'http-regression',expand:()=>{}});
        assert.match(input.getAttribute('aria-describedby'),/^spark-stats-[0-9a-f-]{36}$/);
        let bound=false;input.addEventListener('change',()=>{bound=true;});input.dispatchEvent(new Event('change'));assert.equal(bound,true);
        const actions=wrapper.next.children[0];assert.deepEqual(actions.children.map(b=>b.textContent),['放大','清空']);
        input.value='继续编辑';input.dispatchEvent(new Event('input'));assert.ok(input.next.textContent.includes('Token'));
        actions.children[1].dispatchEvent(new Event('click'));assert.equal(input.value,'');
    }finally{
        tools?.dispose();
        for(const [name,descriptor] of [['crypto',oldCrypto],['document',oldDocument],['isSecureContext',oldSecure]])if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
    }
});

function legacyClipboard({result=true,throws=false}={}){
    const events=[],range={preserved:true};let copied;
    const dialog={append(node){events.push('dialog');this.child=node;}};
    const active={isConnected:true,selectionStart:2,selectionEnd:5,selectionDirection:'backward',closest:()=>dialog,focus:()=>events.push('focus-restored'),setSelectionRange:(...args)=>events.push(args)};
    const selection={rangeCount:1,getRangeAt:()=>({cloneRange:()=>range}),removeAllRanges:()=>events.push('ranges-cleared'),addRange:value=>assert.equal(value,range)};
    const doc={body:{append(){throw new Error('inert body must not receive the temporary input');}},activeElement:active,getSelection:()=>selection,
        createElement:()=>({style:{},setAttribute(){},focus(){},select(){},setSelectionRange(){},remove(){events.push('removed');}}),
        execCommand(command){assert.equal(command,'copy');copied=dialog.child.value;if(throws)throw new Error('denied');return result;}};
    return {doc,events,copied:()=>copied};
}

test('secure clipboard stays native; LAN HTTP and denied native clipboard copy full text inside the active dialog',async()=>{
    const text='完整目录\n标题与启用条件 😀\n'.repeat(500);
    const native={async writeText(value){assert.equal(this,native);assert.equal(value,text);}};
    await writeClipboardText(text,{navigator:{clipboard:native},document:{}});
    for(const navigator of [{},{clipboard:{writeText:async()=>{throw new Error('NotAllowedError');}}}]){
        const f=legacyClipboard();await writeClipboardText(text,{navigator,document:f.doc});assert.equal(f.copied(),text);
        assert.equal(f.events[0],'dialog');assert.ok(f.events.includes('removed'));assert.ok(f.events.includes('focus-restored'));assert.ok(f.events.some(e=>Array.isArray(e) && e.join(',')==='2,5,backward'));
    }
});

test('copy failure is explicit and cleans up/restores selection so callers can offer manual copy without a success toast',async()=>{
    for(const options of [{result:false},{throws:true}]){
        const f=legacyClipboard(options);await assert.rejects(writeClipboardText('保留全文',{navigator:{},document:f.doc}));
        assert.ok(f.events.includes('removed'));assert.ok(f.events.includes('focus-restored'));assert.equal(f.copied(),'保留全文');
    }
    await assert.rejects(writeClipboardText('text',{navigator:{},document:{}}),/手动选择文本复制/);
});

test('production UUID and clipboard callers must use the shared compatibility boundary',()=>{
    const root=new URL('../',import.meta.url);
    for(const file of readdirSync(root).filter(name=>name.endsWith('.js') && name!=='browser-compat.js')){
        const source=readFileSync(new URL(file,root),'utf8');
        assert.doesNotMatch(source,/\brandomUUID\s*\(/,file);assert.doesNotMatch(source,/navigator\s*\.\s*clipboard/,file);
    }
});

test('counts reuse native tokenizer and cache by model; an independent Planner uses its own model',async()=>{
    let calls=0,model='generation-a';
    const c={mainApi:'openai',getChatCompletionModel:()=>model,getTokenCountAsync:async()=>{calls++;return 17;},extensionSettings:{spark_planner:{}}};
    assert.equal(await countTextTokens('TEXT',()=>c),17);
    assert.equal(await countTextTokens('TEXT',()=>c),17);assert.equal(calls,1);
    model='generation-b';await countTextTokens('TEXT',()=>c);assert.equal(calls,2);
    c.extensionSettings.spark_planner={channelId:'planner',channels:[{id:'planner',model:'planner-special'}]};
    c.getRequestHeaders=()=>({});const before=globalThis.fetch;
    try {
        globalThis.fetch=async(url,options)=>{
            assert.equal(url,'/api/tokenizers/openai/encode?model=planner-special');assert.equal(JSON.parse(options.body).text,'TEXT');
            return {ok:true,json:async()=>({count:23})};
        };
        assert.equal(await countTextTokens('TEXT',()=>c,'planner'),23);assert.equal(calls,2);
        assert.equal(await countTextTokens('',()=>c,'planner'),0);
        globalThis.fetch=async()=>({ok:false});await assert.rejects(countTextTokens('ERROR',()=>c,'planner'),/unavailable/);
    }finally{globalThis.fetch=before;}
});
