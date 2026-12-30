import test from 'node:test';
import assert from 'node:assert/strict';
import { versionsOf, resolveSkills, resolveVersion } from '../model-versions.js';
import { insertionFields, insertionValues, INSERT_POSITIONS } from '../editor.js';

const tags=[{id:'a',name:'Alpha',groups:[['alpha']]},{id:'b',name:'Beta',groups:[['beta']]}];
const defaultVersion={id:'default',tagId:null,body:'DEFAULT',recommendation:'DEFAULT_CONDITION',ecotEnabled:true,ecotText:'DEFAULT_ECOT',ecotOutlet:'DefaultOutlet'};
const dedicated={id:'specific',tagId:'a',body:'SPECIFIC',recommendation:'',ecotEnabled:false,ecotText:'',ecotOutlet:'SpecificOutlet'};

test('three model configurations resolve a whole Generation version, never fill empty specific fields from default or owner',()=>{
    const owner={id:'skill',type:'spark',body:'LEGACY_MUST_NOT_LEAK',recommendation:'LEGACY_CONDITION',ecotText:'LEGACY_ECOT'};
    for(const model of ['alpha','other',null])assert.equal(resolveSkills([{...owner,versions:[defaultVersion]}],model,tags)[0].body,'DEFAULT');
    assert.equal(resolveSkills([{...owner,versions:[dedicated]}],'other',tags).length,0);
    for(const versions of [[dedicated],[defaultVersion,dedicated]]){
        const result=resolveSkills([{...owner,versions}],'alpha',tags)[0];
        assert.equal(result.body,'SPECIFIC');assert.equal(result.recommendation,'');assert.equal(result.ecotEnabled,false);assert.equal(result.ecotText,'');assert.equal(result.ecotOutlet,'SpecificOutlet');
    }
    const empty=resolveVersion({...owner,versions:[defaultVersion,{...dedicated,body:''}]},'alpha',tags).version;
    assert.equal(empty.body,'');assert.equal(empty.recommendation,'');
    assert.equal(resolveVersion({...owner,versions:[dedicated]},'other',tags).version,undefined);
});

test('version draft clones do not share mutable content or change the source; explicit no-default and legacy are distinct',()=>{
    const item={versions:[{...dedicated,extra:{nested:['original']}}]};
    const copy=versionsOf(item);copy[0].extra.nested.push('copy');copy[0].ecotText='changed';
    assert.deepEqual(item.versions[0].extra.nested,['original']);assert.equal(item.versions[0].ecotText,'');
    assert.equal(versionsOf(item).some(v=>v.tagId==null),false);
    assert.equal(versionsOf({body:'legacy'})[0].tagId,null);
    assert.deepEqual(versionsOf({versions:[]}),[]);
});

test('all host insertion enums and roles serialize without changing preserved numeric fields',()=>{
    assert.deepEqual(INSERT_POSITIONS.map(([value])=>value),['0','1','2','3','4','5','6','7']);
    const native={position:4,role:2,depth:19,order:-2.5,probability:35.5,outletName:'custom'};
    const values=Object.fromEntries(Object.entries(insertionFields(native)).map(([key,spec])=>[key,String(spec.value)]));
    for(const [position] of INSERT_POSITIONS){
        const result=insertionValues({...values,position});
        assert.equal(result.position,Number(position));for(const key of ['role','depth','order','probability','outletName'])assert.equal(result[key],native[key]);
    }
});
