import { generationModel, resolveVersion, matchTags } from './model-versions.js';
import { KEY, DEFAULT_PROMPTS, migrateDefaults, migrateAnalysisPrompts } from './core.js';
import { PROMPT_GROUPS, PROMPT_LABELS, taskPromptsMarkdown } from './creative-debug.js';
import { Workflow } from './workflow.js';
import { Worldbook } from './worldbook.js';
import { RegenerateRecovery } from './recovery.js';
import { createPanelHost } from './panel-host.js';
import { getViewState } from './view-state.js';
import { installFeatures } from './features.js';
import { DEFAULT_PLANNER_PRESET } from './planner-context.js';
import { installDiscoverySettings } from './discovery-settings.js';
import { action, editDialog, fullTextEditor, insertionTag, INSERT_POSITIONS, copyTextWithFeedback, headerActions } from './editor.js';
import { hasEcot } from './ecot.js';
import { choiceControl, selectRoundMaterial } from './selection-state.js';
import { installTextTools } from './text-tools.js';
import { moreMenu, installMenuDismissal, bindMaterialChip, matchesMaterialFilters, selectVisibleMaterials, syncControlColors } from './ui.js';
import { installCurrentWorkspace } from './current-workspace.js';
import { installRequestObserver } from './request-observer.js';
import { showRunDiagnostics } from './run-diagnostics.js';
import { selectedEntryActions } from './selected-entry.js';
import { installSettingsDirectory } from './settings-directory.js';
import { UI_REGIONS, createRenderScheduler, settingsChanges, settingsRegions } from './render-scheduler.js';
import { measureRender, renderPerformance } from './render-performance.js';

const context = () => SillyTavern.getContext();
const settings = () => context().extensionSettings[KEY];
const c = context();
c.extensionSettings[KEY] ??= {};
const config = settings();
const defaultsChanged=migrateDefaults(config);
for (const [key, value] of Object.entries({ enabled: false, autoContinue: true, world: '', reasoningLimit: 5, timeout: 120, maxTokens: 32768, contextMode: 'native', plannerPreset: DEFAULT_PLANNER_PRESET })) {
    config[key] ??= value;
}
config.prompts = { ...DEFAULT_PROMPTS, ...config.prompts };
const analysisPromptsChanged=migrateAnalysisPrompts(config);
if(defaultsChanged || analysisPromptsChanged) c.saveSettingsDebounced();
if(!config.runMode){config.runMode=config.autoContinue===false?'review':'auto';c.saveSettingsDebounced();}

