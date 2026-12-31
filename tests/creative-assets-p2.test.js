import test from 'node:test';
import assert from 'node:assert/strict';
import { Workflow } from '../workflow.js';
import { KEY, DEFAULT_PROMPTS } from '../core.js';
import { assembleInjection, injectionText } from '../injection.js';
import { insertionTag } from '../editor.js';
import { Worldbook } from '../worldbook.js';
import { bindMaterialChip, matchesMaterialFilters, selectVisibleMaterials, controlPalette } from '../ui.js';
import { plannerCatalogText, categorizedCatalogText } from '../material-settings.js';
import { webcrypto } from 'node:crypto';

function fixture(mode='auto') {
    let calls=0,model='base',raw='[reasoning skill:001][spark:001,002,003,004]GUIDANCE';
    const config={enabled:true,world:'book',runMode:mode,reasoningLimit:1,timeout:5,prompts:{...DEFAULT_PROMPTS},modelTags:[{id:'special',name:'专用',groups:[['special']]}]};
    const skills=[{id:'r',type:'reasoning',title:'方法',body:'R'},...Array.from({length:5},(_,i)=>({id:`s${i}`,type:'spark',title:`火花${i}`,body:`S${i}`}))].map(s=>({...s,enabled:true,packId:'default',recommendation:'条件'}));
    const entries=skills.map((s,i)=>({uid:i,comment:s.title,content:s.body,disable:true,world:'book',position:4,role:0,order:100,depth:2,[KEY]:{owner:KEY,kind:'skill',id:s.id,type:s.type,packId:'default',enabled:true}}));
    entries.push({uid:6,comment:'指导',content:'OLD_MIRROR',world:'book',position:4,role:0,depth:0,disable:true,[KEY]:{owner:KEY,kind:'discovery',id:'g'}});
    const c={chatId:'a',characterId:0,chat: [{is_user:true,mes:'input'}],chatMetadata:{},mainApi:'openai',getChatCompletionModel:()=>model,
        saveMetadataDebounced:()=>{},saveChat:async()=>{},stopGeneration:()=>{},deactivateSendButtons:()=>{},
        eventTypes:{CHAT_COMPLETION_SETTINGS_READY:'ready'},eventSource:{makeLast:()=>{},removeListener:()=>{}},generateQuietPrompt:async()=>{calls++;return raw;}};
    const state={packs:[{id:'default',name:'包',categories:['未分类']}],defaultEnabledPackIds:['default']};
    const world={packState:async()=>structuredClone(state),skills:async()=>structuredClone(skills),entries:async()=>structuredClone(entries),ensureDiscovery:async()=>{},syncEcot:async()=>{},analysisModules:async()=>[]};
    const flow=new Workflow(()=>c,()=>config,world);
    const intercept=async(type='normal')=>{let aborted=false;await flow.intercept([],1,()=>{aborted=true;},type);return aborted;};
    const lore=()=>{const l={chatLore:[]};flow.lore(l);return l.chatLore;};
    return {flow,c,config,skills,entries,world,state,intercept,lore,calls:()=>calls,model:v=>{model=v;},raw:v=>{raw=v;}};
}

test('manual drafting, turn IDs, policies, execution capture and Planner work without randomUUID',async()=>{
    const original=Object.getOwnPropertyDescriptor(globalThis,'crypto');
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:bytes=>webcrypto.getRandomValues(bytes)}});
    try{
        const f=fixture('manual');f.flow.editDraft({selected:{reasoning:['r'],spark:['s0']},discovery:'HTTP 手写指导'});await f.flow.apply();
        assert.equal(await f.intercept(),false);f.flow.captureGeneration();f.flow.finishGeneration(true);
        for(const id of [f.flow.current().id,f.c.chat[0].extra[KEY],f.flow.store().history[0].id])assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.equal(f.flow.store().manualArrangement.discovery,'HTTP 手写指导');assert.equal(f.calls(),0);
        f.config.runMode='auto';delete f.flow.store().runMode;f.flow.setPolicy('s0','required');await f.flow.plan();assert.equal(f.calls(),1);assert.ok(f.flow.current().selected.spark.includes('s0'));
    }finally{Object.defineProperty(globalThis,'crypto',original);}
});

