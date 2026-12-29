import { element as el, action, editDialog, insertionFields, insertionValues, insertionSummary, copyTextWithFeedback } from './editor.js';
import { generationModel, resolveSkills } from './model-versions.js';

export function plannerCatalogText(material) {
    return [['reasoning','Reasoning Skill'],['spark','Spark']].map(([type,name])=>`## ${name}\n\n${material.catalog[type].map(skill=>`${skill.number}. ${skill.title}\n   启用条件：${skill.recommendation || '按情境判断'}`).join('\n\n') || '（无候选）'}`).join('\n\n');
}
export function categorizedCatalogText(skills,packs) {
    const lines=['# 分类素材目录'];
    for(const pack of packs) {
        const items=skills.filter(s=>s.packId===pack.id);if(!items.length)continue;
        lines.push('',`## ${pack.name}`);
        for(const [type,name] of [['reasoning','Reasoning Skill'],['spark','Spark']]) {
            const typed=items.filter(s=>s.type===type);if(!typed.length)continue;
            lines.push('',`### ${name}`);
            for(const category of new Set(typed.map(s=>s.category || '未分类'))) {
                lines.push('',`#### ${category}`);
                for(const skill of typed.filter(s=>(s.category || '未分类')===category))lines.push(`- ${skill.title}\n  启用条件：${skill.recommendation || '按情境判断'}`);
            }
        }
    }
    return lines.join('\n');
}
export function installMaterialSettings(root,context,settings,flow,notify) {
    const panel=el('details',undefined,'spark-card spark-fold'),body=el('div',undefined,'spark-fold-body');
    panel.append(el('summary','素材管理与导出'),body);
    const button=(text,run)=>action(text,async()=>{try{await run();}catch(e){notify(e.message,true);}});
    const defaults=[];
    for(const [type,name] of [['reasoning','Skill'],['spark','Spark']]){
        const row=el('div',undefined,'spark-setting-row');row.dataset.insertionDefault=type;
        const summary=el('small'),copy=el('span');copy.append(el('span',`新建 ${name} 默认插入位置`),summary);
        row.append(copy,button('编辑',()=>editDialog(context,{
            title:`新建 ${name} 默认插入位置`,size:'small',notify,fields:insertionFields(settings().insertionDefaults?.[type]),
            setup:({body,rows})=>{const grid=el('div',undefined,'spark-field-grid');body.prepend(grid);for(const row of Object.values(rows))grid.append(row);},
            submit:v=>{settings().insertionDefaults={...settings().insertionDefaults,[type]:insertionValues(v)};context().saveSettingsDebounced();render();notify('默认值已保存，仅用于新素材');},
        })));body.append(row);defaults.push([type,summary]);
    }
    const flat=button('复制 Planner 候选目录',async()=>{
        const chat=flow.chatKey(),world=settings().world,model=await generationModel(context);
        const material=await flow.plannerMaterial(model,settings().modelTags || []);
        if(chat!==flow.chatKey() || world!==settings().world)throw new Error('聊天或素材来源已变化，请重试');
        await copyTextWithFeedback(context,plannerCatalogText(material),notify,`已复制 ${material.catalog.reasoning.length+material.catalog.spark.length} 项 Planner 候选`);
    });flat.dataset.catalogExport='planner';flat.title='按实际 Planner 自主候选编号，仅分 Reasoning Skill、Spark 两组';body.append(flat);
    const grouped=button('复制分类素材目录',async()=>{
        const chat=flow.chatKey(),world=settings().world,model=await generationModel(context);
        const skills=resolveSkills(await flow.candidateSkills(),model.modelId,settings().modelTags || []);
        if(chat!==flow.chatKey() || world!==settings().world)throw new Error('聊天或素材来源已变化，请重试');
        await copyTextWithFeedback(context,categorizedCatalogText(skills,flow.packState?.packs || []),notify,`已复制 ${skills.length} 项素材的标题与启用条件`);
    });grouped.dataset.catalogExport='categorized';grouped.title='按创作包、类型、分类整理';body.append(grouped);
    root.querySelector('[data-page=settings]').append(panel);
    function render(){for(const [type,summary] of defaults){const text=insertionSummary(settings().insertionDefaults?.[type]);if(summary.textContent!==text)summary.textContent=text;}}
    render();return {render};
}