const panel = document.createElement('div');
panel.id = 'spark-planner';
panel.className = 'spark-planner';
// This is constant markup. All model/user text below uses textContent/value.
panel.innerHTML = `<div class="spark-shell"><header class="spark-head"><div><div class="spark-title-line"><strong>火花规划器</strong><button type="button" class="spark-button spark-small spark-model-badge" data-model-badge aria-label="查看当前 Generation 模型匹配详情">通用</button></div></div><button type="button" class="spark-button spark-close" data-close autofocus aria-label="关闭火花规划器">关闭</button></header>
<div class="spark-notice" role="status" aria-live="polite" data-notice hidden></div><div class="spark-tabs" role="tablist" aria-label="火花规划器页面">
<button type="button" class="spark-button" id="spark-tab-current" role="tab" aria-selected="true" aria-controls="spark-page-current" data-tab="current">当前</button>
<button type="button" class="spark-button" id="spark-tab-history" role="tab" aria-selected="false" aria-controls="spark-page-history" tabindex="-1" data-tab="history">历史</button>
<button type="button" class="spark-button" id="spark-tab-library" role="tab" aria-selected="false" aria-controls="spark-page-library" tabindex="-1" data-tab="library">创作库</button>
<button type="button" class="spark-button" id="spark-tab-settings" role="tab" aria-selected="false" aria-controls="spark-page-settings" tabindex="-1" data-tab="settings">设置</button></div>
<section id="spark-page-current" class="spark-page" role="tabpanel" aria-labelledby="spark-tab-current" data-page="current">
<div class="spark-card spark-run-bar"><label class="spark-config-row spark-master"><span>启用规划器</span><input type="checkbox" class="spark-switch" role="switch" data-setting="enabled"></label><div class="spark-config-row"><span>运行模式</span><div class="spark-mode-switch" data-mode-switch role="group" aria-label="运行模式"></div><select data-setting="runMode" aria-label="运行模式" hidden><option value="auto">自动规划</option><option value="review">审核后生成</option><option value="manual">手动编排</option></select></div><div class="spark-status" role="status" aria-live="polite"><strong data-phase>未启用</strong><small data-draft-state hidden>有未应用修改</small><p data-status></p></div></div>
<div class="spark-card spark-current-content"><div data-turn-selection><div class="spark-section-title spark-content-heading"><span>本轮选材 <small data-selection-count>0 项</small></span></div><div class="spark-chips" data-selected></div><details class="spark-fold spark-choice-fold"><summary>调整选材</summary><div class="spark-fold-body"><input type="search" data-choice-search aria-label="搜索本轮条目" placeholder="搜索素材标题、条件、分类或创作包"><div data-choices></div></div></details></div><section data-guidance-workspace></section><p class="spark-hint" data-plan-summary>本轮尚无已应用规划。</p>
<p class="spark-hint" data-unavailable-summary hidden></p>
<div class="spark-actions spark-main-actions"><button type="button" class="spark-button spark-primary" data-action="apply" hidden>应用本轮方案</button><button type="button" class="spark-button spark-primary" data-action="resume" hidden>继续生成正文</button><button type="button" class="spark-button" data-action="cancel" hidden>停止本次运行</button><button type="button" class="spark-button" data-action="clear" hidden>清空本轮方案</button></div>
<div class="spark-text-actions" data-more><button type="button" class="spark-button spark-small spark-text-button" data-action="only">仅规划</button><button type="button" class="spark-button spark-small spark-text-button" data-action="replan">重新规划</button><button type="button" class="spark-button spark-small spark-text-button" data-action="restore">恢复原选择</button><button type="button" class="spark-button spark-small spark-text-button" data-action="raw">查看原始输出</button></div>
<details class="spark-fold spark-debug" data-current-debug hidden><summary>Planner 原始输出</summary><div class="spark-fold-body"><pre data-raw></pre><button type="button" class="spark-button spark-text-button" data-action="copy-raw">复制原始输出</button></div></details></div></section>
<section id="spark-page-history" class="spark-page" role="tabpanel" aria-labelledby="spark-tab-history" data-page="history" hidden><div class="spark-card"><div class="spark-section-title">历史</div><p class="spark-hint">正在读取当前聊天最近 50 次规划。</p></div></section>
<section id="spark-page-library" class="spark-page" role="tabpanel" aria-labelledby="spark-tab-library" data-page="library" hidden>
<div data-library-list></div></section>
<section id="spark-page-settings" class="spark-page" role="tabpanel" aria-labelledby="spark-tab-settings" data-page="settings" hidden>
<details class="spark-card spark-fold"><summary>世界书绑定</summary><div class="spark-fold-body"><label>绑定世界书<select data-world></select></label><div class="spark-actions"><button type="button" class="spark-button" data-action="refresh">刷新列表</button><button type="button" class="spark-button" data-action="open">打开世界书编辑器</button></div><label>新建专用世界书名称<input data-book-name value="火花规划器素材"></label><button type="button" class="spark-button spark-primary" data-action="create">创建并绑定</button><p class="spark-hint">仅管理本插件条目。镜像保持原生禁用，仅在本次生成扫描中启用。</p></div></details>
<details class="spark-card spark-fold"><summary>Planner 参数</summary><div class="spark-fold-body"><label>Planner 上下文模式<select data-setting="contextMode"><option value="native">模式一：沿用酒馆预设（默认）</option><option value="standalone">模式二：独立默认预设</option></select></label><div data-planner-preset-row hidden class="spark-setting-row"><div><strong>独立 Planner 基础预设</strong><p class="spark-text-preview" data-preset-preview></p></div><button type="button" class="spark-button spark-small" data-edit-preset>编辑</button></div><label>Reasoning Skill 上限<input type="number" min="0" max="50" data-setting="reasoningLimit"></label><label>最大输出 Token<input type="number" min="64" max="52000" data-setting="maxTokens"></label><label>超时（秒）<input type="number" min="5" max="600" data-setting="timeout"></label></div></details>
<details class="spark-card spark-fold"><summary>本轮分析</summary><div class="spark-fold-body"><div class="spark-setting-row"><span>本轮分析插入位置 <small data-discovery-insertion-summary></small></span><button type="button" class="spark-button spark-small" data-discovery-edit>编辑</button></div></div></details>
<details class="spark-card spark-fold"><summary>任务提示词</summary><div class="spark-fold-body"><div data-prompts></div><button type="button" class="spark-button" data-action="defaults">恢复默认文案</button></div></details></section></div>`;
let selectionContainer;
const find = selector => panel.querySelector(selector) || selectionContainer?.querySelector(selector);
const runFooter=document.createElement('footer');runFooter.className='spark-run-footer';
const runFooterMeta=document.createElement('div');runFooterMeta.className='spark-footer-meta';runFooterMeta.append(find('.spark-status'));
runFooter.append(runFooterMeta,find('.spark-main-actions'),find('[data-more]'));find('.spark-shell').append(runFooter);
for(const [action,label] of [['regenerate-story','仅重生成正文'],['replan-generate','重新规划并生成']]){const button=document.createElement('button');button.type='button';button.className='spark-button spark-small spark-text-button';button.dataset.action=action;button.textContent=label;find('[data-more]').append(button);}
const policyBar=document.createElement('div');policyBar.className='spark-text-actions';policyBar.dataset.policyBar='';
const policySummary=document.createElement('small');policySummary.dataset.policySummary='';
const clearPolicy=document.createElement('button');clearPolicy.type='button';clearPolicy.className='spark-button spark-small';clearPolicy.textContent='清空本轮必选 / 排除';clearPolicy.dataset.action='clear-policy';policyBar.append(policySummary,clearPolicy);find('[data-turn-selection]').append(policyBar);
find('[data-world]').closest('details').querySelector('summary').textContent='世界书注入配置';
const bindingNote=document.createElement('p');bindingNote.className='spark-hint';bindingNote.textContent='所有创作包共用这份世界书，资产正文也保存在其中。切换绑定会切换资产来源，原世界书保留；不会自动搬移内容。';find('[data-world]').closest('.spark-fold-body').prepend(bindingNote);
const carrierStatus=document.createElement('p');carrierStatus.className='spark-hint';carrierStatus.dataset.carrierStatus='';find('[data-page=settings]').prepend(carrierStatus);
let activePage='current',settingsSnapshot=settingsChanges(null,settings()).next,modelSignature,themeDirty=true;
const panelVisible=()=>host.isOpen();
const regionVisible=region=>panelVisible() && (['badge','theme'].includes(region) || (region==='view' && activePage==='current') || region===activePage || (activePage==='library' && region==='modules' && !find('[data-library-modules]').hidden));
const renderQueue=createRenderScheduler({visible:region=>regionVisible(region) && !(region==='library' && find('[data-library-assets]')?.hidden),render:renderVisible,onError:e=>notify(e.message,true)});
globalThis.sparkPlannerPerformance=renderPerformance;
function renderPlan(reason='content-change',regions=UI_REGIONS){
    settingsSnapshot=settingsChanges(null,settings()).next;
    return renderQueue.request(reason,regions);
}
function syncView(){void renderQueue.request('state',['view']);}
async function renderVisible(regions,reason){
    // Read the theme before DOM writes, never during ordinary status refreshes.
    if(themeDirty){syncControlColors(panel);themeDirty=false;}
    if(Date.now()>=noticeUntil && !find('[data-notice]').hidden)find('[data-notice]').hidden=true;
    if(regionVisible('view') && ![...regions].every(region=>region==='theme')){
        if(regions.has('current'))view.dirty=flow.current()?.applied===false;
        measureRender('syncView',reason,updateView);
    }
    if(regions.has('badge')){const model=await generationModel(context);if(!panelVisible())return;modelSignature=JSON.stringify(model);renderModelBadge(model,settings().modelTags || []);}
    if(regions.has('current') && regionVisible('current'))await measureRender('renderPlan',reason,()=>renderPlanContent());
    if(!panelVisible())return;
    if(regions.has('history') && regionVisible('history'))features.renderHistory(reason);
    if(['library','modules','settings'].some(region=>regions.has(region) && regionVisible(region))){
        const binding=JSON.stringify([flow.chatKey(),settings().world]);let skills=[],ready=true;
        try{if(regions.has('library') || regions.has('modules'))await flow.loadPackState();if(regions.has('library') && settings().world)skills=await world.skills();}
        catch(e){ready=false;if(!carrierStatus.closest('[hidden]'))carrierStatus.textContent='绑定世界书不存在或无法读取：'+e.message;}
        if(!panelVisible() || binding!==JSON.stringify([flow.chatKey(),settings().world]))return;
        await measureRender('features.render',reason,()=>features.render(skills,ready,reason,regions));
        if(regions.has('settings') && regionVisible('settings')){
            if(!find('[data-world]').closest('[hidden]'))refreshBooks();settingsDirectory.render();
            for(const input of panel.querySelectorAll('[data-setting]'))if(!input.closest('[hidden]') && document.activeElement!==input){const value=settings()[input.dataset.setting];if(input.type==='checkbox')input.checked=value;else if(input.value!==String(value))input.value=value;}
            const parameters=find('[data-planner-preset-row]');if(!parameters.closest('[data-settings-detail]').hidden)parameters.hidden=settings().contextMode!=='standalone';
            if(!find('[data-discovery-insertion-summary]').closest('[hidden]'))await renderDiscoverySettings();
            if(!carrierStatus.closest('[hidden]')){
                try{if(settings().world)await world.read();if(regionVisible('settings') && !carrierStatus.closest('[hidden]'))carrierStatus.textContent=flow.syncError?'镜像同步异常：'+flow.syncError:settings().world?'注入载体已就绪':'尚未配置注入载体';}
                catch(e){if(!carrierStatus.closest('[hidden]'))carrierStatus.textContent='绑定世界书不存在或无法读取：'+e.message;}
            }
        }
    }
}
const view = { phase: null, active: false, error: false, notice: '', dirty: false, received: false, execution: 0 };
let noticeTimer,noticeUntil=0;
const notify = (message, error = false) => {
    noticeUntil=0;
    view.notice = error ? message : ''; view.error = error;
    if(panelVisible())find('[data-notice]').hidden=true;
    syncView();
    clearTimeout(noticeTimer);
    if(panelVisible() && !error && !['Planner 执行中…','等待审核'].includes(message)){find('[data-notice]').textContent=message;find('[data-notice]').hidden=false;noticeUntil=Date.now()+1600;noticeTimer=setTimeout(()=>{noticeUntil=0;if(panelVisible())find('[data-notice]').hidden=true;},1600);}
    if (['规划已应用','Planner 执行中…','等待审核'].includes(message)) void renderPlan('workflow-notification').catch(e => notify(e.message, true));
};
const world = new Worldbook(context, settings);
const flow = new Workflow(context, settings, world, notify);
const renderDiscoverySettings = installDiscoverySettings(panel, context, settings, world, flow, notify);
const workspace=installCurrentWorkspace(panel,context,settings,flow,renderPlan,notify);
installRequestObserver(flow);installMenuDismissal();
const recovery = new RegenerateRecovery(context, () => flow.chatKey(), () => settings().enabled, notify);
const themeObserver=new MutationObserver(()=>{themeDirty=true;void renderQueue.request('theme-change',['theme']);});
const host = createPanelHost(panel, context, () => {
    themeDirty=true;
    themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['style','class']});
    themeObserver.observe(document.body,{attributes:true,attributeFilter:['style']});
    void renderPlan('panel-open').catch(e => notify(e.message, true));
},()=>themeObserver.disconnect());
const features = installFeatures(panel,context,settings,world,flow,renderPlan,notify,async id=>{await host.close();const located=await world.open(id);if(!located)notify('已打开对应世界书；当前原生界面未能定位此条目');});
const settingsDirectory=installSettingsDirectory(panel,settings);
const runMore=moreMenu('更多');runMore.content.append(...find('[data-more]').children);find('[data-more]').replaceWith(runMore.menu);runMore.menu.dataset.more='';
runFooterMeta.append(runMore.menu);
for(const name of ['only','replan','replan-generate','regenerate-story'])find('.spark-main-actions').append(find(`[data-action=${name}]`));
find('[data-action=regenerate-story]').textContent='仅生成';
const inheritLabel=document.createElement('label');inheritLabel.className='spark-config-row spark-inherit-row';
const inherit=document.createElement('input');inherit.type='checkbox';inherit.className='spark-switch';inherit.setAttribute('role','switch');inheritLabel.append(inherit,document.createTextNode('后续轮次沿用当前编排'));find('.spark-run-bar').append(inheritLabel);
inherit.addEventListener('change',()=>{flow.store().inheritManual=inherit.checked;context().saveMetadataDebounced();});
for(const [value,text] of [['auto','自动规划'],['review','审核后生成'],['manual','手动编排']]){const button=document.createElement('button');button.type='button';button.className='spark-button';button.textContent=text;button.dataset.mode=value;button.addEventListener('click',()=>{const select=find('[data-setting=runMode]');if(select.value===value)return;select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));});find('[data-mode-switch]').append(button);}
const diagnostics=document.createElement('button');diagnostics.type='button';diagnostics.className='spark-button';diagnostics.dataset.action='request';diagnostics.textContent='本轮运行诊断';runMore.content.append(diagnostics);
find('[data-action=raw]').remove();const clearScheme=find('[data-action=clear]');clearScheme.classList.add('spark-danger');runMore.content.append(clearScheme);
const selectionFold=find('.spark-choice-fold'),selectionBody=selectionFold.querySelector('.spark-fold-body');selectionContainer=selectionBody;selectionFold.hidden=true;
const choiceRecords=new Map();
const selectionNodes=selector=>selector==='[data-id]' || selector==='[data-id]:checked'?[...choiceRecords.values()].map(item=>item.check).filter(check=>selector==='[data-id]' || check.checked):selectionContainer.querySelectorAll(selector);
const adjustSelection=document.createElement('button');adjustSelection.type='button';adjustSelection.className='spark-button spark-text-button';adjustSelection.textContent='调整选材';adjustSelection.dataset.adjustSelection='';
find('[data-turn-selection] > .spark-section-title').append(adjustSelection);
const selectionFooter=document.createElement('div');selectionFooter.className='spark-selection-footer';selectionFooter.setAttribute('aria-live','polite');
const selectionTray=document.createElement('div');selectionTray.className='spark-selection-tray';
const trayHeading=document.createElement('div');trayHeading.className='spark-content-heading';
const trayCount=document.createElement('span'),trayItems=document.createElement('div');trayItems.className='spark-chips';trayItems.dataset.pickerSelected='';
const clearSelection=action('清空已选',()=>{for(const check of selectionNodes('[data-id]')){if(flow.policies()[check.dataset.id]==='required')flow.setTurnPolicy(check.dataset.id,'auto',check.dataset.type);check.checked=false;}saveDraftFromControls();renderSelected();});clearSelection.dataset.clearSelection='';trayHeading.append(trayCount,clearSelection);selectionTray.append(trayHeading,trayItems);
let selectionOpen=false,selectionPopup;
adjustSelection.addEventListener('click',()=>void editDialog(context,{title:'本轮选材',size:'work',readOnly:true,label:'确认并返回',submit:()=>{},fields:{},notify,setup:({body,popup,form})=>{
    popup.dlg.classList.add('spark-selection-dialog');selectionOpen=true;selectionPopup=popup;choiceExpanded.clear();choiceFilteredCollapsed.clear();choiceFilterKey='';
    body.before(selectionTray);body.append(selectionBody);form.append(selectionFooter);filterChoices();renderPickerSelected();
},}).catch(e=>notify(e.message,true)).finally(()=>{selectionOpen=false;selectionPopup=null;selectionFold.append(selectionBody);selectionBody.append(selectionFooter);selectionTray.remove();}));
const selectionHelp=document.createElement('details');selectionHelp.className='spark-selection-help';const helpTitle=document.createElement('summary');helpTitle.textContent='?';helpTitle.setAttribute('aria-label','选材策略说明');const helpText=document.createElement('p');helpText.textContent='自动：由 Planner 判断；必选：强制装配；排除：禁止装配。必选／排除同步调整当前草稿，正文成功后清空策略。批量操作仅作用于当前可见素材。';selectionHelp.append(helpTitle,helpText);
globalThis.sparkPlannerIntercept = async (...args) => {
    // Observe our interceptor's completion: paused/failed Quiet calls do not always
    // emit another GENERATION_ENDED. Forward abort and return values unchanged.
    let aborted = false;
    const execution=view.execution;
    const abort = args[2];
    args[2] = (...values) => { aborted = true; return abort(...values); };
    try { return await flow.intercept(...args); }
    finally {
        if (execution===view.execution && !flow.run && args[3] !== 'quiet') {
            if (aborted || view.phase === 'planning') view.phase = null;
            if (aborted) view.active = false;
            if(aborted && !flow.pending)await flow.settleReply(false);
            syncView();
        }
    }
};

