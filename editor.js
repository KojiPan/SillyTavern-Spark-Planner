import { installTextTools } from './text-tools.js';
import { syncControlColors } from './ui.js';
import { writeClipboardText } from './browser-compat.js';
// Shared native modal shell. Drafts live in controls until a successful save.
export const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export function action(text,run) {
    const b=element('button',text,'spark-button spark-small');b.type='button';
    b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await run();}finally{b.disabled=false;}});return b;
}
let modalCount=0, previousOverflow='';
export function pageNavigation(title, { back, close }) {
    const header=element('header',undefined,'spark-editor-head spark-page-navigation');
    const previous=action('‹ 返回',back);previous.setAttribute('aria-label','返回上一级');
    const exit=action('关闭',close);exit.setAttribute('aria-label','关闭'+title);
    header.append(previous,element('h3',title),exit);return header;
}
export function headerActions(header) {
    let actions=header.querySelector(':scope > .spark-header-actions');
    if(!actions){actions=element('div',undefined,'spark-header-actions');actions.append(header.lastElementChild);header.append(actions);}
    return actions;
}
export async function editDialog(context,{title,fields,submit,notify=()=>{},label='保存',readOnly=false,large=false,size='auto',setup,tokenTarget='generation',stayOpen=false}) {
    const c=context(), form=element('div',undefined,'spark-feature-form');
    const header=pageNavigation(title,{back:()=>popup.completeCancelled(),close:()=>popup.completeCancelled()});
    const body=element('div',undefined,'spark-editor-body'), controls={}, rows={};
    let popup;
    const counters=[];
    form.append(header,body);
    const values=()=>Object.fromEntries(Object.entries(controls).map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value]));
    const visibility=()=>{
        for(const [key,spec] of Object.entries(fields))rows[key].hidden=!!spec.when && !spec.when(values());
    };
    for(const [key,spec] of Object.entries(fields)) {
        if(readOnly && !submit) {
            const row=element('section',undefined,'spark-readonly-field'),content=element('pre',String(spec.value ?? ''));
            content.dataset.field=key;row.append(element('strong',spec.label),content);body.append(row);rows[key]=row;continue;
        }
        const row=element('div',undefined,'spark-field'), caption=element('label',spec.label);
        let input=element(spec.options?'select':spec.type==='textarea'?'textarea':'input');
        if(spec.options)for(const [value,text] of spec.options){const o=element('option',text);o.value=value;input.append(o);}
        if(input.tagName==='INPUT')input.type=spec.type || 'text';
        if(input.type==='password')input.autocomplete='off';
        if(input.type==='number')input.step=spec.step ?? '1';
        if(spec.min!==undefined)input.min=spec.min;if(spec.max!==undefined)input.max=spec.max;
        input.required=!!spec.required;
        input.setAttribute('aria-label',spec.label);
        if(input.type==='checkbox')input.checked=!!spec.value;else input.value=spec.value ?? '';
        input.dataset.field=key;controls[key]=input;rows[key]=row;
        if(readOnly){if(['INPUT','TEXTAREA'].includes(input.tagName) && input.type!=='checkbox')input.readOnly=true;else input.disabled=true;}
        if(input.type==='checkbox'){caption.classList.add('spark-checkbox-label');caption.prepend(input);}else caption.append(input);row.append(caption);body.append(row);
        if(spec.type==='textarea') {
            const target=spec.tokenTarget || (key==='recommendation'?'planner':tokenTarget);
            input.rows=spec.rows || 5;input.spellcheck=false;
            if(large)input.classList.add('spark-large-text');
            if(!readOnly)counters.push(installTextTools(input,context,{key:`${title}:${key}:${large?'large':'normal'}`,target,stats:spec.tokens!==false && !['description','groups','model','matches','scope','warnings'].includes(key),expand:large?null:async()=>{
                const scroll=body.scrollTop, start=input.selectionStart,end=input.selectionEnd, textScroll=input.scrollTop;
                await fullTextEditor(context,{title:spec.label,input});
                input.setSelectionRange(Math.min(start,input.value.length),Math.min(end,input.value.length));input.scrollTop=textScroll;body.scrollTop=scroll;
            }}));
        }
    }
    form.addEventListener('change',visibility);visibility();
    let baseline, busy=false;
    const error=element('p','', 'spark-editor-error');error.setAttribute('role','alert');body.append(error);
    popup=new c.Popup(form,c.POPUP_TYPE.TEXT,'',{okButton:readOnly && !submit?false:label,cancelButton:readOnly?'返回':'取消',allowVerticalScrolling:true,leftAlign:true,animation:'none',onClosing:async p=>{
        if(busy)return false;
        if(p.result!==c.POPUP_RESULT.AFFIRMATIVE) {
            if(!readOnly && JSON.stringify(values())!==baseline) {
                busy=true;
                try{return !!await c.Popup.show.confirm('放弃未保存修改？','已输入的修改尚未保存。',{okButton:'放弃修改',cancelButton:'继续编辑'});}finally{busy=false;}
            }
            return true;
        }
        busy=true;popup.buttonControls.inert=true;header.inert=true;body.inert=true;
        try {
            if(!readOnly)for(const [key,input] of Object.entries(controls))if(!rows[key].hidden && !input.checkValidity()){input.reportValidity();throw new Error('请检查必填项和数值范围');}
            await submit?.(values());baseline=JSON.stringify(values());return !stayOpen;
        } catch(e){error.textContent=e.message;notify(e.message,true);return false;}
        finally{busy=false;popup.buttonControls.inert=false;header.inert=false;body.inert=false;}
    }});
    popup.dlg.classList.add('spark-feature-dialog','spark-editor-dialog');if(large)popup.dlg.classList.add('spark-text-dialog');
    popup.dlg.classList.add(large || size==='work'?'spark-work-dialog':size==='small' || (Object.keys(fields).length<=3 && !Object.values(fields).some(f=>f.type==='textarea'))?'spark-small-dialog':'spark-auto-dialog');
    popup.dlg.setAttribute('aria-label',title);
    if(controls.position && controls.role)insertionEditor({body,controls,rows,visibility});
    await setup?.({form,body,controls,rows,popup,values,visibility,markClean:()=>{baseline=JSON.stringify(values());}});visibility();baseline=JSON.stringify(values());
    const active=document.activeElement, scrollPositions=[];
    const anchor=active?.closest('[data-skill-card],[data-selected-id],[data-history-id],[data-analysis-module]');
    const anchorAttribute=anchor && [...anchor.attributes].find(a=>['data-skill-card','data-selected-id','data-history-id','data-analysis-module'].includes(a.name));
    const activeText=active?.textContent;
    for(let parent=active?.parentElement;parent;parent=parent.parentElement)scrollPositions.push([parent,parent.scrollTop,parent.scrollLeft]);
    const resize=()=>{
        const v=window.visualViewport, height=v?.height || innerHeight, width=v?.width || innerWidth;
        const rect=popup.dlg.getBoundingClientRect(), actualWidth=rect.width || Math.min(620,width-24);
        const work=popup.dlg.classList.contains('spark-work-dialog'),actualHeight=rect.height || Math.min(300,height*.9);
        const values={'--spark-editor-height':`${height*.9}px`,'--spark-view-width':`${width}px`,'--spark-editor-top':`${(v?.offsetTop || 0)+(work?height*.05:Math.max(height*.05,(height-actualHeight)/2))}px`,'--spark-editor-left':`${(v?.offsetLeft || 0)+Math.max(12,(width-actualWidth)/2)}px`};
        for(const [key,value] of Object.entries(values))if(popup.dlg.style.getPropertyValue(key)!==value)popup.dlg.style.setProperty(key,value);
    };
    popup.onOpen=()=>{resize();syncControlColors(popup.dlg);};
    const observer=new ResizeObserver(resize);observer.observe(popup.dlg);
    resize();window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);window.addEventListener('resize',resize);
    if(modalCount++===0){previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';}
    try{return await popup.show();}
    finally {
        for(const counter of counters)counter.dispose();
        observer.disconnect();
        if(--modalCount===0)document.body.style.overflow=previousOverflow;
        window.visualViewport?.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('scroll',resize);window.removeEventListener('resize',resize);
        if(active?.isConnected)active.focus({preventScroll:true});
        else if(anchorAttribute){const replacement=document.querySelector(`[${anchorAttribute.name}="${CSS.escape(anchorAttribute.value)}"]`);const target=[...replacement?.querySelectorAll('button') || []].find(b=>b.textContent===activeText) || replacement?.querySelector('button');target?.focus({preventScroll:true});}
        for(const [parent,top,left] of scrollPositions){parent.scrollTop=top;parent.scrollLeft=left;}
    }
}

