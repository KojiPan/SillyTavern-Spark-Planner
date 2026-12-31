import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const url=process.env.ST_TEST_URL || 'http://127.0.0.1:8063';
assert.match(url,/^http:\/\/127\.0\.0\.1:806[23]$/);
const label=process.env.ST_TEST_LABEL || '1.19.1';assert.match(label,/^[\w.-]+$/);
const out=`test-results/ui-batch1/${label}`;await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[],checks=[];let writes=0;page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('/api/worldinfo/edit'))writes++;});
const panel=page.locator('#spark-planner'),modal=()=>page.locator('.spark-editor-dialog[open]').last(),field=k=>modal().locator(`[data-field=${k}]`);
const check=t=>{checks.push(t);console.log(t);};
async function open(){if(!await panel.isVisible()){await page.locator('#extensionsMenuButton').click();await page.locator('#spark-planner-wand').click();}}
async function close(){await modal().locator('.popup-button-cancel').click();}
async function save(){const id=await modal().getAttribute('data-id');await modal().locator('.popup-button-ok').click();await page.locator(`dialog[data-id="${id}"]`).waitFor({state:'detached'});}
async function confirm(keep=true){const p=page.locator('dialog[open]').last();await p.locator(keep?'.popup-button-ok':'.popup-button-cancel').click();}
async function stored(id='item-0'){return page.evaluate(async id=>(await window.__uiWorld.skills()).find(s=>s.id===id),id);}
try{
 await page.goto(url);await page.waitForFunction(()=>window.sparkPlannerIntercept);
 await page.waitForFunction(()=>SillyTavern.getContext().characters.length || document.querySelector('dialog[open] .onboarding'));
 if(await page.locator('dialog[open] .onboarding').count())await page.locator('dialog[open]').filter({has:page.locator('.onboarding')}).locator('.popup-button-ok').click();
 await page.waitForFunction(()=>SillyTavern.getContext().characters.length && (!document.querySelector('#preloader') || getComputedStyle(document.querySelector('#preloader')).display==='none'));
 await page.evaluate(async()=>{
  let c=SillyTavern.getContext();await c.selectCharacterById(0);c=SillyTavern.getContext();
  const s=c.extensionSettings.spark_planner;Object.assign(s,{enabled:false,world:'UI-Batch1-Fixture',discoveryId:'',modelTags:[{id:'a',name:'Carbon',groups:[['carbon']]},{id:'b',name:'Argon',groups:[['argon']]}]});
  const {Worldbook}=await import('/scripts/extensions/third-party/spark-planner/worldbook.js');const w=window.__uiWorld=new Worldbook(()=>SillyTavern.getContext(),()=>s);
  await c.saveWorldInfo(s.world,{entries:{}},true);await c.updateWorldInfoList();await w.ensureDiscovery();
  await w.importSkills([...Array.from({length:106},(_,i)=>({id:'item-'+i,type:'spark',title:'创作条目 '+String(i).padStart(3,'0'),category:'长分类',body:'BODY_'+i,recommendation:'条件 '+i,native:{position:4,role:1,depth:2,order:77,probability:65},...(i===0?{versions:[{id:'default',tagId:null,priority:3,body:'DEFAULT_BODY',recommendation:'DEFAULT_REC',ecotEnabled:true,ecotText:'DEFAULT_ECOT',ecotOutlet:'EcoT'},{id:'a-version',tagId:'a',priority:0,body:'CARBON_BODY',recommendation:'CARBON_REC',ecotEnabled:true,ecotText:'CARBON_ECOT',ecotOutlet:'CarbonCot'}]}:{})})),...Array.from({length:24},(_,i)=>({id:'tail-'+i,type:'reasoning',title:'相邻分类条目 '+i,body:'TAIL',category:'相邻分类'}))]);
  c.chatMetadata.spark_planner={plans:{},history:[]};await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);

 });
 await open();await panel.locator('[data-tab=library]').click();
 await page.waitForFunction(()=>document.querySelector('[data-category-group="长分类"]'));
 const initialWrites=writes;
 for(const width of [360,390,430,1280]){
  await page.setViewportSize({width,height:width>500?1000:844});
  const metrics=await panel.locator('[data-page=library]').evaluate(n=>({width:n.clientWidth,scroll:n.scrollWidth}));assert.ok(metrics.scroll<=metrics.width+1,JSON.stringify(metrics));
  await page.screenshot({path:`${out}/library-${width}.png`});
 }
 await page.setViewportSize({width:390,height:844});
 check('360/390/430/1280 library has no horizontal overflow');
 const group=panel.locator('[data-category-group="长分类"]'),scroll=panel.locator('[data-page=library]');await group.locator(':scope > summary').click();
 await group.locator('[data-skill-card=item-0] [data-skill-title]').click();
 await page.screenshot({path:`${out}/editor-390.png`});
 assert.match(await modal().locator('.spark-editing-version').textContent(),/默认版本/);
 await field('body').fill('DEFAULT_DRAFT');await modal().locator('.spark-ecot-fold > summary').click();await field('ecotText').fill('ECOT_DRAFT');
 await modal().locator('[role=tab]').filter({hasText:'Carbon'}).click();assert.equal(await field('body').inputValue(),'CARBON_BODY');
 await field('body').fill('CARBON_DRAFT');await modal().locator('[role=tab]').filter({hasText:'默认版本'}).click();assert.equal(await field('body').inputValue(),'DEFAULT_DRAFT');assert.equal(await field('ecotText').inputValue(),'ECOT_DRAFT');
 await modal().getByRole('button',{name:'＋ 新增版本',exact:true}).click();assert.equal(await modal().getByLabel('初始内容',{exact:true}).inputValue(),'default');
 await modal().getByLabel('新增版本的模型标签',{exact:true}).selectOption('b');await modal().getByRole('button',{name:'创建并编辑',exact:true}).click();assert.equal(await field('body').inputValue(),'DEFAULT_DRAFT');assert.equal(await field('ecotText').inputValue(),'ECOT_DRAFT');
 await field('body').fill('ARGON_DRAFT');await modal().locator('[role=tab]').filter({hasText:'默认版本'}).click();assert.equal(await field('body').inputValue(),'DEFAULT_DRAFT');
 assert.equal((await stored()).versions.length,2);check('version switching retains unsaved drafts; new label copies current whole version independently without saving');
 await field('body').locator('..').locator('..').getByRole('button',{name:'放大',exact:true}).click();
 const full=page.locator('.spark-full-text-dialog[open]');await full.waitFor();assert.equal(await full.locator('.spark-full-text-form textarea').inputValue(),'DEFAULT_DRAFT');assert.equal(await full.locator('.spark-full-text-form textarea').evaluate(n=>n===document.activeElement),false);
 const bounds=await full.boundingBox();assert.ok(bounds.width>=389 && bounds.height>=843,JSON.stringify(bounds));assert.equal(await full.getByRole('button').count(),2);
 await full.locator('.spark-full-text-form textarea').fill('FULL_DRAFT');await full.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await field('body').inputValue(),'FULL_DRAFT');assert.equal((await stored()).versions[0].body,'DEFAULT_BODY');
 await field('body').locator('..').locator('..').getByRole('button',{name:'放大',exact:true}).click();await full.locator('.spark-full-text-form textarea').fill('DISCARD');await full.getByRole('button',{name:'返回',exact:false}).click();await confirm(false);await full.waitFor({state:'detached'});assert.equal(await field('body').inputValue(),'FULL_DRAFT');
 await field('body').locator('..').locator('..').getByRole('button',{name:'放大',exact:true}).click();await full.locator('.spark-full-text-form textarea').fill('RETAIN');await full.getByRole('button',{name:'返回',exact:false}).click();await confirm(true);await full.waitFor({state:'detached'});assert.equal(await field('body').inputValue(),'RETAIN');
 await field('body').locator('..').locator('..').getByRole('button',{name:'放大',exact:true}).click();await page.setViewportSize({width:390,height:420});await page.screenshot({path:`${out}/fullscreen-short.png`});assert.ok((await full.boundingBox()).height<=420);await full.getByRole('button',{name:'完成',exact:true}).click();await page.setViewportSize({width:390,height:844});
 check('fullscreen fills viewport, does not focus textarea, applies only to draft; return can retain/discard; short viewport fits');
 await modal().locator('.spark-insertion-fold > summary').click();
 const combined=modal().getByLabel('插入位置与角色',{exact:true});assert.equal(await combined.locator('option').count(),10);assert.equal(await combined.inputValue(),'4:1');
 for(const v of ['0','1','2','3','5','6','7','4:2','4:0','4:1']){await combined.selectOption(v);assert.equal(await field('order').inputValue(),'77');assert.equal(await field('probability').inputValue(),'65');assert.equal(await field('depth').inputValue(),'2');if(!v.startsWith('4'))assert.equal(await field('role').inputValue(),'1');}
 for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});await modal().locator('.spark-insertion-grid').scrollIntoViewIfNeeded();await page.screenshot({path:`${out}/insertion-${width}.png`});assert.equal(await modal().evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);const positions=await modal().locator('.spark-insertion-grid').evaluate(n=>[...n.querySelectorAll('.spark-field:not([hidden])')].map(x=>[x.getBoundingClientRect().y,x.getBoundingClientRect().height]));assert.ok(Math.abs(positions[0][0]-positions[1][0])<1);assert.ok(Math.abs(positions[2][0]-positions[3][0])<1);}
 assert.equal(writes,initialWrites);
 await page.setViewportSize({width:390,height:844});await save();assert.equal(writes,initialWrites+1);assert.equal((await stored()).versions.length,3);assert.equal((await stored()).versions.find(v=>v.tagId==='b').body,'ARGON_DRAFT');check('all ten position/role choices preserve depth/order/probability and serialize correctly; parent commits versions together exactly once');
 await group.locator('[data-skill-card=item-0] [data-skill-title]').click();await modal().locator('[role=tab]').filter({hasText:'默认版本'}).click();await modal().getByRole('button',{name:'删除「默认版本」',exact:true}).click();await confirm();await page.waitForFunction(()=>!document.querySelector('.spark-version-tabs [data-version-id=default]'));assert.match(await modal().locator('.spark-version-editor > p.spark-hint').textContent(),/未匹配时不注入/);await modal().getByRole('button',{name:'＋ 新增版本',exact:true}).click();await modal().getByLabel('新增版本的模型标签',{exact:true}).selectOption('');await modal().getByLabel('初始内容',{exact:true}).selectOption('');await modal().getByRole('button',{name:'创建并编辑',exact:true}).click();assert.equal(await field('body').inputValue(),'');await field('body').fill('RESTORED_DEFAULT');await save();check('delete default and recreate blank default without inventing an absent fallback');
 await scroll.evaluate(n=>n.scrollTop=0);await group.locator('[data-skill-card=item-0] [data-skill-title]').click();await field('title').fill('复制草稿');await modal().locator('[role=tab]').filter({hasText:'默认版本'}).click();await field('body').fill('COPIED_DRAFT');const originalPack=(await stored()).packId;await modal().getByRole('button',{name:'复制条目',exact:true}).click();await page.waitForFunction(async()=> (await window.__uiWorld.skills()).some(s=>s.title==='复制草稿（副本）'));await page.waitForFunction(()=>!document.querySelector('.spark-entry-actions button').disabled);const copy=await page.evaluate(async()=>(await window.__uiWorld.skills()).find(s=>s.title==='复制草稿（副本）'));assert.equal(copy.packId,originalPack);assert.notEqual(copy.id,'item-0');assert.equal(copy.versions.find(v=>v.tagId==null).body,'COPIED_DRAFT');assert.equal((await stored()).versions.find(v=>v.tagId==null).body,'RESTORED_DEFAULT');await close();await confirm(true);check('copy current draft into independent IDs in same pack; original editor remains open per existing behavior');
 await panel.getByRole('button',{name:'全部折叠',exact:true}).click();await group.locator(':scope > summary').click();await scroll.evaluate(n=>n.scrollTop=2500);
 const sticky=await group.locator(':scope > summary').boundingBox(),area=await scroll.boundingBox();assert.ok(Math.abs(sticky.y-area.y)<3,JSON.stringify({sticky,area}));
 await page.screenshot({path:`${out}/sticky-middle.png`});await group.locator(':scope > summary').click();assert.equal(await group.evaluate(n=>n.open),false);let anchor=await group.locator(':scope > summary').boundingBox();assert.ok(anchor.y>=area.y-2 && anchor.y<=area.y+area.height);
 await group.locator(':scope > summary').click();assert.equal(await group.locator('.spark-collapse-tail').count(),0);await group.locator(':scope > summary').click();assert.equal(await group.evaluate(n=>n.open),false);check('106+ items sticky header collapse anchor remain within viewport');
 await panel.getByRole('button',{name:'全部展开',exact:true}).click();await group.locator('.spark-category-items').last().evaluate(n=>n.closest('[data-page]').scrollTop+=n.getBoundingClientRect().bottom-innerHeight+100);await page.screenshot({path:`${out}/sticky-bottom.png`});
 const adjacent=panel.locator('[data-category-group="相邻分类"]');await adjacent.evaluate(n=>{const page=n.closest('[data-page]');page.scrollTop+=n.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientTop;});
 assert.ok((await group.locator(':scope > summary').boundingBox()).y+42<=area.y+1);assert.ok(Math.abs((await adjacent.locator(':scope > summary').boundingBox()).y-area.y)<2);await page.screenshot({path:`${out}/sticky-next.png`});check('next section naturally pushes the previous sticky header out of view');
 await panel.getByRole('button',{name:'全部折叠',exact:true}).click();await panel.getByRole('searchbox',{name:'搜索条目',exact:true}).fill('创作条目 105');assert.equal(await panel.locator('[data-skill-card]:visible').count(),1);await panel.getByRole('searchbox',{name:'搜索条目',exact:true}).fill('');
 await panel.getByRole('button',{name:'多选管理',exact:true}).click();await group.locator(':scope > summary').click();await panel.locator('[data-manage-id=item-1]').check();await panel.getByRole('button',{name:'修改插入位置',exact:true}).click();await modal().getByLabel('插入位置与角色',{exact:true}).selectOption('4:2');await field('depth').fill('9');await save();assert.equal((await stored('item-1')).native.depth,9);assert.equal((await stored('item-1')).native.role,2);await panel.getByRole('button',{name:'多选管理',exact:true}).click();check('search, expand/collapse all, multiselect and batch depth remain functional');
 await panel.getByRole('button',{name:'全部展开',exact:true}).click();
 await scroll.evaluate(n=>n.scrollTop=0);await group.locator('[data-skill-card=item-0] [data-skill-title]').click();
 await modal().getByRole('button',{name:'＋ 新增版本',exact:true}).click();await modal().getByRole('button',{name:'前往全局模型标签设置',exact:true}).click();
 await page.getByRole('dialog',{name:'全局模型标签',exact:true}).waitFor();assert.equal(await page.getByRole('dialog',{name:'全局模型标签',exact:true}).getByRole('button',{name:'Carbon　›',exact:true}).count(),1);
 await modal().getByRole('button',{name:'新增模型标签',exact:true}).click();await field('name').fill('新增全局标签');await field('groups').fill('new-label');await save();
 await page.getByRole('dialog',{name:'全局模型标签',exact:true}).locator('.popup-button-cancel').click();
 await modal().getByLabel('新增版本的模型标签',{exact:true}).waitFor({state:'visible'});assert.match(await modal().getByLabel('新增版本的模型标签',{exact:true}).textContent(),/新增全局标签/);
 await modal().getByLabel('初始内容',{exact:true}).selectOption('a-version');await modal().getByRole('button',{name:'创建并编辑',exact:true}).click();assert.equal(await field('body').inputValue(),(await stored()).versions.find(v=>v.id==='a-version').body);
 await field('body').fill('NEW_LABEL_INDEPENDENT');await modal().locator('[role=tab]').filter({hasText:'Carbon'}).click();assert.equal(await field('body').inputValue(),(await stored()).versions.find(v=>v.id==='a-version').body);
 for(let i=0;i<3;i++){await modal().locator('.spark-version-footer > button').click();await confirm();await page.waitForFunction(n=>document.querySelectorAll('.spark-version-tabs [role=tab]').length===n,3-i);}
 assert.equal(await modal().locator('.spark-version-footer > button').isDisabled(),true);await close();await confirm(true);await page.waitForFunction(()=>!document.querySelector('.spark-editor-dialog[open]'));
 check('no available labels opens the existing global tag manager; adding a label preserves and resumes parent draft');
 await panel.getByRole('button',{name:'全部折叠',exact:true}).click();assert.ok((await group.locator(':scope > summary').boundingBox()).height<=44);
 await group.locator(':scope > summary').focus();await page.keyboard.press('Enter');assert.equal(await group.evaluate(n=>n.open),true);assert.equal(await group.locator(':scope > summary').getAttribute('aria-expanded'),'true');
 await page.evaluate(async()=>{const {renderPerformance}=await import('/scripts/extensions/third-party/spark-planner/render-performance.js');renderPerformance.enable();renderPerformance.reset();window.__uiCard=document.querySelector('[data-skill-card=item-0]');});
 const writesBeforeScroll=writes;
 for(const y of [1500,3000,4500])await scroll.evaluate((n,y)=>n.scrollTop=y,y);
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.deepEqual(await page.evaluate(async()=>(await import('/scripts/extensions/third-party/spark-planner/render-performance.js')).renderPerformance.snapshot()),{});assert.equal(writes,writesBeforeScroll);
 assert.equal(await page.evaluate(()=>window.__uiCard===document.querySelector('[data-skill-card=item-0]')),true);
 await panel.locator('[data-tab=current]').click();await page.evaluate(async()=>{const {renderPerformance}=await import('/scripts/extensions/third-party/spark-planner/render-performance.js');renderPerformance.reset();const c=SillyTavern.getContext(),s=c.extensionSettings.spark_planner,old=s.timeout;s.timeout=old+1;await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);s.timeout=old;await c.eventSource.emit(c.eventTypes.SETTINGS_UPDATED);});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.equal(await page.evaluate(async()=>Object.keys((await import('/scripts/extensions/third-party/spark-planner/render-performance.js')).renderPerformance.snapshot()).some(k=>/library/i.test(k))),false);
 await panel.locator('[data-tab=library]').click();await scroll.evaluate(n=>n.scrollTop=0);await group.locator('[data-skill-card=item-0] [data-skill-title]').click();
 const parentTop=await scroll.evaluate(n=>n.scrollTop);await field('body').fill('CANCELLED_DRAFT');await close();await confirm(true);await page.waitForFunction(()=>!document.querySelector('.spark-editor-dialog[open]'));
 assert.ok(Math.abs(await scroll.evaluate(n=>n.scrollTop)-parentTop)<2);assert.equal(await group.evaluate(n=>n.open),true);assert.equal((await stored()).versions.some(v=>v.body==='CANCELLED_DRAFT'),false);
 check('keyboard category activation, node reuse, scroll without renders/writes, hidden library without renders and cancelled draft return anchor');
 await page.evaluate(()=>{for(const [key,value] of Object.entries({SmartThemeBlurTintColor:'rgba(245,245,245,.7)',SmartThemeBodyColor:'rgb(34,51,68)',SmartThemeEmColor:'rgb(85,95,105)',SmartThemeBorderColor:'rgb(185,195,205)',SmartThemeQuoteColor:'rgb(65,100,85)'}))document.body.style.setProperty('--'+key,value);});
 await scroll.evaluate(n=>n.scrollTop=2500);const opaque=await group.locator(':scope > summary').evaluate(n=>{const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.fillStyle=getComputedStyle(n).backgroundColor;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3];});assert.equal(opaque,255);await page.screenshot({path:`${out}/sticky-light-theme.png`});check('sticky header remains opaque and readable under a translucent light Tavern theme');
 assert.deepEqual(errors,[]);await writeFile(`${out}/report.json`,JSON.stringify({checks,errors},null,2));
} catch(e){await page.screenshot({path:`${out}/failure.png`}).catch(()=>{});throw e;}finally{await browser.close();}
