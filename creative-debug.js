import { versionsOf } from './model-versions.js';

export const PROMPT_GROUPS=[['核心任务',['task']],['选材调度',['reasoningBefore','reasoningAfter','sparkBefore','sparkAfter']],['分析模块',['analysisDispatch','analysisFormatIntro']],['输出协议',['selectionFormat','protocol']]];
export const PROMPT_LABELS={task:'Planner 总任务',reasoningBefore:'Reasoning Skill 目录前置',reasoningAfter:'Reasoning Skill 目录后置',sparkBefore:'火花目录前置',sparkAfter:'火花目录后置',analysisDispatch:'分析模块调度说明',analysisFormatIntro:'分析模块输出总起',selectionFormat:'Reasoning Skill 与火花选择标记格式',protocol:'输出总协议'};

export function entryMarkdown(item,tags=[],activeId) {
    const versions=versionsOf(item).filter(v=>activeId===undefined || v.id===activeId);
    const text=[`# ${item.title}`,`类型：${item.type==='reasoning'?'Reasoning Skill':'火花'}`];
    for(const v of versions) {
        const tag=tags.find(t=>t.id===v.tagId);
        text.push(`## ${v.tagId==null?'默认版本':tag?.name || '已删除标签：'+v.tagId}`);
        if(v.tagId!=null)text.push(`模型匹配：${tag?tag.groups.map(g=>g.join(' AND ')).join(' OR '):'标签不存在'}\n匹配优先级：版本 ${v.priority || 0} · 标签 ${tag?.priority || 0}`);
        text.push('### 启用条件',v.recommendation,'### 正文',v.body,`### ECoT（${v.ecotEnabled?'已启用':'未启用'}）`,v.ecotText,`Outlet：${v.ecotOutlet}`);
    }
    const n=item.native || {};
    text.push('## 公共配置',`允许 Planner 选择：${item.enabled===false?'否':'是'}\n分类：${item.category || '未分类'}\n插入位置：${n.position ?? 4} · 角色：${n.role ?? 0} · 深度：${n.depth ?? 0} · 顺序：${n.order ?? 100} · 触发：${n.probability ?? 100}%${n.outletName?'\nOutlet：'+n.outletName:''}`);
    return text.join('\n\n');
}
export function taskPromptsMarkdown(prompts,drafts={}) {
    return ['# Planner 任务提示词',...PROMPT_GROUPS.flatMap(([,keys])=>keys.filter(k=>Object.hasOwn(drafts,k) || Object.hasOwn(prompts,k)).flatMap(k=>[`## ${PROMPT_LABELS[k]}`,drafts[k] ?? prompts[k]]))].join('\n\n');
}
export function candidateMarkdown(preview) {
    return ['# Planner 候选清单',...['reasoning','spark'].flatMap(type=>[`## ${type==='reasoning'?'Reasoning Skill':'火花'}`,...preview.candidates[type].flatMap(s=>[`### ${s.title}`,s.recommendation || '按情境判断'])]),...(preview.requiredItems.length?['## 本轮必选',...preview.requiredItems.flatMap(s=>[`### ${s.title}`,s.recommendation || '玩家本轮必选'])]:[])].join('\n\n');
}
export const sectionsText=sections=>sections.map(s=>s.content).filter(Boolean).join('\n\n');