let promptDisposables=[];
function renderPrompts() {
    for(const item of promptDisposables)item.dispose();promptDisposables=[];
    const box = find('[data-prompts]');
    box.replaceChildren();
    const hint=document.createElement('p');hint.className='spark-hint';hint.textContent='展开后直接编辑，修改自动保存。恢复默认文案前会再次确认。';box.append(hint);
    for(const [name,keys] of PROMPT_GROUPS){
        const group=document.createElement('details');group.className='spark-prompt-group';const summary=document.createElement('summary');summary.textContent=name;group.append(summary);box.append(group);
        let mounted=false;group.addEventListener('toggle',()=>{if(!group.open || mounted)return;mounted=true;
            for(const key of keys){
                const row=document.createElement('details');row.className='spark-prompt-section';row.dataset.promptKey=key;
                const title=document.createElement('summary');title.textContent=PROMPT_LABELS[key];row.append(title);group.append(row);
                let input;row.addEventListener('toggle',()=>{if(!row.open || input)return;
                    input=document.createElement('textarea');input.rows=6;input.value=settings().prompts[key];input.setAttribute('aria-label',PROMPT_LABELS[key]);
                    input.addEventListener('input',()=>{settings().prompts[key]=input.value;context().saveSettingsDebounced();});row.append(input);
                    promptDisposables.push(installTextTools(input,context,{target:'planner',key:`prompt:${key}`,expand:()=>void fullTextEditor(context,{title:PROMPT_LABELS[key],input})}));
                });
            }
        });
    }
}

