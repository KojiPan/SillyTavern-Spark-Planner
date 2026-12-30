import test from 'node:test';
import assert from 'node:assert/strict';
import { choiceControl, selectRoundMaterial } from '../selection-state.js';

test('round-only single selection replaces all types; disabling it permits combinations and clearing',()=>{
    const controls=['focus','method','spark'].map(id=>choiceControl({id,unavailable:'false'},true));
    selectRoundMaterial(controls,'focus',true,true);
    assert.deepEqual(controls.map(c=>c.checked),[true,false,false]);
    selectRoundMaterial(controls,'method',true,true);
    assert.deepEqual(controls.map(c=>c.checked),[false,true,false]);
    selectRoundMaterial(controls,'spark',true,false);
    assert.deepEqual(controls.map(c=>c.checked),[false,true,true]);
    for(const control of controls)selectRoundMaterial(controls,control.dataset.id,false,true);
    assert.ok(controls.every(c=>!c.checked));
    assert.ok(controls.every(c=>c.dataset.unavailable==='false'));
});
test('unavailable targets do not clear existing selection; lazily mounted controls retain draft state',()=>{
    const selected=choiceControl({id:'selected'},true),unavailable=choiceControl({id:'off',unavailable:'true'});
    assert.equal(selectRoundMaterial([selected,unavailable],'off',true,true),false);
    assert.equal(selected.checked,true);
    const input={dataset:{},setAttribute:()=>{}};selected.mount(input);
    selected.checked=false;selected.disabled=true;
    assert.equal(input.checked,false);assert.equal(input.disabled,true);
    assert.equal(input.dataset.id,'selected');
});
