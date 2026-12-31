import test from 'node:test';
import assert from 'node:assert/strict';
import { Workflow } from '../workflow.js';
import { Worldbook } from '../worldbook.js';
import { KEY, DEFAULT_PROMPTS } from '../core.js';
import { changedPackIds } from '../packs.js';
import { entryMarkdown, taskPromptsMarkdown, PROMPT_GROUPS, sectionsText } from '../creative-debug.js';

function fixture(mode='auto') {
    let model='base',saves=0,calls=0;
    const config={enabled:true,world:'test',runMode:mode,modelTags:[],prompts:{...DEFAULT_PROMPTS},reasoningLimit:5};
    const skill={id:'target',packId:'off',type:'spark',title:'目标',enabled:false,recommendation:'完整\n条件',body:'BODY',versions:[{id:'base',tagId:null,body:'BODY',recommendation:'完整\n条件',ecotEnabled:true,ecotText:'QUESTION',ecotOutlet:'EcoT'}]};
    const entries=[{content:'BODY',comment:'目标',[KEY]:{owner:KEY,kind:'skill',...skill}}, {content:'QUESTION',[KEY]:{owner:KEY,kind:'ecot',id:'ecot:target',skillId:'target',type:'spark',enabledVersionIds:['base']}},{content:'',[KEY]:{owner:KEY,kind:'discovery'}}];
    const c={mainApi:'openai',getChatCompletionModel:()=>model,characterId:0,chatId:'a',chatMetadata:{},chat:[{is_user:true,mes:'input'}],saveMetadata:async()=>saves++,saveMetadataDebounced:()=>{},saveChat:async()=>{},stopGeneration:()=>{},deactivateSendButtons:()=>{},generateQuietPrompt:async()=>{calls++;throw new Error('Planner must not run');}};
    const world={skills:async()=>structuredClone([skill]),entries:async()=>structuredClone(entries.map(e=>e[KEY].kind==='skill'?{...e,[KEY]:{...e[KEY],versions:skill.versions}}:e)),analysisModules:async()=>[],syncEcot:async()=>{},ensureDiscovery:async()=>{},packState:async()=>({packs:[{id:'on'},{id:'off'}],defaultEnabledPackIds:['on']})};
    const flow=new Workflow(()=>c,()=>config,world);
    return {flow,c,config,world,skill,entries,setModel:x=>model=x,saves:()=>saves,calls:()=>calls};
}

test('combination writes immediately once per actual change and preserves unknown stored IDs',async()=>{
    const f=fixture();await f.flow.loadPackState();
    await f.flow.setEnabledPacks(['on','temporarily-unknown']);assert.equal(f.saves(),1);
    await f.flow.setPackEnabled('off',true,'test');assert.deepEqual(f.flow.store().enabledPackIds,['on','temporarily-unknown','off']);
    await f.flow.setPackEnabled('off',true,'test');assert.equal(f.saves(),2);
    assert.deepEqual(changedPackIds({defaultEnabledPackIds:['a','b']},{},'a',false),['b']);
    const original=f.c.chatMetadata;f.c.chatId='b';f.c.chatMetadata={};await f.flow.setEnabledPacks([]);
    f.c.chatId='a';f.c.chatMetadata=original;assert.deepEqual(f.flow.store().enabledPackIds,['on','temporarily-unknown','off']);
    const restored=new Workflow(()=>({...f.c,chatMetadata:JSON.parse(JSON.stringify(original))}),()=>f.config,f.world);assert.deepEqual(restored.store().enabledPackIds,f.flow.store().enabledPackIds);
});

for(const mode of ['auto','review','manual'])test(`${mode}: trial bypasses Planner, assembles target/ECoT, retries failure and restores untouched arrangement on success`,async()=>{
    const f=fixture(mode),store=f.flow.store();
    store.enabledPackIds=['on'];store.inheritManual=false;store.manualArrangement={world:'test',selected:{reasoning:['old'],spark:[]},discovery:'OLD'};
    store.draft={id:'original',world:'test',chat:f.flow.chatKey(),next:true,selected:{reasoning:['old'],spark:[]},discovery:'OLD',revision:3};
    f.flow.setPolicy('old','required');const before=structuredClone(store);
    await f.flow.startTrial('target');assert.equal(f.calls(),0);assert.equal(store.draft.id,'original');
    await f.flow.intercept([],1,assert.fail,'normal');assert.deepEqual(f.flow.active.selected,{reasoning:[],spark:['target']});
    assert.deepEqual(f.flow.active.entries.filter(e=>e[KEY].kind!=='discovery').map(e=>e.content),['BODY','QUESTION']);
    assert.equal(f.flow.mode(),mode);assert.equal(store.inheritManual,false);assert.deepEqual(store.enabledPackIds,['on']);
    f.flow.finishGeneration(false);assert.ok(f.flow.trial());
    await f.flow.intercept([],1,assert.fail,'normal');f.flow.finishGeneration(true);
    assert.equal(f.flow.trial(),null);assert.equal(f.calls(),0);assert.deepEqual(store,before);
    await f.flow.startTrial('target');f.flow.cancelTrial();assert.deepEqual(store,before);
});

test('trial refuses unmatched version, detects live model change, preserves target for retry',async()=>{
    const f=fixture();f.skill.versions=[{id:'special',tagId:'special',body:'BODY'}];
    await assert.rejects(f.flow.startTrial('target'),/无法试用/);assert.equal(f.flow.trial(),null);
    f.config.modelTags=[{id:'special',name:'S',groups:[['base']]}];await f.flow.startTrial('target');
    f.setModel('other');let aborts=0;await f.flow.intercept([],1,()=>aborts++,'normal');assert.equal(aborts,1);assert.ok(f.flow.trial());assert.deepEqual(f.flow.current().selected.spark,['target']);
});