test('required/excluded are deterministic, frozen per request, and required materials do not consume autonomous caps',async()=>{
    const f=fixture();f.flow.setPolicy('s0','required');f.flow.setPolicy('s4','excluded');
    const material=await f.flow.plannerMaterial({modelId:'base'},f.config.modelTags);
    assert.deepEqual(material.catalog.spark.map(s=>s.id),['s1','s2','s3']);
    assert.ok(f.flow.requiredNote(material.required).includes('火花0'));assert.ok(!f.flow.requiredNote(material.required).includes('S0'));
    await f.intercept();assert.deepEqual(f.flow.current().selected.spark,['s1','s2','s3','s0']);
    assert.deepEqual(f.flow.current().original.selected.spark,['s1','s2','s3']);assert.ok(!f.flow.current().selected.spark.includes('s4'));
    assert.ok(f.skills.every(s=>s.enabled));f.flow.captureGeneration();f.flow.finishGeneration(false);
    assert.equal(f.flow.policies().s0,'required');await f.intercept('regenerate');assert.equal(f.calls(),1);
    f.flow.captureGeneration();f.flow.finishGeneration(true);assert.deepEqual(f.flow.policies(),{});
});

test('invalid required material fails before Planner, while policies survive review/replanning and stay per chat/world',async()=>{
    const f=fixture();f.flow.setPolicy('missing','required');await assert.rejects(f.flow.plan(),/必选条目不可用/);assert.equal(f.calls(),0);
    f.flow.clearPolicies();f.flow.setPolicy('s0','excluded');await f.flow.plan({apply:false});await f.flow.plan({apply:false});assert.equal(f.flow.policies().s0,'excluded');
    f.c.chatId='b';assert.deepEqual(f.flow.policies(),{});f.c.chatId='a';f.config.world='other';assert.deepEqual(f.flow.policies(),{});
});

test('only request boundary records actual bodies; later edits/deletion cannot alter history, and native retries create independent records',async()=>{
    const f=fixture();await f.intercept();assert.equal(f.flow.store().history[0].generation,undefined);
    const preview=await f.flow.previewInjection(), provided=f.lore();
    f.flow.captureGeneration({model:'actual-model'});const record=f.flow.store().history[0],before=structuredClone(record.generation);
    assert.deepEqual(before.items.map(i=>i.content),provided.map(e=>e.content));assert.deepEqual(preview.items.map(i=>i.content),provided.map(e=>e.content));
    assert.equal(before.model.modelId,'actual-model');assert.equal(before.items[0].entry.depth,2);
    f.entries[0].content='EDITED';f.entries.splice(1,1);f.flow.editDraft({discovery:'NEW_GUIDANCE'});
    assert.deepEqual(record.generation,before);f.flow.finishGeneration(true);assert.equal(record.generation.status,'succeeded');
    assert.equal(f.flow.current().consumed,false);await assert.rejects(f.flow.apply(),/不可用/);await f.flow.apply();await f.intercept('regenerate');f.flow.captureGeneration();f.flow.finishGeneration(false);
    assert.equal(f.flow.store().history.length,2);assert.equal(record.generation.items[0].content,'R');
});

test('snapshot reuse survives deleted assets, preserves insertion/version/body, and never writes to material storage',async()=>{
    const f=fixture();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);const source=f.flow.store().history[0],before=structuredClone(source);
    f.entries.splice(0);let writes=0;f.world.ensureDiscovery=async()=>{writes++;};f.world.syncEcot=async()=>{writes++;};
    await f.flow.reuse(source.id,'snapshot');await f.flow.apply();await f.intercept('regenerate');
    assert.deepEqual(f.lore().map(e=>e.content),source.generation.items.map(i=>i.content));assert.equal(writes,0);assert.deepEqual(source,before);
    assert.equal(f.calls(),1);assert.equal(f.lore()[0].depth,2);
    f.flow.finishGeneration(true);f.flow.editDraft({discovery:'EDITED_GUIDANCE'});await f.flow.apply();await f.intercept('regenerate');assert.ok(f.lore().some(e=>e.content==='EDITED_GUIDANCE'));
});

