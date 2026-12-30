// Run only against the dedicated disposable host; all model requests use a local provider.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
const url=process.env.ST_TEST_URL || 'http://127.0.0.1:8063';
assert.match(url,/^http:\/\/127\.0\.0\.1:806[23]$/);
const label=process.env.ST_TEST_LABEL || '1.19.1';assert.match(label,/^[\w.-]+$/);
const out=`test-results/creation-workflow/${label}`;await mkdir(out,{recursive:true});
for(const file of ['failure.json','failure.png'])await rm(`${out}/${file}`,{force:true});
const calls=[],errors=[],checks=[],timings=[];let writes=0;
const api=createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;const data=JSON.parse(raw),planner=JSON.stringify(data.messages).includes('Reasoning Skill 选择');calls.push({planner,data});res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{role:'assistant',content:planner?'[reasoning skill:001][spark:001,002]<guidance>LOCAL_GUIDANCE</guidance>':'LOCAL_STORY'},finish_reason:'stop'}]}));});
await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve));const endpoint=`http://127.0.0.1:${api.address().port}/v1`;
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.stack));
page.on('request',r=>{if(r.url().endsWith('/api/worldinfo/edit'))writes++;});
const panel=page.locator('#spark-planner'),modal=()=>page.locator('.spark-editor-dialog[open]').last(),field=key=>modal().locator(`[data-field=${key}]`);
const check=message=>{checks.push(message);console.log(message);};
async function save(){const id=await modal().getAttribute('data-id');await modal().locator('.popup-button-ok').click();await page.locator(`dialog[data-id="${id}"]`).waitFor({state:'detached'});}
async function back(){const id=await modal().getAttribute('data-id');await modal().locator('.popup-button-cancel').click();await page.locator(`dialog[data-id="${id}"]`).waitFor({state:'detached'});}
async function picker(){await panel.locator('[data-adjust-selection]').click();await modal().locator('[data-choices]').waitFor();}
async function group(name){const g=modal().locator(`[data-choice-category="${name}"]`);if(!await g.evaluate(n=>n.open))await g.locator(':scope > summary').click();return g;}
async function apply(){await panel.locator('[data-action=apply]').click();await page.waitForFunction(()=>SillyTavern.getContext().chatMetadata.spark_planner.draft?.applied===true);}
async function generate(type='normal',text='CREATION_INPUT'){await page.evaluate(async({type,text})=>{document.querySelector('#send_textarea').value=type==='normal'?text:'';await SillyTavern.getContext().generate(type);},{type,text});await page.waitForFunction(()=>!document.body.dataset.generating);}
const prompt=()=>calls.at(-1).data.messages.map(m=>m.content).join('\n');
const occurrences=text=>prompt().split(text).length-1;
async function geometry(){return modal().evaluate(n=>{const r=n.getBoundingClientRect(),h=n.querySelector('.spark-page-navigation').getBoundingClientRect(),f=n.querySelector('.popup-controls').getBoundingClientRect();return {overflow:n.scrollWidth>n.clientWidth+2,head:h.top>=r.top-1 && h.bottom<=r.bottom+1,footer:f.top>=r.top && f.bottom<=r.bottom+1};});}
try{
    await page.goto(url);await page.waitForFunction(()=>(window.sparkPlannerIntercept && SillyTavern.getContext().characters.length) || document.querySelector('dialog[open] .onboarding'));
    if(await page.locator('dialog[open] .onboarding').count())await page.locator('dialog[open] .popup-button-ok').click();
    await page.waitForFunction(()=>window.sparkPlannerIntercept && SillyTavern.getContext().characters.length);
    await page.waitForFunction(()=>!document.querySelector('#preloader') || getComputedStyle(document.querySelector('#preloader')).display==='none');
    await page.evaluate(async endpoint=>{
        let c=SillyTavern.getContext();await c.selectCharacterById(0);$('#main_api').val('openai').trigger('change');c=SillyTavern.getContext();
        Object.assign(c.chatCompletionSettings,{chat_completion_source:'custom',custom_url:endpoint,custom_model:'default-model',stream_openai:false,openai_max_tokens:1024});(await import('/script.js')).setOnlineStatus('local-fixture');
        c.chatCompletionSettings.prompts.find(p=>p.identifier==='main').content='PRESET <eco>{{outlet::EcoT}}</eco> <other>{{outlet::Other}}</other>';
        const {DEFAULT_PROMPTS}=await import('/scripts/extensions/third-party/spark-planner/core.js'),s=c.extensionSettings.spark_planner;
        Object.assign(s,{enabled:true,world:'Creation-Workflow-Fixture',discoveryId:'',runMode:'manual',channelId:'',channels:[],maxTokens:2048,timeout:15,prompts:{...DEFAULT_PROMPTS},modelTags:[{id:'flash',name:'Flash',groups:[['flash']],priority:0}]});
        const {Worldbook}=await import('/scripts/extensions/third-party/spark-planner/worldbook.js'),w=window.__creationWorld=new Worldbook(()=>SillyTavern.getContext(),()=>s);
        await c.saveWorldInfo(s.world,{entries:{}},true);await c.updateWorldInfoList();await w.ensureDiscovery();
        const version=(body,q,outlet='EcoT')=>[{id:'default',tagId:null,body,ecotEnabled:true,ecotText:q,ecotOutlet:outlet}];
        await w.importSkills([{id:'r',type:'reasoning',title:'Method',category:'方法',versions:version('METHOD_BODY','METHOD_QUESTION')},{id:'s1',type:'spark',title:'Focus A',category:'Focus',body:'FOCUS_A_BODY'},{id:'s2',type:'spark',title:'Focus B',category:'Focus',versions:version('FOCUS_B_BODY','FOCUS_B_QUESTION')},...Array.from({length:400},(_,i)=>({id:'many-'+i,type:'spark',title:`素材 ${String(i).padStart(3,'0')}`,category:i<200?'大分类':'末尾分类',body:'BULK_'+i}))]);
        for(const m of await w.analysisModules())await w.removeAnalysisModule(m.id);
        c.chatMetadata.world_info=s.world;c.chat.splice(0);c.chatMetadata.spark_planner={plans:{},history:[]};await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);
    },endpoint);
    await page.locator('#extensionsMenuButton').click();await page.locator('#spark-planner-wand').click();await panel.locator('[data-adjust-selection]').waitFor();
    assert.equal(await panel.locator('[data-current-debug]').isVisible(),false);
    assert.equal(await page.locator('.spark-choice-row').count(),0);
    const beforeBrowse=writes,t0=performance.now();await picker();
    assert.equal(await modal().locator('[data-choice-category][open]').count(),0);assert.equal(await modal().locator('.spark-choice-row').count(),0);
    await group('Focus');assert.equal(await modal().locator('.spark-choice-row').count(),2);
    await modal().locator('[data-id=s1]').check();assert.equal(await modal().locator('[data-picker-selected-id=s1]').count(),1);
    await modal().getByRole('checkbox',{name:'单项测试',exact:true}).check();await modal().locator('[data-id=s2]').check();assert.equal(await modal().locator('[data-picker-selected-id=s1]').count(),0);assert.equal(await modal().locator('[data-id=s1]').isChecked(),false);
    await modal().getByRole('checkbox',{name:'单项测试',exact:true}).uncheck();await group('方法');await modal().locator('[data-id=r]').check();
    await modal().getByRole('checkbox',{name:'仅看已选',exact:true}).check();assert.equal(await modal().locator('.spark-choice-row:visible').count(),2);await modal().getByRole('checkbox',{name:'仅看已选',exact:true}).uncheck();
    const search=modal().locator('[data-choice-search]');await search.fill('素材 399');assert.equal(await modal().locator('.spark-choice-row:visible').count(),1);assert.equal(await modal().locator('[data-choice-category="末尾分类"]').evaluate(n=>n.open),true);
    await search.fill('');assert.equal(await modal().locator('[data-choice-category="末尾分类"]').evaluate(n=>n.open),false);assert.equal(await modal().locator('[data-choice-category="Focus"]').evaluate(n=>n.open),true);
    await modal().getByRole('button',{name:'全部展开',exact:true}).click();await modal().getByRole('button',{name:'全部折叠',exact:true}).click();assert.equal(await modal().locator('[data-choice-category][open]').count(),0);
    timings.push({task:'browse-403',ms:performance.now()-t0});assert.equal(writes,beforeBrowse);assert.equal(calls.length,0);
    check('403 素材按需构建；分类总数/已选、搜索恢复、展开折叠、单项替换、多选与仅看已选；浏览零世界书写入/模型请求');
    await group('Focus');await modal().getByRole('button',{name:'编辑：Focus A',exact:true}).click();
    for(const width of [360,390,430,1200]){await page.setViewportSize({width,height:844});await modal().locator('.spark-editor-body').evaluate(n=>n.scrollTop=n.scrollHeight);assert.deepEqual(await geometry(),{overflow:false,head:true,footer:true});}
    await page.setViewportSize({width:390,height:420});assert.deepEqual(await geometry(),{overflow:false,head:true,footer:true});await page.screenshot({path:`${out}/editor-short.png`});await page.setViewportSize({width:390,height:844});
    await modal().locator('.spark-ecot-fold > summary').click();await field('ecotEnabled').check();await field('ecotText').fill('FOCUS_A_QUESTION');await field('ecotOutlet').fill('EcoT');await save();
    assert.equal(await modal().getAttribute('aria-label'),'本轮选材');assert.equal(await modal().locator('[data-id=s2]').isChecked(),true);
    await modal().locator('[data-id=s1]').check();await save();assert.equal(calls.length,0);assert.match(await panel.locator('[data-selection-count]').textContent(),/附加 ECoT 3/);
    await apply();await generate();
    assert.equal(calls.length,1);for(const text of ['METHOD_BODY','METHOD_QUESTION','FOCUS_A_BODY','FOCUS_A_QUESTION','FOCUS_B_BODY','FOCUS_B_QUESTION'])assert.equal(occurrences(text),1,text);
    assert.ok(!calls[0].planner);
    const firstHistoryId=await page.evaluate(()=>SillyTavern.getContext().chatMetadata.spark_planner.history.find(r=>r.generation).id);
    check('火花 UI 编辑 ECoT → 多素材组合 → 应用 → 实际本地 Generation 请求，各正文/提问恰好一次且无 Planner');
    // Repeat single Focus switches while preserving the long-term selectable flags.
    for(const id of ['s2','s1','s2']){
        await picker();await modal().getByRole('checkbox',{name:'单项测试',exact:true}).check();await group('Focus');await modal().locator(`[data-id=${id}]`).uncheck();await modal().locator(`[data-id=${id}]`).check();await save();await apply();await generate('regenerate');
        assert.equal(occurrences(id==='s1'?'FOCUS_A_QUESTION':'FOCUS_B_QUESTION'),1);assert.equal(occurrences('METHOD_QUESTION'),0);assert.equal(occurrences(id==='s1'?'FOCUS_B_QUESTION':'FOCUS_A_QUESTION'),0);
    }
    assert.ok(await page.evaluate(async()=>(await window.__creationWorld.skills()).every(s=>s.enabled)));
    check('连续单 Focus 切换、应用、重生成无旧 ECoT 残留；素材长期可选状态保持');
    await page.evaluate(async()=>{const w=window.__creationWorld,s=(await w.skills()).find(s=>s.id==='s1');await w.upsert({...s,versions:[...s.versions,{id:'flash-v',tagId:'flash',body:'FOCUS_A_FLASH_BODY',ecotEnabled:true,ecotText:'FOCUS_A_FLASH_QUESTION',ecotOutlet:'Other'}]});const c=SillyTavern.getContext();c.chatCompletionSettings.custom_model='provider/flash';await c.eventSource.emit(c.eventTypes.CHATCOMPLETION_MODEL_CHANGED);});
    async function reuse(mode){
        await panel.locator('[data-tab=history]').click();const record=panel.locator(`[data-history-id="${firstHistoryId}"]`);if(!await record.evaluate(n=>n.open))await record.locator(':scope > summary').click();await record.getByRole('button',{name:'复用方案',exact:true}).click();await field('mode').selectOption(mode);await save();await apply();await generate('regenerate');
    }
    await reuse('snapshot');for(const text of ['METHOD_QUESTION','FOCUS_A_QUESTION','FOCUS_B_QUESTION'])assert.equal(occurrences(text),1);assert.equal(occurrences('FOCUS_A_FLASH_QUESTION'),0);
    await reuse('latest');assert.equal(occurrences('FOCUS_A_FLASH_QUESTION'),1);assert.equal(occurrences('FOCUS_A_QUESTION'),0);assert.ok(prompt().includes('<other>FOCUS_A_FLASH_QUESTION</other>'));
    await panel.locator('[data-all-materials] > summary').click();const material=panel.locator('[data-all-materials]');await material.locator('[data-injection-group=spark]').waitFor();assert.equal(await material.locator('[data-injection-group=spark] [data-material]').count(),4);assert.equal(await material.locator('[data-injection-group=reasoning] [data-material]').count(),2);await material.locator(':scope > summary').click();
    check('历史 UI 恢复快照保持旧 ECoT；最新素材按主模型选同版正文/提问/Outlet；预览按类型归组且不重复');
    for(const mode of ['auto','review']){
        await panel.locator(`[data-mode-switch] [data-mode=${mode}]`).click();const before=calls.length;
        if(mode==='review'){
            await page.evaluate(()=>{document.querySelector('#send_textarea').value='REVIEW_COMBINED';window.__creationPending=SillyTavern.getContext().generate('normal');});
            await page.waitForFunction(()=>document.querySelector('#spark-planner').dataset.viewState==='review');assert.equal(calls.length,before+1);
            await panel.locator('[data-action=resume]').click();await page.evaluate(()=>window.__creationPending);await page.waitForFunction(()=>!document.body.dataset.generating);
        }else await generate('normal','AUTO_COMBINED');
        assert.equal(calls.length,before+2);assert.ok(calls[before].planner);for(const text of ['METHOD_QUESTION','FOCUS_A_FLASH_QUESTION','FOCUS_B_QUESTION'])assert.equal(occurrences(text),1,text);
    }
    await panel.locator('[data-mode-switch] [data-mode=manual]').click();
    check('自动规划与审核后生成：各一次 Planner 加一次 Generation，审核前不发正文，混合 ECoT 装配正确');
    // Editor nested return restores browsing, filters and scroll on save.
    await picker();await modal().getByRole('checkbox',{name:'单项测试',exact:true}).uncheck();await modal().locator('[data-choice-search]').fill('素材');await modal().getByRole('button',{name:'全部展开',exact:true}).click();
    const target=modal().getByRole('button',{name:'编辑：素材 250',exact:true});await target.scrollIntoViewIfNeeded();const scroll=await modal().locator('.spark-editor-body').evaluate(n=>n.scrollTop);
    await target.click();await field('body').fill('BULK_EDITED');await save();
    assert.equal(await modal().locator('[data-choice-search]').inputValue(),'素材');assert.ok(Math.abs(await modal().locator('.spark-editor-body').evaluate(n=>n.scrollTop)-scroll)<4);
    assert.equal(await modal().locator('[data-choice-category="末尾分类"]').evaluate(n=>n.open),true);
    for(const width of [360,390,430,1200]){await page.setViewportSize({width,height:844});assert.deepEqual(await geometry(),{overflow:false,head:true,footer:true});}
    await page.setViewportSize({width:390,height:420});assert.deepEqual(await geometry(),{overflow:false,head:true,footer:true});await page.screenshot({path:`${out}/picker-short.png`});
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:`${out}/picker-mobile.png`});
    await modal().locator('[data-choice-search]').fill('');await modal().getByRole('button',{name:'清空已选',exact:true}).click();assert.equal(await modal().locator('[data-picker-selected-id]').count(),0);await save();assert.equal(await panel.locator('[data-selected-id]').count(),0);
    check('编辑返回保留搜索/展开/选择/滚动；360/390/430/1200 与短视口头尾可见；一键清空只改本轮');
    // Library filters and prompt groups stay unmounted while collapsed.
    await panel.locator('[data-tab=library]').click();await panel.locator('[data-category-group]').first().waitFor();assert.equal(await panel.locator('[data-skill-card]').count(),0);
    for(const width of [360,390,430,1200]){await page.setViewportSize({width,height:844});assert.equal(await panel.locator('[data-page=library]').evaluate(n=>n.scrollWidth>n.clientWidth+2),false);}await page.setViewportSize({width:390,height:844});await page.screenshot({path:`${out}/library-mobile.png`});
    await panel.getByRole('button',{name:'全部展开',exact:true}).click();assert.equal(await panel.locator('[data-skill-card]').count(),403);await panel.getByRole('button',{name:'全部折叠',exact:true}).click();
    await panel.locator('[data-category-group="Focus"] > summary').click();await panel.locator('[data-skill-card=s1] [data-skill-title]').click();await field('category').selectOption('方法');await save();assert.equal(await panel.locator('[data-category-group="Focus"] [data-skill-card=s1]').count(),0);await panel.locator('[data-category-group="方法"] > summary').click();assert.equal(await panel.locator('[data-category-group="方法"] [data-skill-card=s1]').count(),1);
    await panel.locator('[data-page=library] .spark-library-filters').locator('..').locator('summary').click();await panel.getByRole('combobox',{name:'插入位置',exact:true}).selectOption('4');assert.match(await panel.locator('[data-page=library]').textContent(),/筛选 · 1/);
    await panel.locator('[data-tab=settings]').click();const settings=panel.locator('[data-page=settings]');await settings.evaluate(n=>n.scrollTop=150);const settingsScroll=await settings.evaluate(n=>n.scrollTop);
    await settings.getByRole('button',{name:/Planner 任务提示词/}).click();const detail=settings.locator('[data-settings-detail="Planner 任务提示词"]');
    assert.equal(await detail.locator('[data-prompts] textarea').count(),0);assert.equal(await detail.locator('.spark-prompt-group[open]').count(),0);
    await detail.locator('.spark-prompt-group').filter({has:page.locator('summary',{hasText:'核心任务'})}).locator(':scope > summary').click();await detail.locator('[data-prompt-key=task] > summary').click();await detail.locator('[data-prompt-key=task] textarea').fill('CUSTOM_TASK_KEEP');
    await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>SillyTavern.getContext().extensionSettings.spark_planner.prompts.task),'CUSTOM_TASK_KEEP');
    await detail.locator('[data-prompt-key=task]').getByRole('button',{name:'放大',exact:true}).click();
    const fullPrompt=page.locator('.spark-full-text-dialog[open]');await fullPrompt.locator('.spark-full-text-form textarea').fill('CUSTOM_TASK_KEEP_FULL');await fullPrompt.getByRole('button',{name:'完成',exact:true}).click();
    assert.equal(await page.evaluate(()=>SillyTavern.getContext().extensionSettings.spark_planner.prompts.task),'CUSTOM_TASK_KEEP_FULL');await detail.locator('[data-prompt-key=task] textarea').fill('CUSTOM_TASK_KEEP');
    for(const group of await detail.locator('.spark-prompt-group').all())if(!await group.evaluate(n=>n.open))await group.locator(':scope > summary').click();
    for(const row of await detail.locator('[data-prompt-key]').all())if(!await row.evaluate(n=>n.open))await row.locator(':scope > summary').click();
    await detail.locator('.spark-settings-content').evaluate(n=>n.scrollTop=10000);
    assert.ok(await detail.locator('.spark-settings-content').evaluate(n=>n.scrollTop)>100);
    for(const width of [360,390,430,1200]){await page.setViewportSize({width,height:844});assert.equal(await detail.evaluate(n=>n.scrollWidth>n.clientWidth+2),false);}
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:`${out}/settings-mobile.png`});
    assert.equal(await detail.locator('.spark-page-navigation').evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('[data-page]').getBoundingClientRect();return a.top>=b.top && a.bottom<=b.bottom;}),true);
    await detail.getByRole('button',{name:'关闭Planner 任务提示词',exact:true}).click();await panel.waitFor({state:'hidden'});await page.locator('#extensionsMenuButton').click();await page.locator('#spark-planner-wand').click();await detail.waitFor({state:'visible'});
    await detail.getByRole('button',{name:'返回上一级',exact:true}).click();assert.ok(Math.abs(await settings.evaluate(n=>n.scrollTop)-settingsScroll)<2);
    check('创作库筛选计数和高频入口、懒建分类；任务提示词分组懒建/原字段自动保存；子页固定导航与返回滚动');
    await page.waitForTimeout(300);
    const renderStats=await page.evaluate(async()=>{const {renderPerformance:stats}=await import('/scripts/extensions/third-party/spark-planner/render-performance.js');const c=SillyTavern.getContext();await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));stats.enable();stats.reset();for(let i=0;i<100;i++)await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const result=stats.snapshot();stats.enable(false);return result;});
    assert.deepEqual(renderStats,{});check('保留性能优化：100 次无关设置通知未触发任何被统计的页面渲染');
    assert.deepEqual(errors,[]);
}catch(error){await page.screenshot({path:`${out}/failure.png`});await writeFile(`${out}/failure.json`,JSON.stringify({error:error.stack,errors,checks},null,2));throw error;}
finally{await writeFile(`${out}/results.json`,JSON.stringify({checks,errors,calls:calls.map(c=>({planner:c.planner,messages:c.data.messages})),timings,writes},null,2));await browser.close();await new Promise(resolve=>api.close(resolve));}
