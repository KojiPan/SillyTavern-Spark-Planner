import { selectedEntryActions } from './selected-entry.js';
import { measureRender } from './render-performance.js';
// Small shared UI primitives; colors remain entirely owned by the Tavern theme.
export function bindMaterialChip(chip,remove,{view,edit,deselect}) {
    const dispose=selectedEntryActions(chip,{view,edit});
    const cancel=event=>{event.stopPropagation();void deselect();};
    remove.addEventListener('click',cancel);
    return ()=>{dispose();remove.removeEventListener('click',cancel);};
}
export function matchesMaterialFilters(item,{query='',type='',position='',packIds=null}={}) {
    return (!query || item.search.includes(query)) && (!type || item.type===type) && (!position || String(item.position)===position) && (packIds===null || packIds.has(item.packId));
}
export function selectVisibleMaterials(selected,visible,select) {
    const result=structuredClone(selected);
    for(const item of visible) {
        result[item.type]=result[item.type].filter(id=>id!==item.id);
        if(select && !item.unavailable)result[item.type].push(item.id);
    }
    return result;
}
export function controlPalette(color) {
    const channels=String(color).match(/[\d.]+/g)?.slice(0,3).map(Number);
    if(!channels || channels.length!==3)return {fill:color,ink:'#141414'};
    const rgb=channels.map(n=>Math.max(0,Math.min(255,n*(String(color).startsWith('color(srgb ')?255:1))));
    const linear=rgb.map(n=>{const c=n/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
    const luminance=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
    return {fill:`rgb(${rgb.join(' ')})`,ink:luminance>.179?'#000':'#fff'};
}
export function syncControlColors(root) {
    return measureRender('syncControlColors', 'theme', () => syncPalette(root));
}
function syncPalette(root) {
    if(!root?.isConnected)return;
    let probe=root.querySelector(':scope > [data-control-probe]');
    if(!probe){probe=document.createElement('span');probe.hidden=true;probe.dataset.controlProbe='';probe.style.color='var(--spark-accent)';root.append(probe);}
    const palette=controlPalette(getComputedStyle(probe).color);
    for(const [key,value] of [['--spark-control-fill',palette.fill],['--spark-control-ink',palette.ink]]) {
        if(root.style.getPropertyValue(key)!==value)root.style.setProperty(key,value);
    }
}
export function moreMenu(label='更多'){
    const menu=document.createElement('details');menu.className='spark-more-menu';menu.dataset.moreMenu='';
    const summary=document.createElement('summary');summary.textContent=label;summary.setAttribute('aria-label',label);summary.setAttribute('aria-haspopup','menu');
    const content=document.createElement('div');content.className='spark-menu-items';content.setAttribute('role','menu');menu.append(summary,content);
    content.addEventListener('click',event=>{if(event.target.closest('button') && !event.target.closest('button').disabled)menu.open=false;});
    menu.addEventListener('focusout',event=>{if(event.relatedTarget && !menu.contains(event.relatedTarget))menu.open=false;});
    summary.addEventListener('keydown',event=>{if(!['ArrowDown','ArrowUp'].includes(event.key))return;event.preventDefault();menu.open=true;const buttons=[...content.querySelectorAll('button:not([hidden]):not(:disabled)')];buttons[event.key==='ArrowDown'?0:buttons.length-1]?.focus();});
    content.addEventListener('keydown',event=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();const buttons=[...content.querySelectorAll('button:not([hidden]):not(:disabled)')],index=buttons.indexOf(document.activeElement);buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();});
    return {menu,content};
}
let menusInstalled=false;
export function installMenuDismissal(){
    if(menusInstalled)return;menusInstalled=true;
    document.addEventListener('pointerdown',event=>{for(const menu of document.querySelectorAll('[data-more-menu][open]'))if(!menu.contains(event.target))menu.open=false;});
    document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const top=[...document.querySelectorAll('dialog[open]')].at(-1);const open=[...document.querySelectorAll('[data-more-menu][open]')].filter(menu=>!top || top.contains(menu));if(!open.length)return;event.preventDefault();event.stopImmediatePropagation();for(const menu of open){menu.open=false;menu.querySelector('summary').focus({preventScroll:true});}},true);
}
export function readingText(text){
    const div=document.createElement('div');div.className='spark-reading';setReadingText(div,text);return div;
}
let markdown;
export function setReadingText(node,text){
    text=String(text || '');if(node.sparkRaw===text)return;node.sparkRaw=text;
    const libs=globalThis.SillyTavern?.libs;
    if(libs?.showdown && libs?.DOMPurify){
        markdown ||= new libs.showdown.Converter({tables:true,strikethrough:true,simpleLineBreaks:true});
        node.innerHTML=libs.DOMPurify.sanitize(markdown.makeHtml(text),{ALLOWED_TAGS:['p','br','h1','h2','h3','h4','h5','h6','ul','ol','li','strong','em','del','blockquote','code','pre','hr','a','table','thead','tbody','tr','td','th'],ALLOWED_ATTR:['href','title']});node.classList.add('spark-markdown');
    }else node.textContent=text;
}
