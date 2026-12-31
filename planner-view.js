import { element as el, action, readDialog, copyTextWithFeedback } from './editor.js';
import { candidateMarkdown, sectionsText } from './creative-debug.js';

export async function showPlannerView(context,flow,editSkill,notify) {
    let preview=await flow.plannerPreview(),view='candidates',source='preview';
    const chat=flow.chatKey(),world=flow.settings().world;
    const valid=()=>chat===flow.chatKey() && world===flow.settings().world;
    await readDialog(context,{title:'Planner 视野',notify,render:(body,popup)=>{
        popup.dlg.classList.add('spark-planner-view');
        const head=popup.dlg.querySelector('.spark-editor-head');head.lastElementChild.remove();popup.buttonControls.hidden=true;
        const toolbar=el('div',undefined,'spark-planner-view-toolbar'),tabs=el('div',undefined,'spark-view-switch'),count=el('small',undefined,'spark-candidate-count');
        tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Planner 视图');
        const reader=el('div',undefined,'spark-planner-reader'),select=el('select');select.setAttribute('aria-label','实际输入来源');
        const last=structuredClone(flow.store().history.find(r=>r.request?.sections && r.chat===chat && (r.raw || r.evidence?.calls?.planner)));
        for(const [value,text] of [['preview','当前配置预览（未发送）'],...(last?[['sent','上一轮请求材料（发送前快照）']]:[])]){const o=el('option',text);o.value=value;select.append(o);}
        const fullText=()=>view==='candidates'?candidateMarkdown(preview):`${source==='sent'?'# 上一轮请求材料（发送前快照）':'# 当前配置预览（未发送）'}\n\n${sectionsText(source==='sent'?last.request.sections:preview.sections)}`;
        head.append(action('⧉',()=>copyTextWithFeedback(context,fullText(),notify,'已复制当前视图')));head.lastChild.setAttribute('aria-label','复制当前视图');head.lastChild.title='复制当前视图';
        const draw=()=>{
            reader.replaceChildren();select.hidden=view!=='input';count.textContent=`${preview.autonomous} 项可选${preview.required?' · '+preview.required+' 项必选':''}`;
            for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.view===view));
            if(!valid()){reader.textContent='聊天或素材来源已变化，请返回后重新打开。';return;}
            if(view==='input'){const pre=el('pre',fullText(),'spark-planner-input');reader.append(pre);return;}
            for(const type of ['reasoning','spark']) {
                reader.append(el('h4',`${type==='reasoning'?'Reasoning Skill':'火花'} · ${preview.candidates[type].length}`));
                for(const skill of preview.candidates[type])appendEntry(skill);
            }
            if(preview.requiredItems.length){reader.append(el('h4','本轮必选'));for(const skill of preview.requiredItems)appendEntry(skill);}
        };
        const appendEntry=skill=>{
            const entry=el('section',undefined,'spark-planner-preview-entry');
            const title=action(skill.title,async()=>{
                if(!valid())return;
                const scroll=body.scrollTop;
                if(await editSkill(skill)){await popup.completeCancelled();return;}
                if(valid())preview=await flow.plannerPreview();draw();body.scrollTop=scroll;
            });title.classList.add('spark-planner-preview-entry-title');
            entry.append(title,el('div',skill.recommendation || '按情境判断','spark-planner-preview-entry-condition'));reader.append(entry);
        };
        for(const [id,label] of [['candidates','候选清单'],['input','实际输入']]){const b=action(label,()=>{view=id;draw();});b.dataset.view=id;tabs.append(b);}
        select.addEventListener('change',()=>{source=select.value;draw();});toolbar.append(tabs,count);body.append(toolbar,select,reader);draw();
    }});
}