test('latest reuse resolves current body/model version and reports deleted IDs without replacing selection',async()=>{
    const f=fixture();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);const source=f.flow.store().history[0];
    f.entries[0][KEY].versions=[{id:'default',tagId:null,body:'R'},{id:'special-v',tagId:'special',body:'SPECIAL'}];f.model('special');
    await f.flow.reuse(source.id);await f.flow.apply();await f.intercept('regenerate');assert.equal(f.lore()[0].content,'SPECIAL');f.flow.finishGeneration(true);
    f.entries.splice(0,1);const plan=await f.flow.reuse(source.id);assert.ok(plan.selected.reasoning.includes('r'));assert.ok(plan.reuseWarnings.some(s=>s.id==='r'));
    assert.equal(f.calls(),1);
});

test('preview excludes tag-external text and uses frozen snapshot after live assets change',async()=>{
    const f=fixture('manual');f.flow.editDraft({selected:{reasoning:['r'],spark:[]},discovery:'DELIVERED'});
    const a=await f.flow.previewInjection();assert.ok(injectionText(a).includes('DELIVERED'));assert.ok(!injectionText(a).includes('OLD_MIRROR'));
    f.flow.editDraft({discovery:'UPDATED'});const b=await f.flow.previewInjection();assert.ok(injectionText(b).includes('UPDATED'));assert.ok(!injectionText(b).includes('DELIVERED'));
    assert.equal(b.tokens.total,b.tokens.reasoning+b.tokens.spark+b.tokens.guidance);assert.ok(b.tokens.estimated);
    assert.deepEqual(assembleInjection({...f.flow.current(),entries:f.entries},f.state).items.map(i=>i.content),b.items.map(i=>i.content));
});

test('body generation reuses planning; explicit replan calls Planner before non-destructive generation',async()=>{
    const f=fixture();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);
    f.c.generate=async type=>{assert.equal(type,'normal');return f.intercept(type);};
    await f.flow.generateWithPlan();assert.equal(f.calls(),1);f.flow.captureGeneration();f.flow.finishGeneration(true);
    await f.flow.generateWithPlan({replan:true});assert.equal(f.calls(),2);assert.equal(f.c.chat.length,1);
});

test('restart without planning cache replans before swipe; failure restores the entire reply and candidates',async()=>{
    const f=fixture();const reply={is_user:false,mes:'existing',swipe_id:0,swipes:['existing','other'],extra:{custom:'keep'}};
    f.c.chat.push(reply);const before=structuredClone(reply);
    f.c.generate=async type=>{
        assert.equal(type,'swipe');assert.equal(f.calls(),1);assert.equal(f.c.chat.length,2);
        assert.equal(reply.mes,'existing');assert.deepEqual(reply.swipes,before.swipes);
        assert.equal(await f.intercept(type),false);f.flow.captureGeneration();reply.mes='partial';throw new Error('mock failure');
    };
    await assert.rejects(f.flow.generateWithPlan({replan:true}),/mock failure/);
    assert.deepEqual(reply,before);assert.equal(f.c.chat.length,2);
});

test('successful swipe appends a candidate; cancellation and chat switches retain original reply',async()=>{
    for(const outcome of ['success','cancel','switch']) {
        const f=fixture();await f.flow.plan();
        const reply={is_user:false,mes:'old',swipe_id:0,swipes:['old'],extra:{x:1}};f.c.chat.push(reply);const before=structuredClone(reply);
        f.c.generate=async type=>{
            assert.equal(type,'swipe');await f.intercept(type);f.flow.captureGeneration();
            if(outcome==='success'){reply.swipes.push('new');reply.mes='new';f.flow.finishGeneration(true);await f.flow.settleReply(true);}
            else {
                reply.mes='partial';f.flow.cancel({stop:false});
                if(outcome==='switch'){f.c.chatId='other';f.c.chat=[{is_user:true,mes:'other chat'}];f.c.chatMetadata={};}
                await f.flow.settleReply(false);
            }
        };
        await f.flow.generateWithPlan();
        if(outcome==='success'){assert.deepEqual(reply.swipes,['old','new']);assert.equal(reply.mes,'new');}
        else assert.deepEqual(reply,before);
        if(outcome==='switch')assert.deepEqual(f.c.chat,[{is_user:true,mes:'other chat'}]);
    }
});

