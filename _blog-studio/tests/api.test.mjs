import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/[[route]].js';
import {onRequest as publicPage} from '../functions/b/[[path]].js';
import {publish,gitContext} from '../server/git-publish.mjs';
import {githubStart,githubFinish} from '../server/github.mjs';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const id='12345678-1234-4234-8234-123456789abc';
const doc={title:'Public article',slug:'test-article',category:'Research',summary:'Summary',tags:[],blocks:[{type:'p',text:'Published body'}]};
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'key',SUPABASE_SERVICE_ROLE_KEY:'server-only',BLOG_OWNER_ID:A,GITHUB_APP_SLUG:'blog-test',GITHUB_CLIENT_ID:'client',GITHUB_CLIENT_SECRET:'secret',GITHUB_SESSION_SECRET:'x'.repeat(32)};
const origin='https://studio.example';
const call=(route,method='GET',data,auth=A,orig=origin)=>onRequest({env,request:new Request(origin+'/api/'+route,{method,headers:{...(auth?{Authorization:'Bearer '+auth}:{}),Origin:orig,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})})});
const page=path=>publicPage({env,request:new Request(origin+path)});
const reply=(d,status=200)=>new Response(JSON.stringify(d),{status});
test('isolated hosted workspaces, snapshots, admin boundary and public pages',async()=>{
 const original=globalThis.fetch;
 let drafts=[{id,owner_id:A,document:structuredClone(doc),updated_at:'2026-12-31T00:00:00Z'}],sites=[],pubs=[],members=[{user_id:A,active:true},{user_id:B,active:true},{user_id:C,active:false}];
 globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input),p=u.pathname,m=opts.method||'GET',v=opts.body?JSON.parse(opts.body):null,t=opts.headers.Authorization?.replace('Bearer ','');
  assert.equal(u.hostname,'example.supabase.co');
  if(p==='/auth/v1/user')return reply({id:t});
  if(p==='/auth/v1/token')return reply({user:{id:v.email},access_token:v.email});
  const map={'blog_members':members,'blog_sites':sites,'blog_drafts':drafts,'blog_publications':pubs};
  const table=p.split('/').at(-1);let rows=map[table];assert.ok(rows,'Unexpected '+p);
  if(table!=='blog_drafts')assert.equal(t,'server-only');else rows=rows.filter(r=>r.owner_id===t&&members.some(m=>m.user_id===t&&m.active));
  for(const [k,val] of u.searchParams)if(val.startsWith('eq.'))rows=rows.filter(r=>r[k]===val.slice(3));
  if(m==='GET')return reply(rows);
  if(m==='PATCH'){rows.forEach(r=>Object.assign(r,v));return reply(rows)}
  if(m==='DELETE'){for(const row of rows){const arr=map[table];arr.splice(arr.indexOf(row),1)}return new Response(null,{status:204})}
  if(m==='POST'){
   if(table==='blog_publications'){const prev=pubs.find(p=>p.owner_id===v.owner_id&&p.draft_id===v.draft_id);if(prev)Object.assign(prev,v);else pubs.push(v);return new Response(null,{status:204})}
   map[table].push(v);return reply([v]);
  }
  throw Error('Unexpected '+m);
 };
 try{
  assert.equal((await call('drafts','GET',null,'')).status,401);
  assert.equal((await call('drafts','GET',null,C)).status,401);
  assert.equal((await call('admin/members','GET',null,B)).status,404);
  assert.equal((await call('admin/member','POST',{id:A,active:false},B)).status,403);
  assert.equal((await call('publish','POST',{id},A,'https://evil.example')).status,403);
  for(const [user,handle] of [[A,'author-one'],[B,'author-two']])assert.equal((await call('site','POST',{mode:'hosted',handle,name:handle,author:handle,description:'My blog',accent:'#6b3e91'},user)).status,200);
  assert.equal((await call('drafts','GET',null,B)).status,200);
  assert.deepEqual((await (await call('drafts','GET',null,B)).json()).drafts,[]);
  assert.equal((await call('publish','POST',{id},B)).status,400);
  assert.equal((await page('/b/author-one/test-article/')).status,404);
  let r=await call('publish','POST',{id});assert.equal(r.status,200,await r.clone().text());
  assert.match(await (await page('/b/author-one/test-article/')).text(),/Published body/);
  assert.equal((await page('/b/author-two/test-article/')).status,404);
  assert.equal((await call('save','POST',{id,document:{...doc,blocks:[{type:'p',text:'PRIVATE REVISION'}]}})).status,200);
  assert.doesNotMatch(await (await page('/b/author-one/test-article/')).text(),/PRIVATE REVISION/);
  assert.equal((await call('delete','POST',{id})).status,400);
  assert.equal((await call('site','POST',{mode:'hosted',handle:'author-two',name:'x',author:'x',description:'',accent:'#123456'})).status,400);
  assert.equal((await call('unpublish','POST',{id})).status,200);
  assert.equal((await page('/b/author-one/test-article/')).status,404);
  assert.equal((await call('admin/member','POST',{id:B,active:false})).status,200);
  assert.equal((await call('drafts','GET',null,B)).status,401);
 }finally{globalThis.fetch=original}
});
test('GitHub atomic publication limited to selected repository and blog directory',async()=>{
 const original=globalThis.fetch;let tree,posts=[],ref;
 globalThis.fetch=async(input,opts={})=>{const u=new URL(input),p=u.pathname,m=opts.method||'GET',v=opts.body?JSON.parse(opts.body):null;
 assert.equal(u.hostname,'api.github.com');assert.ok(p.startsWith('/repos/friend/friend.github.io/'));assert.equal(opts.headers.Authorization,'Bearer test-token');
 if(p.endsWith('/git/ref/heads/main'))return reply({object:{sha:'base'}});
 if(p.endsWith('/git/commits/base'))return reply({tree:{sha:'base-tree'}});
 if(p.endsWith('/contents/blog/manifest.json'))return reply({content:btoa(JSON.stringify(posts))});
 if(p.endsWith('/contents/blog/test-article'))return reply({},404);
 if(p.endsWith('/git/trees')){tree=v.tree;return reply({sha:'new-tree'})}
 if(p.endsWith('/git/commits')&&m==='POST')return reply({sha:'new-commit'});
 if(p.endsWith('/git/refs/heads/main')&&m==='PATCH'){ref=v;posts=JSON.parse(tree.find(e=>e.path==='blog/manifest.json').content);return reply({ok:true})}
 throw Error('Unexpected '+p)};
 try{
 const ctx={site:{repo:'friend/friend.github.io',name:'Friend',author:'Friend',description:'Blog',accent:'#123456',mode:'github'},base:'https://friend.github.io/blog/',BLOG_BRANCH:'main',token:'test-token'};
 const row={id,owner_id:B,updated_at:'2026-12-31T00:00:00Z',document:doc};
 await publish(ctx,row,false);assert.ok(tree.every(e=>e.path.startsWith('blog/')));assert.equal(ref.force,false);assert.equal(posts[0].slug,doc.slug);assert.match(tree.find(e=>e.path==='blog/test-article/index.html').content,/Friend/);assert.doesNotMatch(tree.find(e=>e.path==='blog/test-article/index.html').content,/Shanshan Ma/);
 await publish(ctx,row,true);assert.equal(posts.length,0);
 }finally{globalThis.fetch=original}
});
test('OAuth state is bound to the invited account and origin',async()=>{
 const a=await githubStart(env,A,origin);
 assert.ok(a.url.startsWith('https://github.com/login/oauth/authorize?'));
 await assert.rejects(githubFinish(env,B,origin,{code:'code',state:a.state}),/Invalid GitHub connection state/);
 await assert.rejects(githubFinish(env,A,'https://evil.example',{code:'code',state:a.state}),/expired/);
});
test('administrator can generate private invitation links without sending email; link is single-use',async()=>{
 const original=globalThis.fetch, hash='b'.repeat(64);
 let member=false,consumed=false,generateCalls=0,emailCalls=0;
 globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input),p=u.pathname,v=opts.body?JSON.parse(opts.body):null,t=opts.headers.Authorization?.replace('Bearer ','');
  if(p==='/auth/v1/user')return reply({id:t});
  if(p==='/rest/v1/blog_members'){
   if(opts.method==='POST'){assert.equal(t,'server-only');assert.equal(v.user_id,C);const status=member?200:201;member=true;return new Response(null,{status})}
   const who=u.searchParams.get('user_id')?.slice(3);
   return reply(who===C&&!member?[]:[{user_id:who,active:true}]);
  }
  if(p==='/rest/v1/blog_sites')return reply([]);
  if(p==='/auth/v1/admin/generate_link'){generateCalls++;assert.equal(t,'server-only');assert.equal(v.type,'invite');assert.equal(v.email,'friend@example.test');return reply({id:C,hashed_token:hash,verification_type:'invite',email_confirmed_at:null})}
  if(p==='/auth/v1/invite'){emailCalls++;return reply({},429)}
  if(p==='/auth/v1/verify'){assert.equal(v.type,'invite');assert.equal(v.token_hash,hash);if(consumed)return reply({},403);consumed=true;return reply({user:{id:C},access_token:'test-friend-token'})}
  throw Error('Unexpected endpoint '+p);
 };
 try{
  assert.equal((await call('admin/invite-link','POST',{email:'friend@example.test'},B)).status,403);
  assert.equal(generateCalls,0);
  const r=await call('admin/invite-link','POST',{email:'friend@example.test'});
  assert.equal(r.status,200,await r.clone().text());const link=(await r.json()).url;
  assert.equal(link,origin+'/#invite_token='+hash);assert.equal(emailCalls,0);assert.ok(member);
  const regenerated=await call('admin/invite-link','POST',{email:'friend@example.test'});assert.equal(regenerated.status,200,await regenerated.clone().text());assert.equal((await regenerated.json()).url,link);
  assert.equal((await call('accept-invitation','POST',{token_hash:hash},'', 'https://wrong.example')).status,403);
  const accepted=await call('accept-invitation','POST',{token_hash:hash},'');assert.equal(accepted.status,200);assert.equal((await accepted.json()).access_token,'test-friend-token');
  assert.equal((await call('accept-invitation','POST',{token_hash:hash},'')).status,400);
  const limited=await call('admin/invite','POST',{email:'friend@example.test'});assert.equal(limited.status,429);assert.match((await limited.json()).error,/Generate invitation link/);
 }finally{globalThis.fetch=original}
});

test('academic site publishing destination is owner-only and restricted to main', async()=>{
 const personal={repo:'DrShanshanMA/drshanshanma.github.io',branch:'main',mode:'github'};
 await assert.rejects(gitContext(env,personal,B),/Invalid academic website/);
 await assert.rejects(gitContext(env,{...personal,branch:'blog-studio-development'},A),/Invalid academic website/);
});
