// Keep environment-dependent APIs here. Do not patch globals owned by the host.
export function newUuid(cryptoApi=globalThis.crypto) {
    if(typeof cryptoApi?.randomUUID==='function')try{return cryptoApi.randomUUID();}catch{ /* Fall back if a browser exposes but restricts it. */ }
    if(typeof cryptoApi?.getRandomValues!=='function')throw new Error('浏览器不支持安全随机数，无法创建素材 ID');
    const bytes=new Uint8Array(16);cryptoApi.getRandomValues(bytes);
    bytes[6]=(bytes[6]&0x0f)|0x40;
    bytes[8]=(bytes[8]&0x3f)|0x80;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export async function writeClipboardText(text,{navigator:nav=globalThis.navigator,document:doc=globalThis.document}={}) {
    const value=String(text);
    if(typeof nav?.clipboard?.writeText==='function')try{await nav.clipboard.writeText(value);return;}catch{ /* Permission denial can still allow a user-initiated legacy copy. */ }
    if(!doc?.body || typeof doc.execCommand!=='function')throw new Error('浏览器未允许自动复制，请手动选择文本复制');
    const active=doc.activeElement,selection=doc.getSelection?.();
    const ranges=selection?Array.from({length:selection.rangeCount},(_,i)=>selection.getRangeAt(i).cloneRange()):[];
    const inputSelection=typeof active?.selectionStart==='number'?{start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection}:null;
    const textarea=doc.createElement('textarea');textarea.value=value;textarea.readOnly=true;
    textarea.setAttribute('aria-label','临时复制内容');
    Object.assign(textarea.style,{position:'fixed',top:'0',left:'0',width:'1px',height:'1px',opacity:'0',pointerEvents:'none'});
    // A modal dialog makes the rest of the document inert. Copy inside its scope.
    const container=active?.closest?.('dialog[open]') || Array.from(doc.querySelectorAll?.('dialog[open]') || []).at(-1) || doc.body;
    try {
        container.append(textarea);textarea.focus({preventScroll:true});textarea.select();textarea.setSelectionRange(0,value.length);
        if(!doc.execCommand('copy'))throw new Error('浏览器未允许自动复制，请手动选择文本复制');
    } finally {
        textarea.remove();
        try{
            if(active?.isConnected!==false)active?.focus?.({preventScroll:true});
            if(inputSelection)active.setSelectionRange(inputSelection.start,inputSelection.end,inputSelection.direction);
            if(selection){selection.removeAllRanges();for(const range of ranges)selection.addRange(range);}
        }catch{ /* A concurrently closed dialog has no focus/selection to restore. */ }
    }
}