test('planning failure or changed target never launches body generation or removes existing reply',async()=>{
    for(const outcome of ['failure','changed']) {
        const f=fixture(),reply={is_user:false,mes:'keep',swipes:['keep'],swipe_id:0};f.c.chat.push(reply);
        let generations=0;f.c.generate=async()=>{generations++;};
        f.c.generateQuietPrompt=async()=>{if(outcome==='failure')throw new Error('planner failed');reply.mes='user edit';return '[reasoning skill:][spark:]';};
        await assert.rejects(f.flow.generateWithPlan({replan:true}));assert.equal(generations,0);assert.equal(f.c.chat.length,2);
        assert.equal(reply.mes,outcome==='failure'?'keep':'user edit');
    }
    const f=fixture();f.c.chat.push({is_user:false,mes:'one'},{is_user:false,mes:'two'});
    await assert.rejects(f.flow.generateWithPlan({replan:true}),/目标回复不唯一/);assert.equal(f.calls(),0);
});

test('manual mode, guidance and deselection survive reload; invalid references are pruned on next turn',async()=>{
    const f=fixture();f.flow.setMode('manual');f.flow.editDraft({selected:{reasoning:['r'],spark:['s0']},discovery:'handwritten'});
    await f.flow.apply();await f.intercept();const snapshot=structuredClone(f.flow.active);
    f.flow.editDraft({selected:{reasoning:['r'],spark:[]}});
    assert.deepEqual(f.flow.active,snapshot);assert.ok(f.skills.every(s=>s.enabled));
    f.flow.finishGeneration(true);f.flow.setMode('auto');assert.equal(f.flow.store().manualArrangement.discovery,'handwritten');f.flow.setMode('manual');
    assert.deepEqual(f.flow.current().selected,{reasoning:['r'],spark:[]});await f.flow.apply();await f.intercept();f.flow.finishGeneration(true);
    f.c.chat.push({is_user:true,mes:'next'});f.skills[0].enabled=false;f.entries[0][KEY].enabled=false;
    const reloaded=new Workflow(()=>f.c,()=>f.config,f.world);
    assert.equal(reloaded.mode(),'manual');let aborted=false;await reloaded.intercept([],1,()=>{aborted=true;},'normal');
    assert.equal(aborted,false);assert.deepEqual(reloaded.current().selected,{reasoning:[],spark:[]});assert.equal(reloaded.current().discovery,'handwritten');assert.equal(f.calls(),0);
    f.c.chatMetadata={};assert.equal(reloaded.mode(),'auto');assert.equal(reloaded.store().manualArrangement,undefined);
});

test('old manual drafts migrate without resetting assets; invalid next-round selections do not abort generation',async()=>{
    const f=fixture('manual');f.flow.editDraft({selected:{reasoning:['r'],spark:['s0']},discovery:'old manual'});await f.flow.apply();
    delete f.flow.store().manualArrangement;f.flow.recoverInterrupted();assert.equal(f.flow.store().manualArrangement.discovery,'old manual');
    f.skills[0].enabled=false;f.entries[0][KEY].enabled=false;
    assert.equal(await f.intercept(),false);assert.deepEqual(f.flow.current().selected,{reasoning:[],spark:['s0']});assert.equal(f.calls(),0);
    assert.deepEqual(f.flow.store().manualArrangement.selected,{reasoning:[],spark:['s0']});
});

test('new input during planning is preserved by launch validation; host target changes abort before assembly',async()=>{
    const f=fixture();let calls=0;f.c.generate=async()=>{calls++;};
    await assert.rejects(f.flow.generateWithPlan({replan:true,validateTarget:()=>{throw new Error('new input');}}),/new input/);
    assert.equal(calls,0);assert.ok(f.flow.current());
    const reply={is_user:false,mes:'old'};f.c.chat.push(reply);
    f.c.generate=async type=>{f.c.chatId='different';f.c.chatMetadata={};assert.equal(await f.intercept(type),true);await f.flow.settleReply(false);};
    await f.flow.generateWithPlan();assert.equal(reply.mes,'old');assert.equal(reply.swipes,undefined);
});

test('retention only trims on insertion; cancellation is recorded and newer in-flight policies survive earlier success',async()=>{
    const f=fixture();f.config.historyLimit=2;f.flow.setPolicy('r','required');await f.intercept();f.flow.captureGeneration();f.flow.setPolicy('s0','excluded');f.flow.finishGeneration(true);
    assert.equal(f.flow.policies().s0,'excluded');await f.intercept('regenerate');f.flow.captureGeneration();f.flow.cancel({stop:false});assert.equal(f.flow.store().history[0].generation.status,'cancelled');
    await f.flow.plan();assert.equal(f.flow.store().history.length,2);
});

