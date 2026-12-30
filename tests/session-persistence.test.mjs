import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserClient, createServerClient } from '@supabase/ssr';

test('persistent session cookies survive a new client and expired access tokens refresh server-side',async(t)=>{
 const jar=new Map(),writes=[];
 const cookies={getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>{for(const c of values){writes.push(c);if(c.options.maxAge===0)jar.delete(c.name);else jar.set(c.name,c.value)}}};
 const user={id:'10000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'synthetic@example.test'};
 const now=Math.floor(Date.now()/1000);
 const token=exp=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,exp,iat:now,aud:'authenticated'})).toString('base64url'),'synthetic-test-signature'].join('.');
 let refreshes=0;
 const fetcher=async(input)=>{
  const url=String(input);
  if(url.includes('/token')) {refreshes++;return Response.json({access_token:token(now+7200),refresh_token:'rotated-test-refresh',expires_in:3600,token_type:'bearer',user});}
  if(url.endsWith('/user'))return Response.json(user);
  throw new Error('Unexpected mock request');
 };
 const options={cookies,global:{fetch:fetcher},auth:{autoRefreshToken:false,detectSessionInUrl:false,persistSession:true},isSingleton:false};
 const first=createBrowserClient('https://example.supabase.co','synthetic-public-key',options);
 assert.equal((await first.auth.setSession({access_token:token(now+60),refresh_token:'test-refresh'})).error,null);
 assert(writes.some(c=>c.options.maxAge>86400&&c.options.path==='/'&&c.options.sameSite==='lax'));
 const second=createBrowserClient('https://example.supabase.co','synthetic-public-key',options);
 assert.equal((await second.auth.getUser()).data.user.id,user.id);
 t.mock.timers.enable({apis:['Date'],now:(now+120)*1000});
 const server=createServerClient('https://example.supabase.co','synthetic-public-key',{cookies,global:{fetch:fetcher}});
 assert.equal((await server.auth.getUser()).data.user.id,user.id);
 assert.equal(refreshes,1);
 t.mock.timers.reset();
 const reopened=createBrowserClient('https://example.supabase.co','synthetic-public-key',options);
 assert.equal((await reopened.auth.getSession()).data.session.refresh_token,'rotated-test-refresh');
});
