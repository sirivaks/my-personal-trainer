import { describe,expect,it,vi } from 'vitest';
import { MAX_REHEARSAL_PACKAGE_BYTES,readProgrammePackage,readSyntheticProgrammePackage } from './programmePackage';

const sample = {
  name:'Lighthouse practice', id:'fixture-lighthouse', revision:3, schemaVersion:1, sessionDurationCapMinutes:12,
  templates:[{id:'walk',name:'Warm studio circuit',steps:[{id:'step',name:'Supported step',phase:'training',durationMinutes:3}]}],
  weeks:[{days:[{kind:'session',templateId:'walk'},...Array.from({length:6},()=>({kind:'rest'}))]}],
};
const raw=(source:string)=>new TextEncoder().encode(source);
function file(content:Uint8Array, name='new-programme.json') {
  return { name,size:content.byteLength,arrayBuffer:vi.fn(async()=>content.slice().buffer) };
}
describe('training programme file selection',()=>{
  it('validates a new file and returns only canonical programme fields',async()=>{
    const result=await readSyntheticProgrammePackage(file(raw(JSON.stringify(sample,null,2))));
    expect(result).toMatchObject({programme:{id:'fixture-lighthouse',revision:3}});
    expect(result.canonicalSource).toEqual(JSON.stringify(result.programme));
    expect(result.canonicalSource).not.toMatch(/new-programme|\.json/);
  });
  it('rejects invalid UTF-8, malformed JSON, duplicate keys and unsupported fields',async()=>{
    await expect(readSyntheticProgrammePackage(file(Uint8Array.of(0xff)))).rejects.toThrow('UTF-8');
    await expect(readSyntheticProgrammePackage(file(raw('[')))).rejects.toThrow('expected valid JSON');
    await expect(readSyntheticProgrammePackage(file(raw(JSON.stringify(sample).replace('"revision":3','"revision":2,"revision":3'))))).rejects.toThrow('duplicate JSON field');
    await expect(readSyntheticProgrammePackage(file(raw(JSON.stringify({...sample,ownerEmail:'fictional@example.invalid'}))))).rejects.toThrow('unsupported field');
  });
  it('checks format and size before reading bytes and rejects changed files',async()=>{
    const tooBig=file(new Uint8Array(MAX_REHEARSAL_PACKAGE_BYTES+1)),wrong=file(raw('{}'),'item.pdf');
    await expect(readSyntheticProgrammePackage(tooBig)).rejects.toThrow('size limit');
    await expect(readSyntheticProgrammePackage(wrong)).rejects.toThrow('.json');
    expect(tooBig.arrayBuffer).not.toHaveBeenCalled();
    expect(wrong.arrayBuffer).not.toHaveBeenCalled();
    await expect(readProgrammePackage({name:'json.json',size:1,arrayBuffer:async()=>new ArrayBuffer(2)})).rejects.toThrow('changed');
  });
  it('has reusable validation without fixture names but rejects other identifiers in rehearsal',async()=>{
    const selected=file(raw(JSON.stringify({...sample,id:'example-training'})));
    await expect(readProgrammePackage(selected)).resolves.toMatchObject({programme:{id:'example-training'}});
    await expect(readSyntheticProgrammePackage(selected)).rejects.toThrow('fixture- identifier');
  });
});
