import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteContributor } from '../src/lib/invite.ts';
const email='friend@example.test', callback='https://otw.example.test/auth/confirm';
function fake({existing=true,sendError=null,bindError=null,secondPage=false}={}) {
 const calls=[];
 const client={
  auth:{admin:{
   async listUsers({page}) {calls.push(['list',page]);return {data:{users:secondPage&&page===1?Array.from({length:250},(_,i)=>({id:String(i),email:`other${i}@example.test`})):(existing?[{id:'existing',email:'FRIEND@example.test'}]:[])},error:null};},
   async inviteUserByEmail(address,options) {calls.push(['invite',address,options]);return {data:{user:sendError?null:{id:'new'}},error:sendError};},
  },async signInWithOtp(input) {calls.push(['otp',input]);return {error:sendError};}},
  async rpc(name,args) {calls.push(['bind',name,args]);return {error:bindError};},
  from(table) {return {update(values){return {async eq(key,value){calls.push(['delivery',table,values,key,value]);return {error:null};}};}};},
 };
 return {client,calls};
}
const run=s=>inviteContributor(s.client,email,'invitation',callback);
test('existing verified/shared accounts get a sign-in email, not duplicate signup',async()=>{
 const s=fake();await run(s);
 assert.deepEqual(s.calls,[['list',1],['bind','bind_invitation',{p_invitation:'invitation',p_user:'existing'}],['otp',{email,options:{shouldCreateUser:false,emailRedirectTo:callback}}]]);
});
test('existing account lookup handles pagination and case-insensitive email',async()=>{
 const s=fake({secondPage:true});await run(s);
 assert.deepEqual(s.calls.slice(0,2),[['list',1],['list',2]]);
 assert.equal(s.calls[2][2].p_user,'existing');
});
test('new accounts receive invitations and are then bound to OTW',async()=>{
 const s=fake({existing:false});await run(s);
 assert.deepEqual(s.calls,[['list',1],['invite',email,{redirectTo:callback}],['bind','bind_invitation',{p_invitation:'invitation',p_user:'new'}]]);
});
test('failed binding prevents sending a misleading sign-in email',async()=>{
 const s=fake({bindError:{code:'42501'}});await assert.rejects(()=>run(s),e=>e.status===502);
 assert.equal(s.calls.some(c=>c[0]==='otp'),false);
});
test('rate limits and delivery failures are recorded and never reported as success',async()=>{
 for(const existing of [true,false]) {
  const s=fake({existing,sendError:{code:'over_email_send_rate_limit',status:429}});
  await assert.rejects(()=>run(s),e=>e.status===429);
  assert.deepEqual(s.calls.at(-1),['delivery','invitations',{delivery_error:'over_email_send_rate_limit'},'id','invitation']);
  if(!existing)assert.equal(s.calls.some(c=>c[0]==='bind'),false);
 }
});