// The text surface only updates its parent draft, never persistent storage.
export async function fullTextEditor(context,{title,input}) {
    const c=context(),form=element('div',undefined,'spark-full-text-form');
    const text=element('textarea');text.value=input.value;text.spellcheck=false;text.setAttribute('aria-label',title);
    const original=input.value,active=document.activeElement,positions=[];
    for(let p=input.parentElement;p;p=p.parentElement)positions.push([p,p.scrollTop,p.scrollLeft]);
    let popup,busy=false;
    const back=action('‹ 返回',()=>popup.completeCancelled());back.autofocus=true;
    const done=action('完成',()=>popup.completeAffirmative());
    const header=element('header',undefined,'spark-editor-head');header.append(back,element('h3',title),done);form.append(header,text);
    const apply=()=>{input.value=text.value;input.dispatchEvent(new Event('input',{bubbles:true}));};
    popup=new c.Popup(form,c.POPUP_TYPE.TEXT,'',{okButton:false,cancelButton:false,animation:'none',allowVerticalScrolling:false,onClosing:async p=>{
        if(busy)return false;
        if(p.result===c.POPUP_RESULT.AFFIRMATIVE){apply();return true;}
        if(text.value!==original){busy=true;try{if(await c.Popup.show.confirm('保留本次编辑？','修改仅回填条目草稿，条目保存后才生效。',{okButton:'保留修改',cancelButton:'放弃修改'}))apply();}finally{busy=false;}}
        return true;
    }});
    popup.dlg.classList.add('spark-feature-dialog','spark-full-text-dialog');popup.dlg.setAttribute('aria-label',title);
    const resize=()=>{const v=window.visualViewport;for(const [k,value] of Object.entries({height:v?.height || innerHeight,width:v?.width || innerWidth,top:v?.offsetTop || 0,left:v?.offsetLeft || 0}))popup.dlg.style.setProperty('--spark-full-'+k,value+'px');};
    popup.onOpen=()=>{resize();syncControlColors(popup.dlg);};resize();
    window.visualViewport?.addEventListener('resize',resize);window.addEventListener('resize',resize);
    if(modalCount++===0){previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';}
    try{return await popup.show();}finally{
        window.visualViewport?.removeEventListener('resize',resize);window.removeEventListener('resize',resize);
        if(--modalCount===0)document.body.style.overflow=previousOverflow;
        if(active?.isConnected)active.focus({preventScroll:true});
        for(const [p,top,left] of positions){p.scrollTop=top;p.scrollLeft=left;}
    }
}

// Reuse only the native modal shell; all reading content scrolls as ordinary DOM.
export const readDialog=(context,{title,render,notify,size='work'})=>editDialog(context,{title,readOnly:true,fields:{},notify,size,setup:({body,popup})=>{
    popup.dlg.classList.add('spark-read-dialog');body.tabIndex=0;return render(body,popup);
}});

export async function copyTextWithFeedback(context,text,notify=()=>{},success='已复制') {
    try{await writeClipboardText(text);notify(success);return true;}
    catch{
        await readDialog(context,{title:'手动复制',notify,render:body=>{
            const input=element('textarea');input.value=String(text);input.readOnly=true;input.spellcheck=false;input.setAttribute('aria-label','可手动复制的完整文本');
            const select=action('全选文本',()=>{input.focus({preventScroll:true});input.select();input.setSelectionRange(0,input.value.length);});
            body.append(element('p','浏览器未允许自动复制，请全选下方文本后使用系统复制。','spark-hint'),select,input);
        }});
        return false;
    }
}

// Values follow world_info_position and extension_prompt_roles in this host.
export const INSERT_POSITIONS=[['0','↑Char 角色定义之前'],['1','↓Char 角色定义之后'],['2','↑AN 作者注之前'],['3','↓AN 作者注之后'],['4','插入深度 @D'],['5','↑EM 示例消息之前'],['6','↓EM 示例消息之后'],['7','Outlet']];
export function insertionFields(native={}) {
    return {
        position:{label:'插入位置',value:native.position ?? 4,options:INSERT_POSITIONS},
        role:{label:'角色',value:native.role ?? 0,options:[['0','System'],['1','User'],['2','Assistant']],when:v=>v.position==='4'},
        depth:{label:'深度',type:'number',min:0,max:10000,value:native.depth ?? 0,when:v=>v.position==='4'},
        outletName:{label:'Outlet 名称',value:native.outletName ?? '',required:true,when:v=>v.position==='7'},
        order:{label:'顺序',type:'number',step:'any',required:true,value:native.order ?? 100},
        probability:{label:'触发 %',type:'number',step:'any',min:0,max:100,required:true,value:native.probability ?? 100},
    };
}
export const insertionValues=v=>({position:Number(v.position),role:Number(v.role),depth:Number(v.depth),outletName:v.outletName,order:Number(v.order),probability:Number(v.probability),useProbability:true});
export const insertionSummary=n=>Number(n?.position ?? 4)===4?`${['System','User','Assistant'][n?.role ?? 0]} D${n?.depth ?? 0}`:INSERT_POSITIONS.find(([v])=>Number(v)===Number(n?.position))?.[1] || '未设置';
export const insertionTag=n=>n?.position==null?'':Number(n.position)===4?`${['sys','user','asst'][n.role ?? 0]}D${n.depth ?? 0}`:({'0':'↑Char','1':'↓Char','2':'↑AN','3':'↓AN','5':'↑Example','6':'↓Example','7':'Outlet'})[n.position] || '';

export function insertionEditor({body,controls,rows,visibility}) {
    const grid=element('div',undefined,'spark-insertion-grid'),combined=element('select');combined.setAttribute('aria-label','插入位置与角色');
    for(const [value,label] of INSERT_POSITIONS){
        if(value==='4')for(const [role,name] of [['0','系统'],['1','用户'],['2','助手']]){const o=element('option',`[${name}] 插入深度 @D`);o.value=`4:${role}`;combined.append(o);}
        else{const o=element('option',label);o.value=value;combined.append(o);}
    }
    combined.disabled=controls.position.disabled;
    const caption=element('label','位置');caption.append(combined);
    const merged=element('div',undefined,'spark-field spark-insertion-position');merged.append(caption);
    const top=element('div',undefined,'spark-insertion-top'),bottom=element('div',undefined,'spark-insertion-bottom');
    rows.position.before(grid);top.append(merged,rows.depth);bottom.append(rows.order,rows.probability);grid.append(top,bottom,rows.outletName);
    rows.position.classList.add('spark-insertion-raw');rows.role.classList.add('spark-insertion-raw');
    const sync=()=>{combined.value=controls.position.value==='4'?`4:${controls.role.value}`:controls.position.value;controls.depth.disabled=controls.position.value!=='4';};
    rows.depth.classList.add('spark-insertion-depth');rows.order.classList.add('spark-insertion-order');rows.probability.classList.add('spark-insertion-probability');rows.outletName.classList.add('spark-insertion-outlet');
    combined.addEventListener('change',()=>{const [position,role]=combined.value.split(':');controls.position.value=position;if(role!==undefined)controls.role.value=role;visibility();sync();controls.position.dispatchEvent(new Event('change',{bubbles:true}));});
    body.addEventListener('change',sync);sync();
}