test('cost and injection previews do not create a draft or suppress the first automatic Planner call',async()=>{
    const f=fixture();await f.flow.previewInjection();await f.flow.plannerPreview();assert.equal(f.flow.current(),null);assert.equal(f.flow.store().draft,undefined);
    await f.intercept();assert.equal(f.calls(),1);
});

test('explicit deselection overrides old required selection; excluded materials remain forbidden',async()=>{
    const f=fixture();f.flow.setPolicy('r','required');f.flow.setPolicy('s4','excluded');await f.flow.plan({apply:false});
    f.flow.setPolicy('r','auto');f.flow.editDraft({selected:{reasoning:[],spark:[]}});await f.flow.apply();assert.deepEqual(f.flow.current().selected,{reasoning:[],spark:[]});
    await f.intercept('regenerate');f.flow.captureGeneration();f.flow.finishGeneration(true);
    f.flow.editDraft({selected:{reasoning:[],spark:[]}});await f.flow.apply();assert.deepEqual(f.flow.current().selected,{reasoning:[],spark:[]});
});

test('three-state policy immediately adjusts the current draft and preserves library enable flags',async()=>{
    const f=fixture();await f.flow.plan();
    f.flow.setTurnPolicy('s4','required','spark');assert.ok(f.flow.current().selected.spark.includes('s4'));
    await f.flow.apply();assert.ok(f.flow.current().selected.spark.includes('s4'));
    f.flow.setTurnPolicy('s4','excluded','spark');assert.ok(!f.flow.current().selected.spark.includes('s4'));
    await f.flow.apply();assert.ok(!f.flow.current().selected.spark.includes('s4'));
    assert.ok(f.skills.every(s=>s.enabled));assert.equal(f.flow.policies().s4,'excluded');
    f.flow.setTurnPolicy('r','required','reasoning');f.flow.setTurnPolicy('r','auto','reasoning');
    f.flow.editDraft({selected:{reasoning:[],spark:[]}});await f.flow.apply();assert.deepEqual(f.flow.current().selected,{reasoning:[],spark:[]});
});

test('historical snapshot policy may remove or restore included items but cannot add absent materials',async()=>{
    const f=fixture();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);
    const record=f.flow.store().history[0],before=structuredClone(record);await f.flow.reuse(record.id,'snapshot');
    f.flow.setTurnPolicy('r','excluded','reasoning');await f.flow.apply();assert.ok(!(await f.flow.previewInjection()).items.some(i=>i.id==='r'));
    f.flow.setTurnPolicy('r','required','reasoning');await f.flow.apply();assert.ok((await f.flow.previewInjection()).items.some(i=>i.id==='r'));
    assert.throws(()=>f.flow.setTurnPolicy('s4','required','spark'),/历史快照不包含/);assert.equal(f.flow.policies().s4,undefined);
    assert.deepEqual(record,before);
});

test('historically empty guidance retains its insertion template for later editing and snapshot selection cannot introduce absent materials',async()=>{
    const f=fixture('manual');f.flow.editDraft({selected:{reasoning:['r'],spark:[]},discovery:''});await f.flow.apply();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);
    const source=f.flow.store().history[0];assert.ok(!source.generation.items.some(i=>i.kind==='discovery'));
    await f.flow.reuse(source.id,'snapshot');f.flow.editDraft({discovery:'ADDED'});await f.flow.apply();await f.intercept('regenerate');assert.ok(f.lore().some(e=>e.content==='ADDED'));f.flow.finishGeneration(true);
    f.flow.editDraft({selected:{reasoning:['r'],spark:['s1']}});await assert.rejects(f.flow.apply(),/历史快照不包含新增选择/);
});

test('late historical restore cannot overwrite a draft in another chat',async()=>{
    const f=fixture();await f.intercept();f.flow.captureGeneration();f.flow.finishGeneration(true);const id=f.flow.store().history[0].id;
    let finish;f.world.entries=()=>new Promise(r=>{finish=r;});const reuse=f.flow.reuse(id);
    while(!finish)await new Promise(r=>setImmediate(r));f.c.chatId='b';f.c.chatMetadata={};f.flow.editDraft({discovery:'B'});finish([]);
    await assert.rejects(reuse,/聊天、绑定或草稿已变化/);assert.equal(f.flow.current().discovery,'B');
});

