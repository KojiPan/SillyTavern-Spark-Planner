import { element as el, action, pageNavigation } from './editor.js';

export function installSettingsDirectory(root,settings){
    const page=root.querySelector('[data-page=settings]'),directory=el('div');directory.dataset.settingsDirectory='';
    const panels=new Map([...page.querySelectorAll(':scope > details')].map(node=>[node.querySelector(':scope > summary')?.textContent,node]));
    const summaries=[];
    const group=name=>{const section=el('section',undefined,'spark-settings-group'),list=el('div',undefined,'spark-settings-list');section.append(el('h3',name),list);directory.append(section);return list;};
    function complex(list,original,title,summary){
        const content=panels.get(original);if(!content)return;
        const detail=el('section',undefined,'spark-settings-detail');detail.hidden=true;detail.dataset.settingsDetail=title;
        let directoryScroll=0,detailScroll=0;
        const scrollBody=el('div',undefined,'spark-settings-content');
        const leave=()=>{detailScroll=scrollBody.scrollTop;detail.hidden=true;directory.hidden=false;page.classList.remove('spark-subpage-open');root.classList.remove('spark-settings-active');page.scrollTop=directoryScroll;entry.focus({preventScroll:true});root.dispatchEvent(new Event('spark-settings-page'));};
        const navigation=pageNavigation(title,{back:leave,close:()=>root.querySelector('[data-close]').click()});
        const entry=action('',()=>{directoryScroll=page.scrollTop;directory.hidden=true;detail.hidden=false;page.classList.add('spark-subpage-open');root.classList.add('spark-settings-active');page.scrollTop=0;scrollBody.scrollTop=detailScroll;navigation.querySelector('button').focus({preventScroll:true});root.dispatchEvent(new Event('spark-settings-page'));});entry.classList.add('spark-settings-entry');
        const copy=el('span'),value=el('small');copy.append(el('span',title),value);entry.append(copy,el('span','›'));list.append(entry);
        scrollBody.append(content);detail.append(navigation,scrollBody);content.open=true;page.append(detail);summaries.push(()=>{const text=summary();if(value.textContent!==text)value.textContent=text;});
    }
    function directAction(list,button,description){
        if(!button)return;button.classList.add('spark-settings-entry');
        const copy=el('span');copy.append(el('span',button.textContent));if(description)copy.append(el('small',description));button.replaceChildren(copy,el('span','›'));list.append(button);
    }
    const models=group('模型与运行');
    complex(models,'Planner 模型渠道','Planner 模型渠道',()=>settings().channelId?(settings().channels?.find(c=>c.id===settings().channelId)?.name || '渠道不可用'):'继承酒馆主模型');
    complex(models,'Planner 参数','Planner 参数',()=>`${settings().contextMode==='standalone'?'独立默认预设':'沿用酒馆预设'} · ${settings().maxTokens} tokens`);
    complex(models,'模型匹配','模型匹配',()=>`${settings().modelTags?.length || 0} 个模型标签`);
    const prompts=group('提示词与注入');
    complex(prompts,'任务提示词','Planner 任务提示词',()=> '任务、目录说明与输出格式');
    const discovery=panels.get('本轮分析')?.querySelector('.spark-setting-row');
    if(discovery){discovery.firstElementChild.firstChild.textContent='创作指导插入位置 ';discovery.querySelector('button').setAttribute('aria-label','编辑创作指导插入位置');prompts.append(discovery);}
    for(const row of root.querySelectorAll('[data-insertion-default]'))prompts.append(row);
    const materials=group('素材管理与导出');
    directAction(materials,root.querySelector('[data-catalog-export=planner]'),'实际 Planner 自主候选，仅按 Skill 与 Spark 分组');
    directAction(materials,root.querySelector('[data-catalog-export=categorized]'),'按创作包、类型与分类整理');
    complex(materials,'世界书注入配置','世界书注入配置',()=>settings().world || '未绑定世界书');
    const maintenance=group('数据与维护');
    directAction(maintenance,panels.get('备份与恢复')?.querySelector('button'),'选择已有备份恢复插件条目');
    const retention=panels.get('历史保留与清理')?.querySelector('.spark-fold-body');
    if(retention){for(const child of [...retention.children]){if(child.tagName==='BUTTON')directAction(maintenance,child);else maintenance.append(child);}}
    complex(maintenance,'调试与诊断','调试与诊断',()=> '分析条目、镜像修复及运行诊断');
    for(const content of panels.values())if(content.parentNode===page)content.remove();
    const carrier=root.querySelector('[data-carrier-status]');if(carrier)page.querySelector('[data-settings-detail="世界书注入配置"] .spark-settings-content')?.append(carrier);
    page.prepend(directory);const render=()=>{if(!directory.closest('[hidden]'))summaries.forEach(update=>update());};render();
    root.addEventListener('spark-settings-refresh',render);root.addEventListener('change',render);return {render};
}
