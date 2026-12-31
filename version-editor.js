import { newUuid } from './browser-compat.js';
import { element as el, action } from './editor.js';
import { versionsOf, validateVersions } from './model-versions.js';
import { SKILL_VERSION_FIELDS, versionValue } from './ecot.js';

// The hidden state is part of the parent's dirty check and single save operation.
export function versionEditor({ body, controls, rows, visibility }, item, tags, fields = SKILL_VERSION_FIELDS, readOnly = false, versionId) {
    let versions=versionsOf(item,fields),active=versions.find(v=>v.id===versionId) || versions[0];
    const box=el('section',undefined,'spark-version-editor'),head=el('div',undefined,'spark-version-heading'),tabs=el('div',undefined,'spark-version-tabs');
    tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','内容版本');
    const hint=el('p','','spark-hint'),editing=el('small','','spark-editing-version');
    const create=el('div',undefined,'spark-version-create');create.hidden=true;
    const target=el('select'),source=el('select');target.setAttribute('aria-label','新增版本的模型标签');source.setAttribute('aria-label','初始内容');
    const targetLabel=el('label','适配模型标签'),sourceLabel=el('label','初始内容');targetLabel.append(target);sourceLabel.append(source);
    const priority=el('input');priority.type='number';priority.step='any';priority.disabled=readOnly;priority.setAttribute('aria-label','匹配优先级');
    const advanced=el('details',undefined,'spark-version-advanced'),caption=el('label','匹配优先级');caption.append(priority);advanced.append(el('summary','高级匹配设置'),caption);
    const state=el('input');state.type='hidden';state.hidden=true;controls.__versions=state;rows.__versions=state;
    const name=v=>v.tagId==null?'默认版本':tags.find(t=>t.id===v.tagId)?.name || `已删除标签：${v.tagId}`;
    const capture=()=>{for(const key of fields)active[key]=controls[key].type==='checkbox'?controls[key].checked:controls[key].value;active.priority=Number(priority.value || 0);state.value=JSON.stringify(versions);};
    const options=(select,items)=>{select.replaceChildren();for(const [value,text] of items){const o=el('option',text);o.value=value;select.append(o);}};
    const available=()=>[['','默认版本'],...tags.map(t=>[t.id,t.name])].filter(([id])=>!versions.some(v=>(v.tagId ?? '')===id));
    const draw=()=>{
        tabs.replaceChildren();
        for(const v of versions){const tab=action(name(v),()=>{capture();active=v;create.hidden=true;draw();});tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(v===active));tab.dataset.versionId=v.id;tabs.append(tab);}
        priority.value=active.priority || 0;
        for(const key of fields){if(controls[key].type==='checkbox')controls[key].checked=active[key]===true;else controls[key].value=versionValue(key,active[key]);controls[key].dispatchEvent(new Event('spark-text-refresh'));}
        editing.textContent='正在编辑：'+name(active);
        if(versionId && !versions.some(v=>v.id===versionId))editing.textContent+='（本轮适配版本已删除，当前为保留版本）';
        hint.textContent=(active.tagId==null?'未匹配专用版本时使用':`仅匹配「${name(active)}」时使用`)+(versions.some(v=>v.tagId==null)?'':' · 未匹配时不注入');
        remove.disabled=readOnly || versions.length<=1;remove.textContent=`删除「${name(active)}」`;
        add.disabled=readOnly;visibility?.();state.value=JSON.stringify(versions);
    };
    const add=action('＋ 新增版本',()=>{
        capture();options(target,available());options(source,[...versions.map(v=>[v.id,`复制「${name(v)}」`]),['','创建空白版本']]);source.value=active.id;
        targetLabel.hidden=!available().length;sourceLabel.hidden=!available().length;confirm.hidden=!available().length;noTags.hidden=!!available().length;create.hidden=false;
    });
    const confirm=action('创建并编辑',()=>{
        capture();const tagId=target.value || null;if(versions.some(v=>(v.tagId ?? null)===tagId))return;
        const original=versions.find(v=>v.id===source.value);
        active={...(original?structuredClone(original):Object.fromEntries(fields.map(k=>[k,versionValue(k)]))),id:newUuid(),tagId,priority:0};versions.push(active);create.hidden=true;draw();
    });confirm.classList.add('spark-primary');
    const noTags=el('div',undefined,'spark-hint');noTags.append(el('span','没有可用标签。'));
    noTags.append(action('前往全局模型标签设置',async()=>{
        await document.querySelector('[data-model-settings]')?.sparkOpen?.();
        const latest=SillyTavern.getContext().extensionSettings.spark_planner.modelTags || [];tags=latest;options(target,available());targetLabel.hidden=!available().length;sourceLabel.hidden=!available().length;confirm.hidden=!available().length;noTags.hidden=!!available().length;
    }));
    const remove=el('button','删除此版本','spark-button spark-small spark-danger');remove.type='button';
    remove.addEventListener('click',async()=>{
        if(remove.disabled || versions.length<=1)return;remove.disabled=true;
        try{if(!await SillyTavern.getContext().Popup.show.confirm('删除内容版本',el('p',`删除「${name(active)}」？保存条目后生效。`).outerHTML))return;versions=versions.filter(v=>v!==active);active=versions[0];create.hidden=true;draw();}
        finally{remove.disabled=readOnly || versions.length<=1;}
    });
    const createActions=el('div',undefined,'spark-compact-actions');createActions.append(action('取消',()=>{create.hidden=true;}),confirm);create.append(targetLabel,sourceLabel,noTags,createActions);
    head.append(el('strong','内容版本'));if(!readOnly)head.append(add);
    box.append(head,tabs,create,editing,hint,state);rows[fields.includes('body')?'body':fields[0]].before(box);
    const tail=el('div',undefined,'spark-version-footer');if(!readOnly)tail.append(remove);tail.append(advanced);rows[fields.at(-1)].after(tail);
    for(const key of fields)controls[key].addEventListener('input',capture);priority.addEventListener('input',capture);draw();
    const result=()=>{capture();return validateVersions({versions},fields);};
    result.draft=()=>{capture();return structuredClone(versions);};
    result.activeId=()=>active.id;
    return result;
}