const promptHeading=find('[data-settings-detail="Planner 任务提示词"] .spark-page-navigation');
promptHeading.classList.add('spark-content-heading');
const copyPrompts=action('复制全部',()=>{const drafts=Object.fromEntries([...panel.querySelectorAll('[data-prompt-key]')].filter(row=>row.querySelector('textarea')).map(row=>[row.dataset.promptKey,row.querySelector('textarea').value]));return copyTextWithFeedback(context,taskPromptsMarkdown(settings().prompts,drafts),notify,'Planner 任务提示词已复制');});
copyPrompts.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});headerActions(promptHeading).prepend(copyPrompts);
const trialBar=document.createElement('div');trialBar.className='spark-content-heading spark-trial-status';trialBar.hidden=true;
const trialTitle=document.createElement('span'),cancelTrial=action('取消试用',async()=>{try{flow.cancelTrial();await renderPlan();}catch(e){notify(e.message,true);}});trialBar.append(trialTitle,cancelTrial);find('[data-turn-selection]').before(trialBar);
let planRender = 0, displayedChoicesSignature,controlsRevision=0;
function renderModelBadge(model,tags) {
    const hits=matchTags(model.modelId,tags).sort((a,b)=>Number(b.priority || 0)-Number(a.priority || 0) || (a.id<b.id?-1:a.id>b.id?1:0));
    const badge=find('[data-model-badge]');badge.textContent=hits[0]?.name || '通用';badge.title='当前 Generation 模型：'+(hits[0]?.name || '通用')+' · 点击查看匹配详情';
}
find('[data-model-badge]').addEventListener('click',async()=>{
    const model=await generationModel(context),tags=settings().modelTags || [],hits=matchTags(model.modelId,tags);
    renderModelBadge(model,tags);
    await editDialog(context,{title:'当前 Generation 模型',readOnly:true,label:'返回',notify,fields:{
        model:{label:'实际模型 ID',type:'textarea',rows:2,value:model.modelId || model.diagnostic},
        matches:{label:'全部命中标签与匹配规则',type:'textarea',rows:4,value:hits.map(t=>t.name+'（匹配优先级 '+Number(t.priority || 0)+'）\n'+t.groups.map(g=>g.join(' AND ')).join(' OR ')).join('\n\n') || '无命中标签（通用）'},
    }});
});
const choiceExpanded=new Set(),choiceFilteredCollapsed=new Set();let choicePackFilter=null,choicePackBinding='',choiceFilterKey='',choicePackSignature='';
const choiceFilters=document.createElement('div');choiceFilters.className='spark-choice-filters';
const choiceType=document.createElement('select'),choicePosition=document.createElement('select');choiceType.setAttribute('aria-label','筛选选材类型');choicePosition.setAttribute('aria-label','筛选选材插入位置');
for(const [select,options] of [[choiceType,[['','全部类型'],['reasoning','Reasoning Skill'],['spark','Spark']]],[choicePosition,[['','全部插入位置'],...INSERT_POSITIONS]]]){for(const [value,text] of options){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}select.addEventListener('change',filterChoices);choiceFilters.append(select);}
const choicePacks=document.createElement('div');choicePacks.className='spark-choice-packs';
const packHeading=document.createElement('div');packHeading.className='spark-content-heading';const packTitle=document.createElement('span');packTitle.textContent='创作包筛选';packTitle.title='只筛选显示，不改变聊天启用包或已选素材';
const packActions=document.createElement('div');packActions.className='spark-text-actions';
for(const [label,value] of [['全部',null],['取消全选',new Set()]]){const button=document.createElement('button');button.type='button';button.className='spark-button spark-text-button';button.textContent=label;button.addEventListener('click',()=>{choicePackFilter=value===null?null:new Set();drawChoicePacks();filterChoices();});packActions.append(button);}
packHeading.append(packTitle,packActions);const packTags=document.createElement('div');packTags.className='spark-pack-filter-tags';choicePacks.append(packHeading,packTags);
const choiceToolbar=document.createElement('div');choiceToolbar.className='spark-choice-toolbar';
const choiceEmpty=document.createElement('p');choiceEmpty.className='spark-hint';choiceEmpty.textContent='没有匹配的素材，可调整创作包或搜索条件。';choiceEmpty.hidden=true;find('[data-choices]').after(choiceEmpty);
const choiceVisible=document.createElement('small');choiceVisible.dataset.choiceVisible='';const bulkActions=document.createElement('div');bulkActions.className='spark-text-actions';
const bulkButtons=[];
for(const select of [true,false]){const button=document.createElement('button');button.type='button';button.className='spark-button spark-text-button';button.addEventListener('click',()=>bulkVisibleChoices(select));bulkActions.append(button);bulkButtons.push(button);}
bulkActions.append(selectionHelp);choiceToolbar.append(choiceVisible,bulkActions);
find('[data-choice-search]').after(choicePacks,choiceFilters,choiceToolbar);
find('[data-choice-search]').addEventListener('input',filterChoices);
function drawChoicePacks(){
    const binding=JSON.stringify([flow.chatKey(),settings().world]);
    if(choicePackBinding!==binding){choicePackBinding=binding;choicePackFilter=null;choiceExpanded.clear();choiceFilteredCollapsed.clear();choiceOnlySelected.checked=false;choiceSingle.checked=false;}
    const packs=(flow.packState?.packs || []).filter(p=>!flow.packReason(p.id));
    const ids=new Set(packs.map(p=>p.id));if(choicePackFilter!==null)choicePackFilter=new Set([...choicePackFilter].filter(id=>ids.has(id)));
    const signature=JSON.stringify(packs.map(p=>[p.id,p.name]));
    if(choicePackSignature!==signature){choicePackSignature=signature;packTags.replaceChildren();for(const pack of packs){const label=document.createElement('label');label.className='spark-pack-filter';const check=document.createElement('input');check.type='checkbox';check.dataset.choicePack=pack.id;check.setAttribute('aria-label','筛选创作包：'+pack.name);const text=document.createElement('span');text.textContent=pack.name;label.append(check,text);check.addEventListener('change',()=>{choicePackFilter ??= new Set(packs.map(p=>p.id));if(check.checked)choicePackFilter.add(pack.id);else choicePackFilter.delete(pack.id);drawChoicePacks();filterChoices();});packTags.append(label);}}
    for(const check of packTags.querySelectorAll('input')){check.checked=choicePackFilter===null || choicePackFilter.has(check.dataset.choicePack);check.closest('label').dataset.checked=String(check.checked);}
}
const choiceOnlySelected=document.createElement('input'),choiceSingle=document.createElement('input');
for(const [input,title] of [[choiceOnlySelected,'仅看已选'],[choiceSingle,'单项测试']]){
    input.type='checkbox';input.setAttribute('aria-label',title);const label=document.createElement('label');label.className='spark-inline-toggle';label.append(input,document.createTextNode(title));choiceFilters.append(label);input.addEventListener('change',filterChoices);
}
const expandTools=document.createElement('div');expandTools.className='spark-text-actions';
for(const [text,open] of [['全部展开',true],['全部折叠',false]])expandTools.append(action(text,()=>{
    const filtering=choicesFiltering();
    for(const group of selectionNodes('[data-choice-category]'))if(!group.hidden){const name=group.dataset.choiceCategory;if(filtering){if(open)choiceFilteredCollapsed.delete(name);else choiceFilteredCollapsed.add(name);}else{if(open)choiceExpanded.add(name);else choiceExpanded.delete(name);}}
    filterChoices();
}));find('[data-choices]').before(expandTools);
function choicesFiltering(){return !!(find('[data-choice-search]').value.trim() || choiceType.value || choicePosition.value || choicePackFilter!==null || choiceOnlySelected.checked);}
function matchesChoice(item){
    const availablePacks=new Set((flow.packState?.packs || []).filter(p=>!flow.packReason(p.id)).map(p=>p.id));
    return (!choiceOnlySelected.checked || item.check.checked) && matchesMaterialFilters({search:item.dataset.choiceSearchText,type:item.dataset.choiceType,position:item.dataset.position,packId:item.dataset.packId},{query:find('[data-choice-search]').value.trim().toLocaleLowerCase(),type:choiceType.value,position:choicePosition.value,packIds:choicePackFilter===null?availablePacks:choicePackFilter});
}
function visibleChoiceItems(){return [...choiceRecords.values()].filter(matchesChoice).map(item=>({id:item.check.dataset.id,type:item.check.dataset.type,unavailable:item.check.dataset.unavailable==='true',check:item.check}));}
function changeRoundChoice(id,value){
    const checks=selectionNodes('[data-id]');
    const target=checks.find(check=>check.dataset.id===id);if(!target || (value && target.dataset.unavailable==='true')){notify('只能选择当前可用的条目',true);return;}
    if(choiceSingle.checked && value)for(const check of checks)if(check.dataset.id!==id && flow.policies()[check.dataset.id]==='required')flow.setTurnPolicy(check.dataset.id,'auto',check.dataset.type);
    if(!selectRoundMaterial(checks,id,value,choiceSingle.checked)){notify('只能选择当前可用的条目',true);return;}
    saveDraftFromControls();renderSelected();
}
function bulkVisibleChoices(select){
    if(!settings().enabled)return;
    const visible=visibleChoiceItems();
    if(flow.mode()==='manual'){
        const selected={reasoning:[],spark:[]};for(const check of selectionNodes('[data-id]:checked'))selected[check.dataset.type].push(check.dataset.id);
        const next=selectVisibleMaterials(selected,visible,select);for(const check of selectionNodes('[data-id]'))check.checked=next[check.dataset.type].includes(check.dataset.id);
        saveDraftFromControls();renderSelected();
    } else {
        for(const item of visible)if(!select || (!item.unavailable && !item.check.dataset.snapshotAbsent))flow.setTurnPolicy(item.id,select?'required':'excluded',item.type);
        void renderPlan().catch(e=>notify(e.message,true));
    }
}
function drawChoiceGroup(group,items){
    if(!selectionOpen || !group.open)return;
    let position=0;
    for(const item of items){
        if(!matchesChoice(item)){if(item.node)item.node.hidden=true;continue;}
        const row=item.node ||= item.build();row.hidden=false;
        if(group.lastChild.children[position]!==row)group.lastChild.insertBefore(row,group.lastChild.children[position] || null);position++;
        row.querySelector('[data-policy-id]').value=flow.policies()[item.check.dataset.id] || 'auto';
    }
}
function renderPickerSelected(){
    if(!selectionOpen)return;
    const checks=selectionNodes('[data-id]:checked'),keep=new Set(checks.map(c=>c.dataset.id));
    for(const item of [...trayItems.children])if(!keep.has(item.dataset.pickerSelectedId))item.remove();
    for(const check of checks){
        let item=[...trayItems.children].find(n=>n.dataset.pickerSelectedId===check.dataset.id);
        if(!item){item=document.createElement('span');item.className='spark-selected-item';item.dataset.pickerSelectedId=check.dataset.id;
            const title=action('',()=>choiceRecords.get(check.dataset.id)?.check.sparkActions.view()),remove=action('×',()=>{if(flow.policies()[check.dataset.id]==='required')flow.setTurnPolicy(check.dataset.id,'auto',check.dataset.type);changeRoundChoice(check.dataset.id,false);});
            title.dataset.skillType=check.dataset.type;item.append(title,remove);trayItems.append(item);
        }
        item.firstChild.textContent=check.dataset.skillTitle;item.lastChild.setAttribute('aria-label','取消选择：'+check.dataset.skillTitle);
    }
    trayCount.textContent=`已选 ${checks.length} 项`;clearSelection.disabled=!checks.length;
}
function filterChoices(){
    const filtering=choicesFiltering();
    const key=JSON.stringify([find('[data-choice-search]').value.trim(),choiceType.value,choicePosition.value,choiceOnlySelected.checked,choicePackFilter===null?null:[...choicePackFilter].sort()]);
    if(choiceFilterKey!==key){choiceFilterKey=key;choiceFilteredCollapsed.clear();}
    let visibleTotal=0;
    const byCategory=new Map();for(const item of choiceRecords.values()){if(!byCategory.has(item.category))byCategory.set(item.category,[]);byCategory.get(item.category).push(item);}
    for(const group of selectionNodes('[data-choice-category]')){
        const name=group.dataset.choiceCategory,items=byCategory.get(name) || [],visible=items.filter(matchesChoice).length;
        visibleTotal+=visible;group.hidden=!visible;group.open=filtering?!!visible && !choiceFilteredCollapsed.has(name):choiceExpanded.has(name);
        group.dataset.filtering=String(filtering);group.firstChild.textContent=`${name} · ${items.length} 项 · 已选 ${items.filter(item=>item.check.checked).length}`;
        drawChoiceGroup(group,items);
    }
    const total=selectionNodes('[data-id]:checked').length;selectionFooter.textContent=`全部已选 ${total} 项 · 返回后应用本轮方案`;choiceVisible.textContent=`当前显示 ${visibleTotal} 项`;
    choiceEmpty.hidden=!!visibleTotal || !choiceRecords.size;
    const manual=flow.mode()==='manual';bulkButtons[0].textContent=manual?'全选匹配素材':'匹配素材全部必选';bulkButtons[1].textContent=manual?'取消选择匹配素材':'匹配素材全部排除';
    for(const button of bulkButtons)button.disabled=!settings().enabled || !visibleTotal;
    bulkButtons[0].hidden=choiceSingle.checked;
    selectionHelp.hidden=manual;if(manual)selectionHelp.open=false;
    renderPickerSelected();
}
let currentSignature;
async function renderPlanContent() {
    const render = ++planRender,binding=JSON.stringify([flow.chatKey(),settings().world]);
    const valid=()=>render===planRender && regionVisible('current') && binding===JSON.stringify([flow.chatKey(),settings().world]);
    const model=await generationModel(context),tags=settings().modelTags || [];
    if(!valid())return;
    let carrierReady=true;
    try {await flow.loadPackState();}
    catch(e){carrierReady=false;flow.packState=null;}
    let skills=[];
    try {skills=settings().world && carrierReady?await world.skills():[];}
    catch(e){carrierReady=false;flow.packState=null;}
    if(!valid())return;
    const plan=flow.current(),revision=plan?.revision;
    trialBar.hidden=!flow.trial();trialTitle.textContent=flow.trial()?'本次试用：'+flow.trial().title:'';
    adjustSelection.hidden=!!flow.trial();cancelTrial.disabled=!!flow.active || !!flow.launching;
    const record=flow.store().history.find(r=>r.generation?.chat===flow.chatKey() && r.generation.turn===plan?.turn);
    const signature=JSON.stringify([flow.chatKey(),settings().world,model,tags,skills,flow.packState,flow.store().enabledPackIds,plan,record?.generation,flow.policies(),flow.mode(),settings().enabled]);
    if(currentSignature===signature){workspace.refreshMaterials();return;}
    const box=find('[data-choices]');
    const currentSkills=skills.filter(s=>!flow.packReason(s.packId) || [...(plan?.selected.reasoning || []),...(plan?.selected.spark || [])].includes(s.id));
    const selectedIds=new Set([...(plan?.selected.reasoning || []),...(plan?.selected.spark || [])]);
    for(const entry of plan?.entries || []) {
        const meta=entry[KEY];
        if(meta?.kind==='skill' && selectedIds.has(meta.id) && !skills.some(s=>s.id===meta.id)) currentSkills.push({id:meta.id,packId:meta.packId,type:meta.type,title:entry.comment || '历史条目',body:entry.content,recommendation:meta.recommendation,versions:meta.versions,native:entry,category:meta.category || '历史快照',fromSnapshot:true});
    }
    const categoryGroups=new Map([...box.querySelectorAll(':scope > [data-choice-category]')].map(node=>[node.dataset.choiceCategory,node]));
    const diagnosticEntries=plan && carrierReady && settings().world?await world.entries():[];
    const effectivePlan=plan?{...plan,entries:flow.effectiveEntries(plan.entries || [],diagnosticEntries)}:null;
    if(!valid() || flow.current()?.id!==plan?.id || flow.current()?.revision!==revision)return;
    const diagnostics=plan?.frozenInjection?{...plan.frozenInjection.model,skills:[]}:plan?flow.resolveEntries(effectivePlan,model,tags,diagnosticEntries).resolution:null;
    const unavailable=diagnostics?.skills.filter(s=>s.reason) || [];
    const currentPage=find('[data-page=current]'),scroll=currentPage.scrollTop,selectionScroll=selectionBody.parentElement.scrollTop;
    view.dirty=plan?.applied===false;
    workspace.render(plan,record);features.renderOverview(skills);drawChoicePacks();
    find('[data-plan-summary]').hidden=true;
    const raw=plan?.raw || '';if(find('[data-raw]').textContent!==raw)find('[data-raw]').textContent=raw;
    find('[data-current-debug]').hidden=!raw.trim();
    find('[data-unavailable-summary]').textContent=unavailable.length?'保留当前选择；实际生成将跳过：'+unavailable.map(s=>`${s.title || s.id}（${s.reason}）`).join('；'):'';
    find('[data-unavailable-summary]').hidden=!unavailable.length;
    const choicesSignature=JSON.stringify([flow.chatKey(),settings().world,model.modelId,tags,currentSkills,flow.store().enabledPackIds,plan?.id,plan?.revision,plan?.selected,flow.policies(),flow.mode()]);
    if(choicesSignature!==displayedChoicesSignature){displayedChoicesSignature=choicesSignature;controlsRevision++;
    const oldRows=new Map(choiceRecords),retained=new Set();
    for(const hint of box.querySelectorAll(':scope > .spark-hint'))hint.remove();
    for(const source of currentSkills.sort((a,b)=>(a.type==='reasoning'?0:1)-(b.type==='reasoning'?0:1))) {
        const skill=source;
        const historical=plan?.frozenInjection?.items.find(i=>i.kind==='skill' && i.id===skill.id);
        const historicalEcot=plan?.frozenInjection?.items.find(i=>i.kind==='ecot' && i.skillId===skill.id);
        const r=historical?{version:{id:historical.versionId,body:historical.content,ecotEnabled:!!historicalEcot,ecotText:historicalEcot?.content,ecotOutlet:historicalEcot?.entry?.outletName},label:historical.versionLabel}:resolveVersion(skill,model.modelId,tags), unavailable=!historical && (!r.version || skill.enabled===false || skill.fromSnapshot || !!flow.packReason(skill.packId));
        let group=categoryGroups.get(skill.category || '未分类');
        if(!group){
            group=document.createElement('details');group.className='spark-fold spark-category';group.dataset.choiceCategory=skill.category || '未分类';
            const summary=document.createElement('summary'),items=document.createElement('div');items.className='spark-category-items';group.append(summary,items);box.append(group);categoryGroups.set(group.dataset.choiceCategory,group);

            summary.addEventListener('click',event=>{event.preventDefault();group.open=!group.open;const name=group.dataset.choiceCategory;if(group.dataset.filtering==='true'){if(group.open)choiceFilteredCollapsed.delete(name);else choiceFilteredCollapsed.add(name);}else{if(group.open)choiceExpanded.add(name);else choiceExpanded.delete(name);}filterChoices();});
        }
        const packName=flow.packState?.packs.find(p=>p.id===skill.packId)?.name || '';
        const rowSignature=JSON.stringify([skill,model.modelId,tags,flow.mode(),historical,historicalEcot,!!plan?.frozenInjection,flow.packReason(skill.packId),packName]);
        const previous=oldRows.get(skill.id);retained.add(skill.id);
        if(previous?.sparkSignature===rowSignature){previous.check.checked=selectedIds.has(skill.id);continue;}
        previous?.node?.sparkDispose?.();previous?.node?.remove();
        const row={dataset:{},category:skill.category || '未分类'};row.dataset.choiceSearchText=[skill.title,r.version?.recommendation,skill.category,packName].join(' ').toLocaleLowerCase();
        const check=choiceControl({});row.check=check;check.dataset.id=skill.id;check.dataset.type=skill.type;check.dataset.unavailable=String(unavailable);
        check.dataset.unavailable=String(unavailable || (!!plan?.frozenInjection && !historical));check.disabled=!settings().enabled || check.dataset.unavailable==='true';check.checked=selectedIds.has(skill.id);check.dataset.skillTitle=skill.title;check.setAttribute('aria-label','本轮选择：'+skill.title);
        check.hidden=flow.mode()!=='manual';check.dataset.insertion=insertionTag(historical?.entry || skill.native);
        row.dataset.choiceType=skill.type;row.dataset.position=String((historical?.entry || skill.native)?.position ?? '');
        row.dataset.packId=skill.packId || '';if(plan?.frozenInjection && !historical)check.dataset.snapshotAbsent='true';
        const reason=plan?.frozenInjection && !historical?'历史快照中没有此素材':skill.fromSnapshot?'条目已删除或不在当前绑定世界书中':flow.packReason(skill.packId) || (skill.enabled===false?'条目已设为不可选':r.reason);
        check.dataset.ecot=String(hasEcot(skill,r.version) && !unavailable);
        const selection=()=>{
            const plan=flow.current();
            if(historical)return {used:{content:historical.content},versionId:historical.versionId,version:r.version,label:historical.versionLabel};
            const editingDraft=!!flow.pending || plan?.applied===false || plan?.next;
            const execution=!editingDraft && flow.lastActivation?.id===plan?.id?flow.lastActivation:null;
            const used=execution?.entries.find(e=>e[KEY]?.kind==='skill' && e[KEY].id===skill.id);
            const resolved=execution?.generationResolution.skills.find(s=>s.id===skill.id);
            const planned=!editingDraft?plan?.modelResolution?.skills?.find(s=>(s.skillId || s.id)===skill.id):null;
            const versionId=resolved?.versionId || planned?.id || r.version?.id;
            const version=(used?.[KEY]?.versions || skill.versions)?.find(v=>v.id===versionId) || r.version;
            return {used,versionId,version,label:resolved?.label || planned?.label || r.label};
        };
        check.sparkActions={
            view:()=>{const {used,version,label}=selection();return editDialog(context,{title:skill.title,readOnly:true,label:'返回',notify,fields:{
                version:{label:'本轮适配版本',value:label || reason},
                recommendation:{label:'启用条件',type:'textarea',value:version?.recommendation || ''},
                body:{label:'正文',type:'textarea',value:used?.content ?? version?.body ?? ''},
                ...(hasEcot(skill,version)?{ecotText:{label:'ECoT 提问',type:'textarea',value:version.ecotText},ecotOutlet:{label:'Outlet 锚点',value:version.ecotOutlet || 'EcoT'}}:{}),
            }});},
            edit:async()=>{try{if(await features.editSkill(skill.id,selection().versionId))await selectionPopup?.completeCancelled();}catch(e){notify(e.message,true);}},
        };
        row.sparkSignature=rowSignature;
        row.build=()=>{
            const row=document.createElement('div');row.className='spark-choice-row';
            const policy=document.createElement('select');policy.dataset.policyId=skill.id;policy.setAttribute('aria-label','本轮选择策略：'+skill.title);
            for(const [value,text] of [['auto','自动'],['required','必选'],['excluded','排除']]){const option=document.createElement('option');option.value=value;option.textContent=text;option.disabled=value==='required' && (unavailable || (!!plan?.frozenInjection && !historical));policy.append(option);}
            policy.value=flow.policies()[skill.id] || 'auto';policy.hidden=flow.mode()==='manual';
            policy.addEventListener('change',()=>{if(policy.value==='required' && choiceSingle.checked)changeRoundChoice(skill.id,true);flow.setTurnPolicy(skill.id,policy.value,skill.type);void renderPlan().catch(e=>notify(e.message,true));});
            const title=document.createElement('button');title.type='button';title.className='spark-button spark-title-button';title.textContent=skill.title;title.dataset.skillType=skill.type;
            title.title=[skill.type==='reasoning'?'Reasoning Skill':'火花',hasEcot(skill,r.version)?'含 ECoT':'',reason || r.label,r.warning].filter(Boolean).join(' · ');
            row.sparkDispose=selectedEntryActions(title,{view:()=>check.sparkActions.view(),edit:()=>check.sparkActions.edit()});
            const edit=document.createElement('button');edit.type='button';edit.className='spark-button spark-entry-edit';edit.textContent='✎';edit.setAttribute('aria-label','编辑：'+skill.title);edit.addEventListener('click',()=>void check.sparkActions.edit());
            const main=document.createElement('div');main.className='spark-choice-main';const detail=document.createElement('small');detail.textContent=[packName,check.dataset.insertion,reason].filter(Boolean).join(' · ');main.append(title,detail);
            const checkLabel=document.createElement('label');checkLabel.className='spark-choice-check';checkLabel.hidden=check.hidden;const input=document.createElement('input');input.type='checkbox';check.mount(input);input.addEventListener('change',event=>{event.stopPropagation();changeRoundChoice(skill.id,input.checked);});checkLabel.append(input);
            row.dataset.mode=flow.mode();row.append(checkLabel,main,policy,edit);return row;
        };
        choiceRecords.set(skill.id,row);
    }
    for(const [id,row] of oldRows)if(!retained.has(id)){row.node?.sparkDispose?.();row.node?.remove();choiceRecords.delete(id);}
    for(const [name,group] of categoryGroups)if(!currentSkills.some(skill=>(skill.category || '未分类')===name))group.remove();
    if(!currentSkills.length){const hint=document.createElement('p');hint.className='spark-hint';hint.textContent='暂无素材，请在创作库中录入。';box.append(hint);}
    }
    renderSelected();currentPage.scrollTop=scroll;selectionBody.parentElement.scrollTop=selectionScroll;currentSignature=signature;
}

