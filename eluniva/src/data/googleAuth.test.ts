import {describe,expect,it} from 'vitest';
import {ownerOnly,TEST_WORKBOOK_TITLE} from './googleAuth';
const file={id:'app_synthetic_123',name:TEST_WORKBOOK_TITLE,mimeType:'application/vnd.google-apps.spreadsheet',trashed:false,ownedByMe:true,isAppAuthorized:true,permissions:[{type:'user',role:'owner'}]};
describe('workbook admission',()=>{
 it('accepts only the verified selected application workbook',()=>{expect(ownerOnly(file,file.id)).toBe(true);expect(ownerOnly(file,'other_synthetic_id')).toBe(false);expect(ownerOnly({...file,isAppAuthorized:false},file.id)).toBe(false);});
 it('denies anonymous, domain, inherited or explicitly shared access',()=>{for(const type of ['anyone','domain','user'])expect(ownerOnly({...file,permissions:[...file.permissions,{type,role:'reader'}]},file.id)).toBe(false);});
 it('rejects health-record names and unknown privacy',()=>{expect(ownerOnly({...file,name:'Personal Health'},file.id)).toBe(false);expect(ownerOnly({...file,permissions:undefined},file.id)).toBe(false);});
});
