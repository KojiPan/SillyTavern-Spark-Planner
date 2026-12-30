import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanelHost } from '../panel-host.js';

// Lightweight DOM facade: exercises our lifecycle code, without launching a browser.
test('20 panel open/close cycles reuse nodes, register no duplicate entry and disconnect observers/listeners', async () => {
    class Node extends EventTarget {
        constructor(){super();this.children=[];this.classList={add(){}};this.properties=new Map();this.writes=0;this.style={getPropertyValue:key=>this.properties.get(key),setProperty:(key,value)=>{this.properties.set(key,value);this.writes++;}};}
        append(...nodes){for(const node of nodes){node.remove();node.parent=this;this.children.push(node);}}
        remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);this.parent=null;}
        setAttribute(){}
        get isConnected(){return !!this.parent;}
        getBoundingClientRect(){return {width:800,left:20};}
        querySelector(){return closeButton;}
    }
    const globals=['document','window','ResizeObserver','innerHeight','innerWidth'];
    const original=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
    const body=new Node(),panel=new Node(),closeButton=new Node(),menu=new Node(),settings=new Node(),compose=new Node(),center=new Node();
    const listeners=new Map(),viewportListeners=new Map(),observers=[];
    const events=map=>({addEventListener:(name,fn)=>{if(!map.has(name))map.set(name,new Set());map.get(name).add(fn);},removeEventListener:(name,fn)=>map.get(name)?.delete(fn)});
    let dlg,opened=0,closed=0;
    class Popup {
        constructor(content,_type,_text,options){this.options=options;this.dlg=dlg=new Node();this.dlg.append(content);body.append(this.dlg);}
        show(){this.dlg.open=true;this.onOpen?.();return new Promise(resolve=>{this.finish=resolve;});}
        async completeCancelled(){this.dlg.open=false;this.options.onClose();this.dlg.remove();this.finish();}
    }
    const registrations=[];
    const context=()=>({Popup,POPUP_TYPE:{DISPLAY:1},eventTypes:{APP_READY:'ready'},eventSource:{on:(...args)=>registrations.push(args)}});
    try {
        Object.defineProperty(globalThis,'document',{configurable:true,value:{body,createElement:()=>new Node(),querySelector:selector=>({'#form_sheld':compose,'#sheld':center,'#extensionsMenu':menu,'#extensions_settings2, #extensions_settings':settings})[selector]}});
        Object.defineProperty(globalThis,'window',{configurable:true,value:{...events(listeners),visualViewport:{height:900,width:1000,...events(viewportListeners)}}});
        Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:class {constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}observe(node){this.targets.add(node);}disconnect(){this.targets.clear();}}});
        Object.defineProperty(globalThis,'innerHeight',{configurable:true,value:900});Object.defineProperty(globalThis,'innerWidth',{configurable:true,value:1000});
        const host=createPanelHost(panel,context,()=>{assert.equal(host.isOpen(),true);opened++;},()=>closed++);
        assert.equal(observers[0].targets.size,0);assert.equal(menu.children.length,1);
        registrations[0][1]();assert.equal(menu.children.length,1);
        for(let i=0;i<20;i++){
            await host.open();await host.open();assert.equal(host.isOpen(),true);assert.equal(observers[0].targets.size,2);
            assert.equal(dlg.children[0],panel);const writes=dlg.writes;observers[0].callback();assert.equal(dlg.writes,writes);
            await host.close();assert.equal(host.isOpen(),false);assert.equal(observers[0].targets.size,0);
            assert.equal([...listeners.values(),...viewportListeners.values()].reduce((n,set)=>n+set.size,0),0);
        }
        assert.equal(opened,20);assert.equal(closed,20);assert.equal(menu.children.length,1);assert.equal(registrations.length,1);
    } finally {
        for(const [key,descriptor] of original)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
});