let selectedDisposers=[];
function renderSelected() {
    filterChoices();
    const selected = find('[data-selected]'),checksById=new Map([...selectionNodes('[data-id]:checked')].map(check=>[check.dataset.id,check]));
    find('[data-selection-count]').textContent=`${checksById.size} 项 · 附加 ECoT ${[...checksById.values()].filter(check=>check.dataset.ecot==='true').length}`;
    const signature=JSON.stringify([...checksById.values()].map(check=>[check.dataset.id,check.dataset.type,check.dataset.skillTitle,check.dataset.insertion]));
    if(selected.sparkSignature===signature){
        for(const chip of selected.querySelectorAll('[data-selected-id]'))chip.sparkActions=checksById.get(chip.dataset.selectedId).sparkActions;
        return;
    }
    for(const dispose of selectedDisposers)dispose();selectedDisposers=[];
    selected.sparkSignature=signature;selected.replaceChildren();
    for(const [type,name] of [['reasoning','Reasoning Skill'],['spark','火花']]) {
        const checks=[...selectionNodes('[data-id]:checked')].filter(c=>c.dataset.type===type);
        if(!checks.length)continue;
        const group=document.createElement('div');group.className='spark-selected-group';group.dataset.selectedType=type;
        const heading=document.createElement('strong');heading.textContent=`${name} · ${checks.length}`;group.append(heading);selected.append(group);
        for (const check of checks) {
        const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'spark-button spark-chip';
        chip.textContent = check.dataset.skillTitle; chip.title = `${check.dataset.skillTitle} · 点击查看；长按或右键编辑`;chip.dataset.skillType=type;
        if(check.dataset.insertion){const tag=document.createElement('small');tag.className='spark-position-tag';tag.textContent=check.dataset.insertion;chip.append(tag);}
        chip.dataset.selectedId=check.dataset.id;
        chip.sparkActions=check.sparkActions;
        const item=document.createElement('span');item.className='spark-selected-item';item.dataset.selectedType=type;
        const remove=document.createElement('button');remove.type='button';remove.className='spark-button spark-chip-remove';remove.textContent='×';remove.setAttribute('aria-label','取消选择：'+check.dataset.skillTitle);
        const deselect=()=>{if(flow.trial()){try{flow.cancelTrial();void renderPlan();}catch(e){notify(e.message,true);}return;}const current=[...selectionNodes('[data-id]')].find(c=>c.dataset.id===chip.dataset.selectedId);if(!current)return;if(flow.mode()!=='manual' && flow.policies()[chip.dataset.selectedId]==='required')flow.setTurnPolicy(chip.dataset.selectedId,'auto',type);current.checked=false;saveDraftFromControls();renderSelected();};
        item.append(chip,remove);group.append(item);
        selectedDisposers.push(bindMaterialChip(chip,remove,{view:()=>chip.sparkActions.view(),edit:()=>chip.sparkActions.edit(),deselect}));

        }
    }
    if (!selected.childElementCount) { const hint = document.createElement('p'); hint.className = 'spark-hint'; hint.textContent = '暂无已选条目'; selected.append(hint); }
}