test('placement badges distinguish missing configuration from explicit depth zero',()=>{
    assert.equal(insertionTag(), '');assert.equal(insertionTag({}), '');
    assert.equal(insertionTag({position:4,role:0,depth:0}),'sysD0');
    assert.equal(insertionTag({position:4,role:1,depth:1}),'userD1');
    assert.equal(insertionTag({position:0}),'↑Char');assert.equal(insertionTag({position:99}),'');
});

test('chip click only reads; only its independent remove button deselects; gestures never also remove',t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const button=new EventTarget(),page=new EventTarget();button.closest=()=>page;
    const remove=new EventTarget();let removed=0,edited=0,viewed=0;const dispose=bindMaterialChip(button,remove,{view:()=>viewed++,edit:()=>edited++,deselect:()=>removed++});
    const fire=(type,props={})=>{const event=new Event(type,{cancelable:true});Object.assign(event,{isPrimary:true,button:0,clientX:0,clientY:0,...props});button.dispatchEvent(event);};
    fire('pointerdown',{pointerType:'mouse'});fire('pointerup');fire('click');assert.equal(viewed,1);assert.equal(removed,0);
    fire('contextmenu');fire('click');assert.equal(edited,1);assert.equal(viewed,1);assert.equal(removed,0);
    fire('pointerdown',{pointerType:'touch'});t.mock.timers.tick(551);fire('pointerup');fire('click');assert.equal(edited,2);assert.equal(viewed,1);assert.equal(removed,0);
    fire('pointerdown',{pointerType:'touch'});page.dispatchEvent(new Event('scroll'));t.mock.timers.tick(551);fire('pointerup');fire('click');assert.equal(edited,2);assert.equal(viewed,1);
    fire('pointerdown',{pointerType:'touch'});fire('pointermove',{clientY:30});t.mock.timers.tick(551);fire('pointerup');fire('click');assert.equal(viewed,1);assert.equal(removed,0);
    remove.dispatchEvent(new Event('click'));assert.equal(removed,1);
    fire('pointerdown',{pointerType:'mouse'});fire('pointerup');fire('click');assert.equal(viewed,2);assert.equal(removed,1);dispose();
});

test('pack/type/position/search filtering and visible bulk selection preserve hidden choices and configuration',()=>{
    const selected={reasoning:['hidden-r'],spark:['hidden-s','visible-s']},before=structuredClone(selected);
    const config={enabledPackIds:['one','two'],selectionPolicy:{'hidden-s':'required'}},original=structuredClone(config),packIds=new Set(['one','two']);
    const items=[{id:'new-r',type:'reasoning',position:'4',packId:'one',search:'match method'},{id:'visible-s',type:'spark',position:'4',packId:'two',search:'match spark'},{id:'hidden-s',type:'spark',position:'0',packId:'three',search:'other'},{id:'unavailable',type:'spark',position:'4',packId:'two',search:'match disabled',unavailable:true}];
    const visible=items.filter(item=>matchesMaterialFilters(item,{query:'match',position:'4',packIds}));
    assert.deepEqual(visible.map(i=>i.id),['new-r','visible-s','unavailable']);
    assert.deepEqual(selectVisibleMaterials(selected,visible,true),{reasoning:['hidden-r','new-r'],spark:['hidden-s','visible-s']});
    assert.deepEqual(selectVisibleMaterials(selected,visible,false),{reasoning:['hidden-r'],spark:['hidden-s']});
    assert.deepEqual(items.filter(item=>matchesMaterialFilters(item,{packIds:new Set(['two']),type:'spark'})).map(i=>i.id),['visible-s','unavailable']);
    assert.equal(items.filter(item=>matchesMaterialFilters(item,{packIds:new Set()})).length,0);
    assert.equal(items.filter(item=>matchesMaterialFilters(item)).length,4);
    assert.deepEqual(selected,before);assert.deepEqual(config,original);assert.deepEqual([...packIds],['one','two']);
});