test('entry copy retains all version drafts, raw whitespace, disabled ECoT and shared fields once',()=>{
    const item={title:'条目',type:'reasoning',versions:[{id:'a',tagId:null,body:'  A\n\nB\n',recommendation:'  条件\n第二行',ecotEnabled:false,ecotText:'  OFF\n'},{id:'b',tagId:'special',body:'SPECIAL',recommendation:'S_REC',ecotEnabled:true,ecotText:'ON'}]};
    const original=structuredClone(item),text=entryMarkdown(item,[{id:'special',name:'专用',groups:[['one','two'],['other']]}]);
    for(const raw of ['  A\n\nB\n','  条件\n第二行','  OFF\n','SPECIAL','S_REC','ON','one AND two OR other'])assert.ok(text.includes(raw),raw);
    assert.ok(text.includes('ECoT（未启用）'));assert.equal(text.split('类型：').length,2);assert.deepEqual(item,original);
    const current=entryMarkdown(item,[],'b');assert.ok(!current.includes('默认版本'));assert.ok(current.includes('SPECIAL'));
});

test('all editable prompt fields copy in UI order using drafts without mutating or filling defaults',()=>{
    const prompts=Object.fromEntries(PROMPT_GROUPS.flatMap(([,keys])=>keys).map(k=>[k,'RAW_'+k+'\n  END\n'])),before=structuredClone(prompts);
    const text=taskPromptsMarkdown(prompts,{task:'UNSAVED\n\nDRAFT'});assert.ok(text.includes('UNSAVED\n\nDRAFT'));assert.ok(!text.includes('RAW_task'));
    let pos=0;for(const k of PROMPT_GROUPS.flatMap(([,keys])=>keys).slice(1)){const next=text.indexOf('RAW_'+k,pos);assert.ok(next>pos);pos=next;}
    assert.deepEqual(prompts,before);assert.equal(taskPromptsMarkdown({}).includes(DEFAULT_PROMPTS.task),false);
});

test('Planner preview shares exact sections, keeps no-default logical candidates and leaves runtime state unchanged',async()=>{
    const f=fixture();f.skill.enabled=true;f.skill.packId='on';f.skill.versions=[{id:'only',tagId:'unknown',body:'PRIVATE',recommendation:'VERSION_REC'}];
    const before=JSON.stringify(f.flow.store());const preview=await f.flow.plannerPreview();
    assert.deepEqual(preview.candidates.spark.map(s=>s.id),['target']);assert.ok(sectionsText(preview.sections).includes('完整\n条件'));assert.ok(!sectionsText(preview.sections).includes('PRIVATE'));
    const material=await f.flow.plannerMaterial();assert.equal(sectionsText(f.flow.materialSections(material,[])),sectionsText(preview.sections));
    f.setModel('different');assert.deepEqual((await f.flow.plannerPreview()).candidates,preview.candidates);
    assert.equal(JSON.stringify(f.flow.store()),before);assert.equal(f.calls(),0);assert.equal(f.saves(),0);
});

test('read-only preview computes pending migration on copies without writes or settings saves',async()=>{
    const f=fixture(),data={entries:{0:{comment:'legacy',content:'BODY',[KEY]:{owner:KEY,kind:'skill',id:'legacy',type:'spark',recommendation:'REC'}}}};
    f.c.loadWorldInfo=async()=>structuredClone(data);f.config.analysisModules=[{id:'m',name:'分析',enabled:true,analysis:'TASK',outputFormat:'FORMAT'}];
    const w=new Worldbook(()=>f.c,()=>f.config);w.mutate=()=>assert.fail('preview must not migrate storage');f.c.saveSettingsDebounced=()=>assert.fail('preview must not save settings');
    const before=structuredClone(data),config=structuredClone(f.config),flow=new Workflow(()=>f.c,()=>f.config,w);
    const preview=await flow.plannerPreview();assert.equal(preview.autonomous,1);assert.ok(sectionsText(preview.sections).includes('TASK'));
    assert.deepEqual(data,before);assert.deepEqual(f.config,config);
    data[KEY]={packVersion:1,packs:[{id:'on',name:'on',categories:[]}],defaultEnabledPackIds:['on'],analysisModules:[{id:'existing',name:'已有',enabled:true,analysis:'EXISTING',outputFormat:'FORMAT'}]};
    data.entries[0][KEY].packId='on';const pending=await w.analysisModules({readOnly:true});assert.ok(pending.some(m=>m.id==='existing'));assert.ok(pending.some(m=>m.id==='m'));
    f.config.analysisModulesMigratedWorld='other';assert.deepEqual((await w.analysisModules({readOnly:true})).map(m=>m.id),['existing']);
});

test('late pack-state load cannot overwrite the new binding, and persisted trial survives refresh without changing ordinary draft',async()=>{
    const f=fixture();let release;f.world.packState=()=>new Promise(r=>release=r);
    const pending=f.flow.loadPackState();f.config.world='new';release({packs:[{id:'old'}]});await assert.rejects(pending,/来源已变化/);assert.equal(f.flow.packState,undefined);
    f.config.world='test';f.world.packState=async()=>null;f.flow.store().draft={id:'original'};
    await f.flow.startTrial('target');const snapshot=JSON.parse(JSON.stringify(f.c.chatMetadata));f.c.chatMetadata=snapshot;
    const restored=new Workflow(()=>f.c,()=>f.config,f.world);assert.equal(restored.current().trial,true);assert.equal(restored.store().draft.id,'original');restored.cancelTrial();assert.equal(restored.store().draft.id,'original');
});
