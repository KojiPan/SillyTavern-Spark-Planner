import { KEY } from './core.js';
import { editDialog, insertionFields, insertionValues, insertionSummary } from './editor.js';

export function installDiscoverySettings(panel, context, settings, world, flow, notify) {
    const button=panel.querySelector('[data-discovery-edit]'), summary=panel.querySelector('[data-discovery-insertion-summary]');
    let rendering=0;
    async function render() {
        const version=++rendering;
        const entry=settings().world?(await world.entries()).find(e=>e[KEY]?.kind==='discovery'):null;
        if(version!==rendering || summary.closest('[hidden]'))return;
        button.disabled=!entry;
        const text=entry?insertionSummary(entry):'请先绑定世界书';if(summary.textContent!==text)summary.textContent=text;
    }
    button.addEventListener('click',()=>void (async()=>{
        await world.reload();
        const entry=(await world.entries()).find(e=>e[KEY]?.kind==='discovery');
        if(!entry)throw new Error('本轮分析条目不存在，请重新绑定世界书');
        await editDialog(context,{title:'创作指导插入位置',size:'small',fields:insertionFields(entry),notify,setup:({body,rows})=>{const grid=document.createElement('div');grid.className='spark-field-grid';body.prepend(grid);for(const row of Object.values(rows))grid.append(row);},submit:async v=>{
            await world.discoveryInsertion(insertionValues(v));await render();notify('本轮分析插入设置已保存到原生世界书条目');
        }});
    })().catch(e=>notify(e.message,true)));
    return render;
}