test('flat Planner copy uses real filtered numbering/order and retains full conditions without bodies or group hierarchy',async()=>{
    const f=fixture();f.flow.setPolicy('s1','required');f.flow.setPolicy('s3','excluded');f.skills[5].enabled=false;
    f.skills[1].recommendation='完整条件\n第二行'.repeat(100);const before=structuredClone(f.c.chatMetadata);
    const material=await f.flow.plannerMaterial({modelId:'base'},f.config.modelTags),text=plannerCatalogText(material);
    assert.deepEqual(material.catalog.spark.map(s=>s.id),['s0','s2']);
    assert.ok(text.includes('001. 火花0'));assert.ok(text.includes('002. 火花2'));assert.ok(text.includes(f.skills[1].recommendation));
    assert.ok(!text.includes('火花1'));assert.ok(!text.includes('火花3'));assert.ok(!text.includes('火花4'));
    assert.deepEqual(text.match(/^## .+$/gm),['## Reasoning Skill','## Spark']);assert.ok(!text.includes('###'));assert.ok(!text.includes('S0'));assert.ok(!text.includes('packId'));
    assert.deepEqual(f.c.chatMetadata,before);assert.equal(f.calls(),0);
    const grouped=categorizedCatalogText(f.skills,f.state.packs);assert.ok(grouped.includes('## 包'));assert.ok(grouped.includes('### Spark'));assert.ok(grouped.includes('#### 未分类'));
    f.skills[1].versions=[{id:'special-only',tagId:'special',body:'PRIVATE_VERSION_BODY',recommendation:'仅当前适配版本的完整条件'}];
    f.state.packs.push({id:'off',name:'未启用包',categories:[]});f.skills.push({id:'off-skill',type:'spark',title:'不应导出',body:'PRIVATE_PACK_BODY',enabled:true,packId:'off'});
    const base=await f.flow.plannerMaterial({modelId:'base'},f.config.modelTags);assert.deepEqual(base.catalog.spark.map(s=>s.id),['s0','s2']);
    const special=await f.flow.plannerMaterial({modelId:'special'},f.config.modelTags),adapted=plannerCatalogText(special);
    assert.deepEqual(special.catalog.spark.map(s=>s.id),['s0','s2']);assert.ok(adapted.includes(f.skills[1].recommendation));assert.equal(adapted,plannerCatalogText(base));assert.ok(!adapted.includes('PRIVATE_'));assert.ok(!adapted.includes('不应导出'));
});

test('checkbox palette removes translucent fill and picks contrasting ink for dark and light theme accents',()=>{
    assert.deepEqual(controlPalette('rgba(20, 40, 70, 0.5)'),{fill:'rgb(20 40 70)',ink:'#fff'});
    assert.deepEqual(controlPalette('rgb(230, 210, 170)'),{fill:'rgb(230 210 170)',ink:'#000'});
    assert.equal(controlPalette('color(srgb 0.1 0.2 0.3)').ink,'#fff');
});

test('bulk move and placement preserve stable identity, content, conditions, versions and unrelated native fields',async()=>{
    const meta={owner:KEY,kind:'skill',id:'stable',type:'spark',packId:'one',category:'old',recommendation:'condition',enabled:false,versions:[{id:'v',tagId:null,body:'body',recommendation:'condition'}]};
    const entry={uid:7,comment:'title',content:'body',disable:true,order:89,probability:75,position:4,depth:2,role:0,unknown:'keep',[KEY]:structuredClone(meta)};
    const data={entries:{7:entry},[KEY]:{packs:[{id:'one',categories:['old']},{id:'two',categories:[]}]}};
    const world=new Worldbook(()=>({}),()=>({world:'book'}));world.api=async()=>({});world.mutate=async fn=>fn(data);
    const result=await world.batchSkills(['stable','missing'],{packId:'two',category:'new'});
    assert.equal(result.success,1);assert.equal(result.failures.length,1);
    assert.deepEqual(entry[KEY],{...meta,packId:'two',category:'new'});assert.equal(entry.content,'body');assert.equal(entry.unknown,'keep');
    await world.batchSkills(['stable'],{native:{position:4,role:1,depth:3,outletName:''}});
    assert.equal(entry.depth,3);assert.equal(entry.role,1);assert.equal(entry.order,89);assert.equal(entry.probability,75);assert.equal(entry[KEY].enabled,false);
});