let viewSignature;
function updateView() {
    const plan = flow.current();
    cancelTrial.disabled=!!flow.active || !!flow.launching;
    const signature=JSON.stringify([controlsRevision,settings().enabled,flow.mode(),flow.policies(),!!flow.pending,!!flow.run,!!flow.active,!!flow.launching,view.phase,view.error,view.notice,view.dirty,plan && [plan.id,plan.applied,plan.next,plan.consumed,plan.cancelled,plan.generationFailed,plan.awaitingReview,!!plan.original],context().chat.some(m=>m.is_user),context().chat.at(-1)?.is_user,flow.store().inheritManual]);
    if(viewSignature===signature)return;viewSignature=signature;
    find('[data-policy-bar]').hidden=flow.mode()==='manual';
    const policyValues=Object.values(flow.policies());find('[data-policy-summary]').textContent=`必选 ${policyValues.filter(v=>v==='required').length} · 排除 ${policyValues.filter(v=>v==='excluded').length}`;find('[data-policy-bar]').hidden=flow.mode()==='manual' || !policyValues.length;
    find('[data-action=regenerate-story]').hidden=!plan || !!flow.pending;
    find('[data-action=replan-generate]').hidden=!!flow.trial() || flow.mode()==='manual' || !!flow.pending || !context().chat.some(m=>m.is_user);
    const state = getViewState({ enabled: settings().enabled, mode:flow.mode(),reviewing:!!flow.pending,planning: !!flow.run || (!flow.pending && view.phase === 'planning'), generating: !flow.pending && view.phase === 'generating', error: view.error || plan?.generationFailed, plan, hasReply: !!context().chat.at(-1) && !context().chat.at(-1).is_user, dirty: view.dirty });
    panel.dataset.viewState = state.phase;
    find('[data-phase]').textContent = state.label;
    find('[data-phase]').hidden=state.phase==='draft';find('[data-draft-state]').hidden=plan?.applied!==false;
    find('[data-status]').textContent=view.notice || (state.phase==='planning'?'正在规划…':state.phase==='generating'?'正在生成…':'');
    find('[data-status]').hidden=!find('[data-status]').textContent;
    for (const action of ['apply', 'resume', 'cancel','clear']) find(`[data-action=${action}]`).hidden = !state[action];
    if(flow.trial()){find('[data-action=apply]').hidden=true;find('[data-action=clear]').hidden=true;find('[data-policy-bar]').hidden=true;}
    if(flow.mode()==='manual' && plan?.applied===true)find('[data-action=apply]').hidden=true;
    find('[data-action=cancel]').textContent=flow.pending?'取消本次运行':'停止本次运行';
    find('[data-more]').hidden = false;
    find('[data-action=restore]').hidden = !plan?.original || flow.mode()==='manual';
    find('[data-action=only]').hidden=!!flow.trial() || flow.mode()==='manual' || !!flow.pending;
    find('[data-action=replan]').hidden = !!flow.trial() || flow.mode()==='manual' || !context().chat.some(m => m.is_user);
    const retry = find('[data-action=replan]');
    retry.textContent = state.phase === 'failed' ? '重试规划' : '重新规划';
    for (const input of selectionNodes('[data-id]')) input.disabled = !settings().enabled || input.dataset.unavailable==='true';
    find('[data-setting=enabled]').checked = settings().enabled;
    find('[data-setting=runMode]').value = flow.mode();
    for(const button of find('[data-mode-switch]').children)button.setAttribute('aria-pressed',String(button.dataset.mode===flow.mode()));
    inherit.checked=flow.store().inheritManual!==false;inheritLabel.hidden=flow.mode()!=='manual';
    for(const name of ['only','replan','replan-generate','regenerate-story'])find(`[data-action=${name}]`).disabled=!settings().enabled || !!flow.run || !!flow.active || !!flow.launching || (!!flow.pending && name!=='replan') || (state.cancel && !flow.pending);
    find('[data-action=regenerate-story]').classList.toggle('spark-primary',!!plan && plan.applied!==false && !state.cancel);
    if(state.busy || flow.run || flow.active)find('[data-status]').textContent='已发出的请求使用执行快照；修改用于后续尚未装配的请求。';
}
function saveDraftFromControls() {
    planRender++; // A late asset-list refresh must not overwrite a newer edit.
    const selected={reasoning:[],spark:[]};
    for(const check of selectionNodes('[data-id]:checked'))selected[check.dataset.type].push(check.dataset.id);
    flow.editDraft({selected,discovery:flow.current()?.discovery || ''});
    view.dirty=true;syncView();
}

