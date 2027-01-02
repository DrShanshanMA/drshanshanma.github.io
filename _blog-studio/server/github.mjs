import {request,byOwner,db,saved,eq} from './service.mjs';
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const configured=e=>!!(e.GITHUB_APP_SLUG&&e.GITHUB_CLIENT_ID&&e.GITHUB_CLIENT_SECRET&&e.GITHUB_SESSION_SECRET?.length>=32);
export {configured};
async function key(e){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(e.GITHUB_SESSION_SECRET)),'AES-GCM',false,['encrypt','decrypt'])}
async function seal(e,id,value){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},await key(e),enc.encode(JSON.stringify(value)));return b64(iv)+'.'+b64(cipher)}
async function open(e,id,value){const [i,c]=value.split('.');return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(i),additionalData:enc.encode(id)},await key(e),un64(c))))}
export async function githubStart(e,id,origin){
 if(!configured(e))throw Error('GitHub authorization has not been configured on this deployment. Contact the administrator.');
 const state=await seal(e,id,{expires:Date.now()+600000,origin,nonce:crypto.randomUUID()});
 const redirect=origin+'/github-callback.html';
 const url=new URL('https://github.com/login/oauth/authorize');url.search=new URLSearchParams({client_id:e.GITHUB_CLIENT_ID,state,redirect_uri:redirect});
 return {url:url.href,state,install:'https://github.com/apps/'+encodeURIComponent(e.GITHUB_APP_SLUG)+'/installations/new'};
}
export async function githubFinish(e,id,origin,data){
 if(!configured(e)||typeof data.code!=='string'||typeof data.state!=='string')throw Error('Invalid GitHub connection');
 let state;try{state=await open(e,id,data.state)}catch{throw Error('Invalid GitHub connection state.')}
 if(state.expires<Date.now()||state.origin!==origin)throw Error('GitHub connection expired.');
 const r=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:e.GITHUB_CLIENT_ID,client_secret:e.GITHUB_CLIENT_SECRET,code:data.code,redirect_uri:origin+'/github-callback.html'})});
 const a=await r.json();if(!r.ok||!a.access_token)throw Error('GitHub authorization was not completed.');
 const expires=new Date(Date.now()+Math.min(a.expires_in||28800,28800)*1000).toISOString();
 const boxed=await seal(e,id,{token:a.access_token});
 await db(e,'blog_github_sessions?on_conflict=owner_id',{...request('POST',{owner_id:id,ciphertext:boxed,expires_at:expires}),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
 return githubRepos(e,id);
}
export async function githubToken(e,id){
 if(!configured(e))throw Error('GitHub is not configured.');
 const s=(await byOwner(e,'blog_github_sessions',id))[0];
 if(!s||Date.parse(s.expires_at)<=Date.now())throw Error('Connect or reconnect GitHub to continue.');
 return (await open(e,id,s.ciphertext)).token;
}
export async function github(token,path,opts={}){
 const r=await fetch('https://api.github.com'+path,{...opts,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'BlogStudio','Content-Type':'application/json',...opts.headers}});
 if(r.status===404&&opts.allowMissing)return null;
 if(!r.ok)throw Error('GitHub request failed ('+r.status+'). Reconnect if needed.');
 return r.json();
}
export async function githubRepos(e,id){
 const token=await githubToken(e,id), user=await github(token,'/user'), all=await github(token,'/user/installations?per_page=100'),list=[];
 for(const i of all.installations||[]){
  if(i.account?.login?.toLowerCase()!==user.login.toLowerCase())continue;
  const res=await github(token,'/user/installations/'+i.id+'/repositories?per_page=100');
  for(const r of res.repositories||[])if(r.owner?.login?.toLowerCase()===user.login.toLowerCase()&&r.name.toLowerCase()===user.login.toLowerCase()+'.github.io'&&r.permissions?.push!==false)list.push({repo:r.full_name,branch:r.default_branch});
 }
 return {repos:list};
}
export async function selectedRepo(e,id,repo){
 const {repos}=await githubRepos(e,id);
 const found=repos.find(x=>x.repo.toLowerCase()===String(repo).toLowerCase());
 if(!found)throw Error('Select a personal GitHub Pages repository you have authorized.');
 // The owner approved activating the public academic Blog; other accounts must never target it.
 if(found.repo.toLowerCase()==='drshanshanma/drshanshanma.github.io'){
  if(id!==e.BLOG_OWNER_ID)throw Error('That repository belongs to the platform owner.');
  found.branch='main';
 }
 return found;
}
