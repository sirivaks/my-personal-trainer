import {safeId} from './googleAuth';
import {LINK_SOURCE,type SourceKind} from './macPlanLinkSources';

interface PickerView {setMimeTypes(value:string):PickerView}
interface PickerBuilder {
 addView(view:PickerView):PickerBuilder;setAppId(value:string):PickerBuilder;setDeveloperKey(value:string):PickerBuilder;
 setOAuthToken(value:string):PickerBuilder;setOrigin(value:string):PickerBuilder;setTitle(value:string):PickerBuilder;
 setCallback(cb:(r:unknown)=>void):PickerBuilder;
 build():{setVisible(show:boolean):void;dispose?:()=>void};
}
type PickerApi={DocsView:new()=>PickerView;PickerBuilder:new()=>PickerBuilder};
type PickerWindow=Window&{gapi?:{load(input:string,cb:{callback:()=>void;onerror:()=>void;timeout:number;ontimeout:()=>void}):void};
 google?:Window['google']&{picker?:PickerApi}};
const getPicker=()=>(window as PickerWindow).google?.picker;
let work:Promise<PickerApi>|undefined;
export function loadMacGooglePicker():Promise<PickerApi>{
 const ready=getPicker();if(ready)return Promise.resolve(ready);
 if(work)return work;
 work=new Promise<PickerApi>((resolve,reject)=>{
  const script=document.createElement('script');
  function fail(){window.clearTimeout(timer);script.remove();reject(new Error('The Google file chooser did not load.'));}
  const timer=window.setTimeout(fail,15000);
  function load(){
   const gapi=(window as PickerWindow).gapi;
   if(!gapi){fail();return;}
   gapi.load('picker',{callback:()=>{
    const picker=getPicker();if(!picker){fail();return;}
    window.clearTimeout(timer);resolve(picker);
   },onerror:fail,timeout:12000,ontimeout:fail});
  }
  if((window as PickerWindow).gapi){load();return;}
  script.src='https://apis.google.com/js/api.js';script.async=true;
  script.onerror=fail;script.onload=load;document.head.append(script);
 }).catch(e=>{work=undefined;throw e;});
 return work;
}
export async function pickMacPlanFile(kind:SourceKind,appId:string,key:string,token:string,signal:AbortSignal):Promise<string|null>{
 const api=await loadMacGooglePicker();
 if(signal.aborted)throw new Error('The Google session ended.');
 return new Promise((resolve,reject)=>{
  let picker:ReturnType<PickerBuilder['build']>|undefined;
  let closed=false;
  const finish=(value:string|null,failed=false)=>{
   if(closed)return;closed=true;window.clearTimeout(timer);signal.removeEventListener('abort',abort);
   try{picker?.setVisible(false);picker?.dispose?.();}catch{/* Picker is already closed. */}
   if(failed)reject(new Error('The Google file chooser did not return a valid file.'));
   else resolve(value);
  };
  const abort=()=>finish(null,true);
  const timer=window.setTimeout(abort,120000);
  signal.addEventListener('abort',abort,{once:true});
  try{
   picker=new api.PickerBuilder().addView(new api.DocsView().setMimeTypes(LINK_SOURCE[kind].mime))
    .setAppId(appId).setDeveloperKey(key).setOAuthToken(token).setOrigin(location.origin)
    .setTitle(kind==='fitness'?'Choose the Fitness test document':'Choose the Nutrition test spreadsheet')
    .setCallback((value)=>{
     const result=value as {action?:unknown;docs?:{id?:unknown;mimeType?:unknown}[]}|null;
     if(result?.action==='cancel')finish(null);
     if(result?.action==='picked'){
      const file=result.docs?.length===1?result.docs[0]:null;
      if(!file||!safeId(file.id)||file.mimeType!==LINK_SOURCE[kind].mime||signal.aborted)finish(null,true);
      else finish(file.id);
     }
    }).build();
   if(closed){try{picker.dispose?.();}catch{/* Already closed. */}return;}
   picker.setVisible(true);
  }catch{abort();}
 });
}
