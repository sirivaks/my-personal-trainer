import {describe,expect,it} from 'vitest';
import {allowedGooglePilotOrigin,allowedSheetsPlanRehearsal,allowedLiveSyntheticPlanOrigin} from './googlePilotOrigin';

const client='111111111111-testsyntheticoauthclient.apps.googleusercontent.com';
describe('ELU-27 Google OAuth origin gate',()=>{
 it('accepts only the existing authorized Mac origin for a configured Web client',()=>{
  expect(allowedGooglePilotOrigin('http://localhost:5173',client,true)).toBe(true);
  for(const origin of ['http://127.0.0.1:5173','http://localhost:5174','https://localhost:5173','https://example.chatgpt.site','https://example.github.io','null'])
   expect(allowedGooglePilotOrigin(origin,client,true)).toBe(false);
  expect(allowedGooglePilotOrigin('http://localhost:5173','invalid.apps.googleusercontent.com',true)).toBe(false);
 });
 it('restricts the simulated client to local E2E development ports',()=>{
  const synthetic='synthetic.apps.googleusercontent.com';
  for(const port of ['5174','5175']){
    expect(allowedGooglePilotOrigin('http://127.0.0.1:'+port,synthetic,true)).toBe(true);
    expect(allowedGooglePilotOrigin('http://127.0.0.1:'+port,synthetic,false)).toBe(false);
    expect(allowedGooglePilotOrigin('http://127.0.0.1:'+port,client,true)).toBe(false);
  }
  expect(allowedGooglePilotOrigin('https://example.chatgpt.site',synthetic,true)).toBe(false);
 });
});

it('restricts the planning rehearsal to a single simulated development origin',()=>{
 const fixture='synthetic.apps.googleusercontent.com';
 expect(allowedSheetsPlanRehearsal('http://127.0.0.1:5175',fixture,true)).toBe(true);
 for(const [origin,id,dev] of [
  ['http://127.0.0.1:5175',fixture,false],['http://127.0.0.1:5174',fixture,true],
  ['http://localhost:5173',client,true],['http://127.0.0.1:5175',client,true],
  ['https://example.chatgpt.site',fixture,true],
 ] as const)expect(allowedSheetsPlanRehearsal(origin,id,dev)).toBe(false);
});

it('allows live fictional planner QA only on the true development localhost origin',()=>{
 expect(allowedLiveSyntheticPlanOrigin('http://localhost:5173',client,true)).toBe(true);
 expect(allowedLiveSyntheticPlanOrigin('http://localhost:5173',client,false)).toBe(false);
 expect(allowedLiveSyntheticPlanOrigin('https://localhost:5173',client,true)).toBe(false);
 expect(allowedLiveSyntheticPlanOrigin('http://127.0.0.1:5173',client,true)).toBe(false);
 expect(allowedLiveSyntheticPlanOrigin('https://example.chatgpt.site',client,true)).toBe(false);
 expect(allowedLiveSyntheticPlanOrigin('http://localhost:5173','synthetic.apps.googleusercontent.com',true)).toBe(false);
});