let booksSignature;
function refreshBooks() {
    const signature=JSON.stringify([settings().world,context().getWorldInfoNames()]);if(booksSignature===signature)return;booksSignature=signature;
    const select = find('[data-world]'); select.replaceChildren();
    for (const name of ['', ...context().getWorldInfoNames()]) {
        const option = document.createElement('option'); option.value = name; option.textContent = name || '请选择世界书'; select.append(option);
    }
    select.value = settings().world;
}

for (const input of panel.querySelectorAll('[data-setting]')) {
    const key = input.dataset.setting;
    if (input.type === 'checkbox') input.checked = settings()[key]; else input.value = settings()[key];
    input.addEventListener('change', () => {
        if (input.type === 'number' && !input.checkValidity()) { input.reportValidity(); return; }
        if(key==='runMode') {if(flow.trial()){input.value=flow.mode();notify('请先取消试用再切换运行模式',true);return;}if(flow.pending)flow.cancel();flow.setMode(input.value);void renderPlan();}
        else settings()[key] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
        if(key==='contextMode') find('[data-planner-preset-row]').hidden=input.value!=='standalone';
        if (key === 'enabled' && !input.checked) flow.cancel();
        context().saveSettingsDebounced();
        void renderPlan('planner-setting:'+key,key==='runMode'?UI_REGIONS:['view','settings']);
        notify(key==='enabled'?(settings().enabled?'已启用':'已关闭：插件内容退出生成扫描'):'设置已保存');
    });
}
find('[data-world]').addEventListener('change', async event => {
    const selected=event.target.value,previous=settings().world;
    if(selected===previous)return;
    if(previous && !await context().Popup.show.confirm('切换创作资产来源','绑定变更会切换创作包和素材来源，原世界书保留且不会自动搬移。是否继续？')){event.target.value=previous;return;}
    flow.cancel(); settings().world = event.target.value;settings().discoveryId=''; context().saveSettingsDebounced();
    try { if (settings().world) await world.ensureDiscovery(); await renderPlan(); } catch (e) { notify(e.message, true); }
});
find('[data-planner-preset-row]').hidden=settings().contextMode!=='standalone';

