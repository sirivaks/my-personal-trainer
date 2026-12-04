import {describe,expect,it,vi} from 'vitest';
import type {GrantSession} from './googleAuth';
import {makeMacLinkSources} from './macPlanLinkSources';

const id='test-fitness-document-10001', sheetId='test-nutrition-sheet-10001';
const owned={
 name:'Eluniva QA Fitness Source',mimeType:'application/vnd.google-apps.document',
 description:'Eluniva native-layout synthetic fixture v1. No personal data.',
 trashed:false,ownedByMe:true,isAppAuthorized:true,shared:false,version:'1',
 permissions:[{type:'user',role:'owner'}],
};
function start(){
 const grant:GrantSession={account:{id:'synthetic-test-owner-10001',name:'QA'},accessToken:'synthetic-access-token-10001',
  expiresAt:Date.now()+60_000,controller:new AbortController()};
 let active:GrantSession|null=grant;
 const spy=vi.fn<typeof fetch>();
 return {grant,spy,reader:makeMacLinkSources(()=>active,spy),disconnect:()=>{active=null;}};
}

describe('Mac synthetic file creation guard',()=>{
 it('does not write to a Sheet unless Google confirms the new file is private and owner-only',async()=>{
  const {grant,spy,reader}=start();
  spy.mockResolvedValueOnce(Response.json({id}))
    .mockResolvedValueOnce(Response.json({...owned,id}))
    .mockResolvedValueOnce(Response.json({id:sheetId}))
    .mockResolvedValueOnce(Response.json({...owned,id:sheetId,name:'Eluniva QA Nutrition Source',
     mimeType:'application/vnd.google-apps.spreadsheet',shared:true}));
  await expect(reader.provision(grant)).rejects.toThrow('could not be verified');
  expect(spy.mock.calls.map(([url,options])=>[new URL(String(url)).pathname,options?.method])).toEqual([
   ['/upload/drive/v3/files','POST'],['/drive/v3/files/'+id,'GET'],
   ['/drive/v3/files','POST'],['/drive/v3/files/'+sheetId,'GET'],
  ]);
  await expect(reader.provision(grant)).rejects.toThrow('could not be verified');
  expect(spy).toHaveBeenCalledTimes(4);
 });
 it('stops subsequent requests if the session changes during creation',async()=>{
  const {grant,spy,reader,disconnect}=start();
  spy.mockImplementationOnce(async()=>{disconnect();return Response.json({id});});
  await expect(reader.provision(grant)).rejects.toThrow('could not be verified');
  expect(spy).toHaveBeenCalledTimes(1);
 });
});
