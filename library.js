import { newUuid } from './browser-compat.js';
import { measureRender } from './render-performance.js';
import { moreMenu } from './ui.js';
import { selectedEntryActions } from './selected-entry.js';
import { versionEditor } from './version-editor.js';
import { entryMarkdown } from './creative-debug.js';
import { showPlannerView } from './planner-view.js';
import { versionsOf, resolveVersion } from './model-versions.js';
import { enabledPackIds } from './packs.js';
import { ecotFields, ecotEditor, hasEcot } from './ecot.js';
import { element as el, action, editDialog, insertionFields, insertionValues, insertionTag, INSERT_POSITIONS, copyTextWithFeedback, headerActions } from './editor.js';

export function installLibrary(root,context,settings,world,flow,notify,openNative,refresh) {
    const list=root.querySelector('[data-library-list]'), page=list.closest('[data-page]');
    let skills=[], allSkills=[], selectedPack='', boundWorld='', filtering=false, rendering=false,categoryManagerUpdate;
    const state=()=>flow.packState;
    const currentPack=()=>state()?.packs.find(p=>p.id===selectedPack);
    const groups=new Map(), cards=new Map(), expanded=new Set();
    const searchTexts=new WeakMap();
    const filteredCollapsed=new Set();let filterKey='',lastRenderSignature;
    const button=(label,fn)=>action(label,async()=>{try{await fn();}catch(e){notify(e.message,true);}});
    const categories=(id=selectedPack)=>[...new Set(['未分类',...(state()?.packs.find(p=>p.id===id)?.categories || []),...allSkills.filter(s=>s.packId===id).map(s=>s.category)])];
    const tools=el('div',undefined,'spark-library-controls');
    const selector=el('select');selector.setAttribute('aria-label','浏览创作包');selector.dataset.packBrowse='';
    const info=el('p',undefined,'spark-hint'), toggle=el('input');toggle.type='checkbox';toggle.setAttribute('aria-label','当前聊天启用此创作包');
    const toggleLabel=el('label','当前聊天启用','spark-inline-toggle');toggleLabel.prepend(toggle);
    const packViews=new Map();
    function browse(id){packViews.set(selectedPack,{expanded:[...expanded],category:category.value,scroll:page.scrollTop});selectedPack=id;expanded.clear();for(const name of packViews.get(id)?.expanded || [])expanded.add(name);const targetCategory=packViews.get(id)?.category || '';render(allSkills);category.value=targetCategory;applyFilter();page.scrollTop=packViews.get(id)?.scroll || 0;root.dispatchEvent(new Event('spark-pack-browse'));}
    selector.addEventListener('change',()=>browse(selector.value));
    toggle.addEventListener('change',async()=>{try{await flow.setPackEnabled(selectedPack,toggle.checked,'创作库包开关');await refresh();notify(toggle.checked?'创作包已在当前聊天启用':'创作包已在当前聊天停用，包内条目设置保留');}catch(e){notify(e.message,true);render(allSkills);}});
    const search=el('input');search.placeholder='搜索标题、分类、启用条件或正文';search.setAttribute('aria-label','搜索条目');
    search.type='search';
    const selectFilter=(label,options)=>{const select=el('select');select.setAttribute('aria-label',label);for(const [value,text] of options){const o=el('option',text);o.value=value;select.append(o);}return select;};
    const scope=selectFilter('搜索范围',[['pack','当前浏览包'],['enabled','当前聊天启用包'],['all','所有创作包']]);scope.dataset.libraryScope='';
    const type=selectFilter('条目类型',[['','全部类型'],['reasoning','Reasoning Skill'],['spark','火花']]);
    const selectable=selectFilter('Planner 可选状态',[['','全部可选状态'],['yes','允许 Planner 选择'],['no','不允许 Planner 选择']]);
    const selected=selectFilter('本轮已选状态',[['','全部选择状态'],['yes','本轮已选'],['no','本轮未选']]);
    const ecot=selectFilter('ECoT 状态',[['','全部 ECoT 状态'],['yes','含有效 ECoT']]);
    let modelId=null;
    const effectiveEcot=skill=>hasEcot(skill,resolveVersion(skill,modelId,settings().modelTags || []).version);
    const position=selectFilter('插入位置',[['','全部插入位置'],...INSERT_POSITIONS]);
    let managing=false;const managementIds=new Set();
    const batchBar=el('div',undefined,'spark-batch-bar'),batchCount=el('small');batchBar.hidden=true;
    const updateBatch=()=>{batchCount.textContent=`已选择 ${managementIds.size} 项`;for(const [id,card] of cards){const check=card.querySelector('[data-manage-id]');if(check){check.closest('label').hidden=!managing;check.checked=managementIds.has(id);}const toggle=card.querySelector('.spark-library-toggle');if(toggle)toggle.hidden=managing;}};
    const selectVisible=(categoryOnly=false)=>{if(categoryOnly && !category.value)throw new Error('请先在筛选中选择分类');for(const skill of skills)if(categoryOnly?skill.category===category.value:matchesLibrary(skill))managementIds.add(skill.id);updateBatch();};
    const batch=async operation=>{
        if(!managementIds.size)throw new Error('请先选择素材');
        const bound=settings().world;
        const fields=operation==='category'?{category:{label:'目标分类',required:true,value:category.value || '未分类'}}:operation==='pack'?{packId:{label:'目标创作包',value:selectedPack,options:state().packs.map(p=>[p.id,p.name])}}:insertionFields();
        await editDialog(context,{title:operation==='category'?'批量移动分类':operation==='pack'?'批量移动创作包':'批量修改插入位置',fields,notify,submit:async v=>{
            if(bound!==settings().world)throw new Error('素材来源已变化，请重新选择');
            const native=insertionValues(v);
            const result=await world.batchSkills([...managementIds],operation==='insertion'?{native:Object.fromEntries(['position','role','depth','outletName'].map(k=>[k,native[k]]))}:v);
            managementIds.clear();await reload();updateBatch();notify(`成功 ${result.success} 项${result.failures.length?'；失败：'+result.failures.join('；'):''}`);
        },setup:operation==='insertion'?({rows})=>{rows.order.remove();rows.probability.remove();}:undefined});
    };
    batchBar.append(batchCount,button('全选当前分类',()=>selectVisible(true)),button('全选搜索结果',()=>selectVisible()),button('取消全选',()=>{managementIds.clear();updateBatch();}),button('移动分类',()=>batch('category')),button('移动创作包',()=>batch('pack')),button('修改插入位置',()=>batch('insertion')));
    list.before(batchBar);
    const category=el('select');category.setAttribute('aria-label','按分类筛选');
    const actions=el('div',undefined,'spark-compact-actions');
    const collapseAll=button('全部折叠',()=>{
        const anchor=page.scrollTop+list.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientTop;
        expanded.clear();
        for(const [name,group] of groups){if(filtering)filteredCollapsed.add(name);group.open=false;group.firstChild.setAttribute('aria-expanded','false');}
        // Keep filters/pack selection intact and return to their category overview.
        page.scrollTop=Math.max(0,anchor);
    });collapseAll.dataset.collapseAll='';
    actions.append(button('新增条目',()=>editSkill()),button('多选管理',()=>{managing=!managing;batchBar.hidden=!managing;updateBatch();}),button('分类管理',manageCategories),collapseAll,button('刷新素材',async()=>{await world.reload();await reload();notify('素材已刷新');}));
    const filters=el('details',undefined,'spark-fold'), filterFields=el('div',undefined,'spark-library-filters');filters.append(el('summary','类型、分类与选择状态筛选'),filterFields);filterFields.append(type,category,position,selectable,selected,ecot);
    const filterCount=el('small');filterCount.hidden=true;
    const filterButton=button('',()=>{filters.open=!filters.open;filterButton.setAttribute('aria-expanded',String(filters.open));});filterButton.append(el('i',undefined,'fa-solid fa-sliders'),filterCount);filterButton.setAttribute('aria-label','筛选');filterButton.title='筛选';filterButton.setAttribute('aria-expanded','false');filterButton.classList.add('spark-filter-button');
    const clearFilters=button('清除筛选',()=>{for(const input of [type,category,position,selectable,selected,ecot])input.value='';scope.value='pack';render(allSkills);applyFilter();});clearFilters.hidden=true;
    tools.append(selector,info,toggleLabel,actions,search,scope,filters);list.before(tools);
    async function trialSkill(id){await flow.startTrial(id);root.querySelector('[data-tab=current]').click();await refresh();notify('已准备单条目试用，请点击“仅生成”');}
    async function reload(){await flow.loadPackState();await refresh();categoryManagerUpdate?.();}
    async function manageCategories() {
        if(!currentPack())throw new Error('请先在设置中绑定世界书');
        const bound=settings().world,pack=selectedPack;
        const names=categories().map(n=>[n,n]);
        await editDialog(context,{title:'分类管理',notify,stayOpen:true,fields:{
            operation:{label:'操作',value:'new',options:[['new','新建分类'],['rename','重命名分类'],['merge','合并分类'],['delete','删除分类（移动条目）']]},
            source:{label:'来源分类',value:category.value || '未分类',options:names,when:v=>v.operation!=='new'},
            target:{label:'目标分类',value:'未分类',options:names,when:v=>v.operation==='merge'},
            name:{label:'分类名称',value:'',required:true,when:v=>['new','rename'].includes(v.operation)},
        },setup:({controls})=>{
            categoryManagerUpdate=()=>{for(const key of ['source','target']){const value=controls[key].value;controls[key].replaceChildren();for(const name of categories()){const o=el('option',name);o.value=name;controls[key].append(o);}controls[key].value=categories().includes(value)?value:'未分类';}};
            controls.operation.addEventListener('change',categoryManagerUpdate);
        },submit:async v=>{
            if(bound!==settings().world || pack!==selectedPack)throw new Error('创作包或素材来源已变化，请重新打开分类管理');
            const count=allSkills.filter(s=>s.packId===selectedPack && s.category===v.source).length;
            if(v.operation==='new') {
                const name=v.name.trim();if(!name)throw new Error('分类名称不能为空');if(categories().includes(name))throw new Error('分类已存在');
                await world.savePack({...currentPack(),categories:[...categories(),name]});await reload();category.value=name;applyFilter();notify('分类已创建');return;
            }
            if(v.source==='未分类' && v.operation!=='merge')throw new Error('未分类为默认分类，请选择自建分类');
            const target=v.operation==='merge'?v.target:v.operation==='delete'?'未分类':v.name.trim();
            if(!target)throw new Error('分类名称不能为空');
            if(target===v.source)throw new Error('来源和目标分类不能相同');
            if(v.operation==='rename' && categories().includes(target))throw new Error('目标已存在，请使用合并分类');
            if(v.operation==='merge' || v.operation==='delete') {
                const message=`来源：${v.source}\n目标：${target}\n将移动 ${count} 个条目，随后删除来源分类。条目正文和配置全部保留。`;
                if(!await context().Popup.show.confirm(v.operation==='merge'?'确认合并分类':'确认移动并删除分类',el('p',message).outerHTML))throw new Error('已取消，分类未修改');
            }
            await world.category(v.source,target,selectedPack);
            await reload();if(category.value===v.source)category.value=target;applyFilter();notify(v.operation==='merge'?'分类已合并':v.operation==='delete'?'条目已移动，分类已删除':'分类已重命名');
        }});
        categoryManagerUpdate=null;
    }
    async function editSkill(existing,readOnly=false,versionId) {
        if(!settings().world)throw new Error('请先在设置中绑定世界书');
        const bound=settings().world;
        // Always resolve the latest native attributes, including changes in the native editor.
        if(existing)await world.reload();
        const skill=existing?(await world.skills()).find(s=>s.id===existing.id):{id:newUuid(),packId:selectedPack,type:'spark',title:'',category:category.value || '未分类',body:'',recommendation:'',enabled:true,native:settings().insertionDefaults?.spark};
        if(!skill)throw new Error('条目已删除，请刷新素材');
        let editNext=false, getVersions,navigateId,tryAfterSave=false,savedTrial=false;
        const initial=versionsOf(skill)[0];
        await editDialog(context,{title:readOnly?'条目详情（只读）':existing?'编辑条目':'新增条目',readOnly,size:'work',label:readOnly?'编辑':'保存',notify,fields:{
            title:{label:'标题',required:true,value:skill.title},
            type:{label:'类型',value:skill.type,options:[['reasoning','Reasoning Skill'],['spark','火花']]},
            category:{label:'所属分类',value:skill.category,options:categories(skill.packId).map(n=>[n,n])},
            recommendation:{label:'启用条件',type:'textarea',rows:4,value:initial.recommendation},
            body:{label:'正文',type:'textarea',rows:7,required:true,value:initial.body},
            packId:{label:'所属创作包',value:skill.packId,options:state().packs.map(p=>[p.id,p.name])},
            ...ecotFields(initial),
            enabled:{label:'允许 Planner 选择',type:'checkbox',value:skill.enabled},
            ...insertionFields(skill.native),
        },setup:({controls,rows,body,popup,visibility,values})=>{
            getVersions=versionEditor({controls,rows,body,visibility},skill,settings().modelTags || [],undefined,readOnly,versionId);
            ecotEditor({controls,rows,visibility});
            const draft=()=>({...skill,...values(),versions:getVersions.draft(),native:{...skill.native,...insertionValues(values())}});
            const copy=all=>copyTextWithFeedback(context,entryMarkdown(draft(),settings().modelTags || [],all?undefined:getVersions.activeId()),notify,'条目内容已复制');
            const copyMenu=moreMenu('复制内容');copyMenu.menu.classList.add('spark-copy-menu');copyMenu.content.append(button('复制当前版本',()=>copy(false)),button('全部复制',()=>copy(true)));
            const copyIcon=copyMenu.menu.firstElementChild;copyIcon.replaceChildren(el('i',undefined,'fa-solid fa-copy'));copyIcon.setAttribute('role','button');copyIcon.setAttribute('aria-label','复制条目内容');copyIcon.title='复制条目内容';
            copyIcon.addEventListener('click',event=>{if(getVersions.draft().length===1){event.preventDefault();void copy(false).catch(e=>notify(e.message,true));}});
            const head=headerActions(body.previousElementSibling);head.prepend(copyMenu.menu);
            if(!readOnly){const test=button('⚗ 保存并试用',async()=>{tryAfterSave=true;try{await popup.completeAffirmative();}finally{tryAfterSave=false;}});test.dataset.saveTrial='';popup.buttonControls.prepend(test);}

            body.querySelector('.spark-ecot-fold').after(body.querySelector('.spark-version-footer'));
            controls.packId.addEventListener('change',()=>{
                controls.category.replaceChildren();for(const name of categories(controls.packId.value)){const option=el('option',name);option.value=name;controls.category.append(option);}controls.category.value='未分类';
            });
            if(!existing)controls.type.addEventListener('change',()=>{for(const [key,spec] of Object.entries(insertionFields(settings().insertionDefaults?.[controls.type.value]))){controls[key].value=spec.value ?? ''; }visibility();});
            const entryActions=el('div',undefined,'spark-entry-actions');body.append(entryActions);
            if(existing && !readOnly)entryActions.append(button('复制条目',async()=>{
                const values=Object.fromEntries(Object.entries(controls).map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value]));
                await world.upsert({...skill,...values,id:newUuid(),title:values.title+'（副本）',versions:getVersions().map(v=>({...v,id:newUuid()})),native:{...skill.native,...insertionValues(values)}});
                await reload();notify('已复制为独立素材');
            }));
            if(existing && !readOnly){
                const navigation=el('div',undefined,'spark-text-actions');
                const siblings=skills.filter(s=>!cards.get(s.id)?.hidden),index=siblings.findIndex(s=>s.id===skill.id);
                for(const [label,offset] of [['上一个',-1],['下一个',1]]){
                    const target=siblings[index+offset],next=button(label,async()=>{await popup.completeCancelled();if(!popup.dlg.isConnected)navigateId=target.id;});next.disabled=!target;navigation.append(next);
                }
                body.prepend(navigation);
            }
            if(!readOnly)rows.category.append(button('新建目标分类',()=>editDialog(context,{title:'新建目标分类',fields:{name:{label:'分类名称',required:true,value:''}},notify,submit:v=>{
                const name=v.name.trim();if(!name)throw new Error('分类名称不能为空');
                if(![...controls.category.options].some(o=>o.value===name)){const option=el('option',name);option.value=name;controls.category.append(option);}controls.category.value=name;
            }})));
            const common=el('div',undefined,'spark-field-grid');rows.type.before(common);common.append(rows.type,rows.category);rows.enabled.classList.add('spark-inline-toggle');
            const insert=el('details',undefined,'spark-insertion-fold');insert.append(el('summary','插入设置'));
            rows.enabled.after(insert);insert.append(body.querySelector('.spark-insertion-grid'),rows.position,rows.role);
            if(existing)entryActions.append(button('在世界书中编辑',async()=>{await popup.completeCancelled();if(!popup.dlg.isConnected)await openNative(skill.id);}));
            if(existing && !readOnly)entryActions.append(button('删除条目',async()=>{
                if(!await context().Popup.show.confirm('删除条目',el('p',`确认删除「${skill.title}」？可从插件备份恢复。`).outerHTML))return;
                await world.remove(skill.id);await reload();notify('条目已删除');
                // Successful deletion has no draft to save.
                popup.onClosing=()=>true;await popup.completeCancelled();
            }));
            entryActions.lastElementChild?.classList.toggle('spark-danger',existing && !readOnly);
        },submit:async v=>{
            if(readOnly){editNext=true;return;}
            if(bound!==settings().world)throw new Error('绑定世界书已变化，请重新打开编辑器');
            await world.upsert({...skill,...v,versions:getVersions(),native:{...skill.native,...insertionValues(v),useProbability:skill.native?.useProbability ?? true}});
            await reload();
            if(tryAfterSave){savedTrial=true;return;}
            const moved=existing && skill.packId!==v.packId;
            notify((moved?'条目已移动并保存':existing?'条目已保存':'条目已创建')+(flow.packReason(v.packId)?'；'+flow.packReason(v.packId)+'，当前 Planner 与生成将跳过此条目':''));
        }});
        if(savedTrial)await trialSkill(skill.id);
        if(editNext)return await editSkill(skill,false,versionId);
        if(navigateId)return await editSkill({id:navigateId});
        return savedTrial;
    }
    function matchesLibrary(skill){
        const query=search.value.trim().toLocaleLowerCase(),selectedIds=new Set([...(flow.current()?.selected.reasoning || []),...(flow.current()?.selected.spark || [])]);
        return !((category.value && category.value!==skill.category) || (type.value && type.value!==skill.type) ||
            (ecot.value && !effectiveEcot(skill)) || (position.value && String(skill.native?.position)!==position.value) ||
            (selectable.value && (skill.enabled!==false)!==(selectable.value==='yes')) || (selected.value && selectedIds.has(skill.id)!==(selected.value==='yes')) ||
            (query && !searchText(skill).includes(query)));
    }
    function searchText(skill){
        if(!searchTexts.has(skill))searchTexts.set(skill,[skill.title,skill.category,...(skill.versions || [skill]).flatMap(v=>[v.recommendation,v.body,v.ecotText])].join('\n').toLocaleLowerCase());
        return searchTexts.get(skill);
    }
    function applyFilter() {
        const query=search.value.trim().toLocaleLowerCase(), active=!!(query || category.value || type.value || position.value || selectable.value || selected.value || ecot.value);filtering=active;
        const count=[type,category,position,selectable,selected,ecot].filter(s=>s.value).length+Number(scope.value!=='pack');
        filterButton.setAttribute('aria-label',count?`筛选 · ${count} 项生效`:'筛选');filterButton.title=filterButton.getAttribute('aria-label');filterCount.textContent=count?String(count):'';filterCount.hidden=!count;clearFilters.hidden=!count;
        const nextFilter=JSON.stringify([selectedPack,scope.value,query,category.value,type.value,position.value,selectable.value,selected.value,ecot.value]);
        if(nextFilter!==filterKey){filteredCollapsed.clear();filterKey=nextFilter;}
        for(const [name,group] of groups) {
            const items=skills.filter(s=>s.category===name),visible=items.filter(matchesLibrary).length;
            for(const skill of items){const card=cards.get(skill.id);if(card)card.hidden=!matchesLibrary(skill);}
            group.hidden=active ? !visible : false;group.open=active?!!visible && !filteredCollapsed.has(name):expanded.has(name);
            group.firstChild.setAttribute('aria-expanded',String(group.open));
            if(group.open)drawCategory(name);
        }
        updateBatch();
    }
    search.addEventListener('input',applyFilter);category.addEventListener('change',applyFilter);
    for(const filter of [type,position,selectable,selected,ecot])filter.addEventListener('change',applyFilter);
    scope.addEventListener('change',()=>render(allSkills));
    function setData(next){
        allSkills=next;
        if(boundWorld!==settings().world){selectedPack='';boundWorld=settings().world;managementIds.clear();managing=false;}
        if(!state()?.packs.some(p=>p.id===selectedPack))selectedPack=state()?.packs[0]?.id || '';
        const active=state()?enabledPackIds(state(),flow.store()):new Set();
        skills=next.filter(s=>scope.value==='all' || (scope.value==='enabled'?active.has(s.packId):s.packId===selectedPack));
    }
    function render(next,reason='library-local'){return measureRender('library.render',reason,()=>renderContent(next));}
    function renderContent(next) {
        setData(next);if(page.closest('[hidden]'))return;
        for(const id of managementIds)if(!next.some(s=>s.id===id))managementIds.delete(id);
        if(!state()?.packs.some(p=>p.id===selectedPack))selectedPack=state()?.packs[0]?.id || '';
        const signature=JSON.stringify([settings().world,next,state(),selectedPack,scope.value,flow.current()?.selected,flow.store().enabledPackIds,flow.chatKey(),modelId,settings().modelTags]);
        if(lastRenderSignature===signature)return;lastRenderSignature=signature;rendering=true;
        const scroll=page.scrollTop;
        batchBar.hidden=!managing;
        const active=state()?enabledPackIds(state(),flow.store()):new Set();
        selector.replaceChildren();for(const pack of state()?.packs || []){const option=el('option',pack.name);option.value=pack.id;selector.append(option);}selector.value=selectedPack;
        info.textContent=currentPack()?`${next.filter(s=>s.packId===selectedPack).length} 项素材 · ${(state().analysisModules || []).filter(m=>m.packId===selectedPack).length} 个分析模块`:'新建创作包时可一并初始化注入载体';toggle.checked=active.has(selectedPack);toggle.disabled=!currentPack();
        skills=next.filter(s=>scope.value==='all' || (scope.value==='enabled'?active.has(s.packId):s.packId===selectedPack));
        const chosen=category.value,names=scope.value==='pack'?categories():[...new Set(['未分类',...skills.map(s=>s.category)])];category.replaceChildren();const all=el('option','全部分类');all.value='';category.append(all);
        for(const name of names){const o=el('option',name);o.value=name;category.append(o);}category.value=names.includes(chosen)?chosen:'';
        for(const [name,group] of groups)if(!names.includes(name)){group.remove();groups.delete(name);}
        for(const [id,card] of cards){const skill=skills.find(s=>s.id===id);if(!skill){card.sparkDispose?.();card.remove();cards.delete(id);}else if(card.dataset.category!==skill.category)card.remove();}
        for(const name of names) {
            let group=groups.get(name);
            if(!group){group=el('details',undefined,'spark-fold spark-category');group.dataset.categoryGroup=name;group.append(el('summary'),el('div',undefined,'spark-category-items'));groups.set(name,group);list.append(group);
                group.firstChild.setAttribute('role','button');group.firstChild.setAttribute('aria-expanded','false');                // Handle only activation (mouse/touch click or keyboard), never touchmove.
                // The natural group top, unlike its sticky summary, is a stable anchor.
                group.firstChild.addEventListener('click',event=>{
                    if(rendering)return;
                    event.preventDefault();
                    toggleCategory(name,!group.open);
                });
            }
            const items=skills.filter(s=>s.category===name).sort((a,b)=>(a.type==='reasoning'?0:1)-(b.type==='reasoning'?0:1));
            const count=`${items.length} 项 · 可选 ${items.filter(s=>s.enabled!==false).length}`;
            if(group.firstChild.dataset.count!==count){group.firstChild.dataset.count=count;group.firstChild.replaceChildren(el('span',name,'spark-category-name'),el('small',count));}
        }
        applyFilter();updateBatch();rendering=false;page.scrollTop=scroll;
    }
    function toggleCategory(name,open){
        const group=groups.get(name),header=group.firstChild;
        const y=header.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientTop;
        group.open=open;header.setAttribute('aria-expanded',String(open));
        if(filtering){if(open)filteredCollapsed.delete(name);else filteredCollapsed.add(name);}
        else{if(open)expanded.add(name);else expanded.delete(name);}
        if(open){drawCategory(name);updateBatch();}
        else{const now=header.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientTop;page.scrollTop+=now-Math.max(0,y);}
    }
    function drawCategory(name){
        const group=groups.get(name);if(!group?.open)return;
        const items=skills.filter(s=>s.category===name).sort((a,b)=>(a.type==='reasoning'?0:1)-(b.type==='reasoning'?0:1));
        let index=0;
        for(const skill of items) {
            if(!matchesLibrary(skill))continue;
            let card=cards.get(skill.id);
            if(!card){card=el('div',undefined,'spark-library-row');card.dataset.skillCard=skill.id;cards.set(skill.id,card);}
            const signature=JSON.stringify([skill,scope.value,state()?.packs,modelId,settings().modelTags]);
            if(card.sparkSignature!==signature) {
                card.sparkDispose?.();card.sparkSignature=signature;card.dataset.category=name;card.replaceChildren();
                const main=el('div',undefined,'spark-library-main');
                const title=el('button',skill.title,'spark-button spark-small spark-title-button');title.type='button';title.dataset.skillTitle=skill.title;
                const open=()=>editSkill(skill).catch(e=>notify(e.message,true));
                card.sparkDispose=selectedEntryActions(title,{view:()=>managing?(managementIds.has(skill.id)?managementIds.delete(skill.id):managementIds.add(skill.id),updateBatch()):open(),edit:open});
                title.dataset.skillType=skill.type;title.title=skill.type==='reasoning'?'Reasoning Skill':'火花';main.append(title);
                const tag=insertionTag(skill.native);if(tag)title.append(el('small',tag,'spark-position-tag'));
                if(effectiveEcot(skill)){const star=el('span','✧','spark-ecot-indicator');star.title='当前适用版本含有效 ECoT';star.setAttribute('aria-label',star.title);title.append(star);}
                const description=[scope.value!=='pack'?(state()?.packs.find(p=>p.id===skill.packId)?.name || ''):'',(skill.recommendation || '').slice(0,100)].filter(Boolean).join(' · ');
                if(description)main.append(el('small',description,'spark-search-detail'));
                const toggle=el('label',undefined,'spark-library-toggle');const check=el('input');check.type='checkbox';check.checked=skill.enabled;check.setAttribute('aria-label',`允许 Planner 选择：${skill.title}`);
                check.addEventListener('change',async()=>{check.disabled=true;try{const latest=(await world.skills()).find(s=>s.id===skill.id);if(!latest)throw new Error('条目已删除');await world.upsert({...latest,enabled:check.checked});await reload();notify('Planner 选用设置已保存');}catch(e){check.checked=skill.enabled;notify(e.message,true);}finally{check.disabled=false;}});
                const manage=el('input');manage.type='checkbox';manage.dataset.manageId=skill.id;manage.setAttribute('aria-label','管理选择：'+skill.title);manage.addEventListener('change',()=>{if(manage.checked)managementIds.add(skill.id);else managementIds.delete(skill.id);updateBatch();});
                const edit=button('✎',()=>editSkill(skill));edit.classList.add('spark-entry-edit');edit.setAttribute('aria-label','编辑：'+skill.title);
                const manageLabel=el('label',undefined,'spark-check-hit');manageLabel.append(manage);
                const test=button('',()=>trialSkill(skill.id));test.append(el('i',undefined,'fa-solid fa-flask'));test.setAttribute('aria-label','试用：'+skill.title);test.title='单条目试用';test.classList.add('spark-entry-trial');
                toggle.title='可选：允许 Planner 在候选目录中选择';toggle.append(check,el('span','可选'));card.append(manageLabel,toggle,main,test,edit);
            }
            card.hidden=false;
            const next=group.lastChild.children[index++];
            if(next!==card)group.lastChild.insertBefore(card,next || null);
        }
    }
    function finalizeToolbar(){
        const more=moreMenu('更多'),frequent=el('div',undefined,'spark-compact-actions'),categoryTools=el('div',undefined,'spark-compact-actions');
        let add;
        for(const button of [...actions.children]){
            if(button.textContent==='新增条目'){add=button;add.textContent='＋ 新增条目';add.setAttribute('aria-label','新增条目');add.classList.add('spark-primary');}
            else if(/多选管理|分类管理/.test(button.textContent))frequent.append(button);
            else if(button===collapseAll)categoryTools.append(button);
            else more.content.append(button);
        }
        categoryTools.prepend(button('全部展开',()=>{for(const [name,group] of groups){expanded.add(name);filteredCollapsed.delete(name);group.open=true;group.firstChild.setAttribute('aria-expanded','true');drawCategory(name);}updateBatch();}));
        frequent.append(button('Planner 视野',()=>showPlannerView(context,flow,editSkill,notify)));
        for(const [index,b] of [...categoryTools.children].entries()){b.setAttribute('aria-label',index===0?'全部展开':'全部折叠');b.title=b.getAttribute('aria-label');b.replaceChildren(el('i',undefined,index===0?'fa-solid fa-angles-down':'fa-solid fa-angles-up'));}
        categoryTools.classList.add('spark-list-controls');
        const top=el('div',undefined,'spark-content-heading'),bar=el('div',undefined,'spark-library-searchbar'),secondary=el('div',undefined,'spark-library-secondary');top.append(selector,toggleLabel);bar.append(search,filterButton,add);filterFields.prepend(scope);filters.firstChild.hidden=true;filterFields.append(clearFilters);secondary.append(frequent,more.menu,categoryTools);tools.replaceChildren(top,info,bar,filters,secondary);
    }
    return {render,setData,editSkill,actions,tools,batchBar,currentPack,browse,finalizeToolbar,setModel(id){modelId=id;}};
}