panel.addEventListener('click', async event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) { switchTab(tab.dataset.tab); return; }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    try {
        if(action==='clear-policy'){flow.clearPolicies();await renderPlan();return;}
        if(['regenerate-story','replan-generate'].includes(action)) {
            if(document.body.dataset.generating)throw new Error('请先结束当前运行');
            if(findInput().value.trim())throw new Error('输入框有新内容，请清空后重生成');
            await flow.generateWithPlan({replan:action==='replan-generate',validateTarget:()=>{if(findInput().value.trim())throw new Error('输入框有新内容，已保留规划；请清空后再生成');}});await renderPlan();return;
        }
        if(action==='raw'){const debug=find('[data-current-debug]');debug.hidden=false;debug.open=!debug.open;return;}
        if(action==='copy-raw'){await copyTextWithFeedback(context,flow.current()?.raw || '',notify,'原始输出已复制');return;}
        if(action==='request'){const plan=flow.current(),record=flow.store().history.find(r=>r.id===flow.active?.generationRecordId) || flow.store().history.find(r=>r.generation?.turn===plan?.turn && r.generation.chat===flow.chatKey()) || flow.store().history.find(r=>r.id===plan?.id);await showRunDiagnostics(context,record || {},notify,{editSkill:features.editSkill});return;}
        if (action === 'cancel') {
            flow.cancel();await flow.settleReply(false);view.phase=null;view.active=false;await renderPlan();
            return;
        }
        if (['only','replan','resume','apply','restore','clear'].includes(action) && (flow.launching || flow.run || (document.body.dataset.generating && !flow.pending))) throw new Error('请等待当前运行完成，或点击停止。');
        if (action === 'refresh') { await context().updateWorldInfoList(); refreshBooks(); }
        if (action === 'create') { flow.cancel({stop:false});await world.create(find('[data-book-name]').value.trim()); refreshBooks(); }
        if (action === 'open') { await host.close(); await world.open(); }
        if (action === 'defaults' && await context().Popup.show.confirm('恢复默认文案', '将覆盖全局 Planner 提示词，分析模块内容保留。是否继续？')) { settings().prompts = { ...DEFAULT_PROMPTS }; settings().analysisMigrationPending=false; context().saveSettingsDebounced(); renderPrompts(); await renderPlan(); }
        if (['only', 'resume', 'replan'].includes(action) && !settings().enabled) throw new Error('请先开启总开关。');
        if (action === 'only') {
            if (findInput().value.trim()) {
                flow.only = true;
                await context().generate('normal');
            } else await flow.plan();
        }
        if (action === 'replan') await flow.plan();
        if (action === 'resume') {
            if (!flow.current()) throw new Error('当前轮没有有效规划，请先规划。');
            if(flow.current().awaitingReview && !flow.pending)throw new Error('原始生成操作已失效，请通过酒馆重新发起生成，重新审核后继续。');
            if(findInput().value.trim())throw new Error('输入框有新的内容，请清空后继续，或取消本次运行并重新发送。');
            if(flow.pending)await flow.resume();
            else {
                await flow.generateWithPlan({validateTarget:()=>{if(findInput().value.trim())throw new Error('输入框有新内容，请清空后再生成');}});
            }
        }
        if(action==='clear'){flow.clearDraft();view.dirty=false;await flow.apply();}
        if (action === 'apply' || action === 'restore') {
            if (action === 'restore') flow.editDraft(structuredClone(flow.current()?.original || {}));
            else if(flow.mode()==='manual')saveDraftFromControls();
            view.dirty=false;
            await flow.apply(flow.ensureDraft());
        }
        await renderPlan();
    } catch (error) {
        if(['apply','restore'].includes(action))view.dirty=true;
        flow.only=false;notify(error.message,true);
        if(['apply','resume','restore','replan','regenerate-story','replan-generate'].includes(action))await renderPlan().catch(e=>notify(e.message,true));
    }
});
function findInput() { return document.querySelector('#send_textarea'); }
function switchTab(name) {
    activePage=name;runFooter.hidden=name!=='current';
    panel.classList.toggle('spark-settings-active',name==='settings' && find('[data-page=settings]').classList.contains('spark-subpage-open'));
    for (const tab of panel.querySelectorAll('[data-tab]')) {
        const active = tab.dataset.tab === name;
        tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1;
    }
    for (const page of panel.querySelectorAll('[data-page]')) {if(!page.hidden)page.sparkScroll=page.scrollTop;page.hidden = page.dataset.page !== name;if(!page.hidden)page.scrollTop=page.sparkScroll || 0;}
    void renderPlan('tab:'+name,[name,...(name==='library'?['modules']:[]),'view']);
}
find('[role=tablist]').addEventListener('keydown', event => {
    const tabs = [...panel.querySelectorAll('[data-tab]')];
    const index = tabs.indexOf(document.activeElement);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    switchTab(tabs[next].dataset.tab); tabs[next].focus();
});

const events = c.eventTypes;
const required = ['WORLDINFO_ENTRIES_LOADED', 'GENERATION_STARTED', 'CHAT_CHANGED'];
if (required.some(key => !events[key]) || typeof c.generateQuietPrompt !== 'function') {
    settings().enabled = false;
    notify('缺少必需接口。请使用官方 SillyTavern 1.18.0 或更新版本。', true);
}
c.eventSource.on(events.WORLDINFO_ENTRIES_LOADED, lore => flow.lore(lore));
if(events.WORLD_INFO_ACTIVATED)c.eventSource.on(events.WORLD_INFO_ACTIVATED,entries=>flow.observeActivated(entries));
if(events.CHAT_COMPLETION_SETTINGS_READY)c.eventSource.makeLast(events.CHAT_COMPLETION_SETTINGS_READY,data=>{if(!flow.run && flow.active)flow.prepareTransport('generation',data);});
c.eventSource.on(events.GENERATION_STARTED, (type, _options, dryRun) => {
    if (!flow.run && !flow.pending && !flow.active) recovery.start(type, dryRun);
    if (!dryRun && !['quiet', 'impersonate'].includes(type) && !flow.pending) {
        view.execution++; view.phase = ['swipe', 'regenerate', 'continue'].includes(type) ? 'generating' : 'planning';
        view.active = true;
        view.received = false; view.error = false; view.notice = ''; syncView();
    }
});
c.eventSource.on(events.GENERATE_AFTER_DATA, (_data, dryRun) => {
    if (!dryRun && !flow.run && view.active) { flow.captureGeneration(_data);if(context().mainApi!=='openai')flow.prepareTransport('generation',_data);view.phase = 'generating'; view.notice = ''; syncView(); }
});
c.eventSource.on(events.GENERATION_ENDED, () => {
    if (flow.run || flow.pending) return;
    const failedStream = context().streamingProcessor?.isStopped === true;
    const execution = view.execution;
    setTimeout(() => {
        if (execution !== view.execution) return;
        if (view.phase === 'generating' && (!view.received || failedStream)) {
            view.error = true; view.notice = '正文生成未完成，可查看详情或重新尝试。';
        }
        view.phase = null; view.active = false; syncView();
        flow.finishGeneration(view.received && !failedStream);
        void flow.settleReply(view.received && !failedStream).catch(e=>notify(e.message,true));
        void renderPlan('generation-ended').catch(e=>notify(e.message,true));
        // Persist the retryable plan before recovery saves and reloads the chat.
        void recovery.finish(failedStream).catch(e => notify(e.message, true));
    }, 0);
});
c.eventSource.on(events.GENERATION_STOPPED, () => { if(flow.run && flow.run.chat!==flow.chatKey())return;if(flow.run || flow.pending || flow.active || view.active)flow.stopped();void flow.settleReply(false).catch(e=>notify(e.message,true));view.phase=null;view.active=false;syncView(); });
c.eventSource.on(events.CHAT_CHANGED, () => {
    recovery.backup = null;
    void flow.settleReply(false).catch(e=>notify(e.message,true));
    // Do not cancel a draft in the newly selected chat.
    flow.active=null;const pending=flow.pending;flow.pending=null;pending?.resolve(false);
    flow.epoch=(flow.epoch || 0)+1;
    if(flow.run){flow.run.cancelled=true;flow.run.controller?.abort();context().stopGeneration();}
    flow.only = false;
    flow.lastRequest = null;
    view.execution++; view.phase = null; view.active = false; view.error = false; view.notice = ''; view.dirty = false;
    flow.recoverInterrupted();
    void renderPlan('chat-change').catch(e => notify(e.message, true));
});
c.eventSource.on(events.MESSAGE_RECEIVED, () => { view.received = true; recovery.received(); void renderPlan('message-received').catch(e => notify(e.message, true)); });
find('[data-preset-preview]').textContent=settings().plannerPreset;
find('[data-edit-preset]').addEventListener('click',()=>void editDialog(context,{title:'独立 Planner 基础预设',tokenTarget:'planner',fields:{text:{label:'基础预设',type:'textarea',value:settings().plannerPreset}},notify,submit:v=>{settings().plannerPreset=v.text;context().saveSettingsDebounced();find('[data-preset-preview]').textContent=v.text;notify('基础预设已保存');}}));
async function hostSettingsUpdated(reason){
    const delta=settingsChanges(settingsSnapshot,settings());settingsSnapshot=delta.next;
    const model=await generationModel(context),nextModel=JSON.stringify(model);
    const modelChanged=modelSignature!==undefined && modelSignature!==nextModel;modelSignature=nextModel;
    // Theme changes have their own observer; unrelated saves do no UI work.
    const regions=settingsRegions(delta.changed,modelChanged);
    if(regions.length)await renderQueue.request(reason,regions);
}
for(const name of ['CHATCOMPLETION_MODEL_CHANGED','CHATCOMPLETION_SOURCE_CHANGED','MAIN_API_CHANGED','SETTINGS_UPDATED'])if(events[name])c.eventSource.on(events[name],()=>void hostSettingsUpdated(name).catch(e=>notify(e.message,true)));
if(events.WORLDINFO_UPDATED)c.eventSource.on(events.WORLDINFO_UPDATED,name=>{if(name===settings().world)void renderPlan('bound-world-update',UI_REGIONS.filter(region=>region!=='history'));});
panel.addEventListener('spark-library-page',()=>void renderPlan('library-tab',['library','modules']));
panel.addEventListener('spark-settings-page',()=>void renderPlan('settings-detail',['settings']));
panel.addEventListener('spark-prompts-visible',()=>{if(!find('[data-prompts]').childElementCount)renderPrompts();else for(const row of panel.querySelectorAll('[data-prompt-key]')){const input=row.querySelector('textarea'),value=settings().prompts[row.dataset.promptKey];if(input && document.activeElement!==input && input.value!==value){input.value=value;input.dispatchEvent(new Event('spark-text-refresh'));}}});
refreshBooks();flow.recoverInterrupted();
void renderPlan('initialize').catch(e => notify(e.message, true));
