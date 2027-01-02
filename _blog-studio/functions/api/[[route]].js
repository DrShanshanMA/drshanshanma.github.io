import {validate} from '../../public/render.mjs';
import {baseFor} from '../../public/personal-render.mjs';
import {json,cfg,sb,db,byOwner,getSite,identity,active,request,saved,idOK,handleOK,eq,profile,meta} from '../../server/service.mjs';
import {githubStart,githubFinish,githubRepos,selectedRepo,configured} from '../../server/github.mjs';
import {gitContext,latest,publish} from '../../server/git-publish.mjs';
const privateDrafts='/rest/v1/blog_drafts';
const safeSite=(s,origin)=>s?{...s,url:baseFor(s,origin)}:null;
async function hostedRows(e,id){return db(e,'blog_publications?'+eq('owner_id',id)+'&order=date.desc')}
async function statusPosts(e,id,site){
 if(!site)return [];
 if(site.mode==='hosted')return (await hostedRows(e,id)).map(r=>{const p=meta(r);delete p.image;return p});
 return (await latest(await gitContext(e,site,id))).posts;
}
async function hostedPublish(e,id,row,remove){
 const path='blog_publications?'+eq('owner_id',id)+'&'+eq('draft_id',row.id);
 const old=(await db(e,path))[0];
 if(remove){if(!old)throw Error('Article is not published.');await db(e,path,{method:'DELETE'})}
 else{
  const p=validate(row.document);
  if(old&&old.slug!==p.slug)throw Error('Unpublish before changing a published URL.');
  const values={owner_id:id,draft_id:row.id,slug:p.slug,document:p,revision:row.updated_at,date:old?.date||new Date().toISOString()};
  await db(e,'blog_publications?on_conflict=owner_id,draft_id',{...request('POST',values),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
 }
 return {posts:await statusPosts(e,id,{mode:'hosted'})};
}
export async function onRequest({request:req,env}){
 try{
  const e=cfg(env),url=new URL(req.url),route=url.pathname.replace(/^\/api\//,'');
  if(req.method!=='GET'&&req.headers.get('origin')!==url.origin)return json({error:'Invalid origin'},403);
  if(route==='login'&&req.method==='POST'){
   const {email,password}=await req.json();
   const auth=await sb(e,'/auth/v1/token?grant_type=password',null,request('POST',{email,password}));
   if(!auth.user?.id||auth.user.is_anonymous||!await active(e,auth.user.id))return json({error:'Invitation required.'},403);
   return json({access_token:auth.access_token,expires_in:auth.expires_in});
  }
  if(route==='recover'&&req.method==='POST'){
   const {email}=await req.json();
   try{await sb(e,'/auth/v1/recover?redirect_to='+encodeURIComponent(url.origin+'/'),null,request('POST',{email}))}catch{}
   return json({ok:true});
  }
  // A link is consumed only after the recipient deliberately submits the password form.
  if(route==='accept-invitation'&&req.method==='POST'){
   const {token_hash}=await req.json();
   if(typeof token_hash!=='string'||!(/^[a-zA-Z0-9_-]{32,256}$/).test(token_hash))return json({error:'Invalid invitation link.'},400);
   let session;
   try{session=await sb(e,'/auth/v1/verify',null,request('POST',{type:'invite',token_hash}))}
   catch{return json({error:'This invitation has expired or already been used. Ask the administrator for a new invitation.'},400)}
   if(!session.access_token||!idOK(session.user?.id)||session.user.is_anonymous||!await active(e,session.user.id))return json({error:'Invitation is no longer active.'},403);
   return json({access_token:session.access_token});
  }
  const auth=await identity(e,req);
  if(!auth)return json({error:'Sign in with an invited account.'},401);
  const {user,token}=auth,id=user.id,admin=id===e.BLOG_OWNER_ID;
  const site=await getSite(e,id);
  if(route==='drafts'&&req.method==='GET'){
   const drafts=await sb(e,privateDrafts+'?select=id,document,updated_at&order=updated_at.desc',token);
   let posts=[],connectionError='';
   try{posts=await statusPosts(e,id,site)}catch{connectionError=configured(e)?'Connect or reconnect GitHub to load published articles.':'Your website is configured. GitHub authorization still needs to be enabled by the administrator.'}
   return json({drafts,posts,site:safeSite(site,url.origin),admin,githubAvailable:configured(e),connectionError});
  }
  if(route==='github/start'&&req.method==='GET')return json(await githubStart(e,id,url.origin));
  if(route==='github/repos'&&req.method==='GET')return json(await githubRepos(e,id));
  if(route==='admin/members'&&admin&&req.method==='GET')return json({members:await db(e,'blog_members?select=user_id,active')});
  if(req.method!=='POST')return json({error:'Not found'},404);
  const data=await req.json();
  if(route==='password'){
   if(typeof data.password!=='string'||data.password.length<12||data.password.length>200)throw Error('Use a password of at least 12 characters.');
   await sb(e,'/auth/v1/user',token,request('PUT',{password:data.password}));return json({ok:true});
  }
  if(['admin/invite','admin/invite-link'].includes(route)&&admin){
   if(typeof data.email!=='string'||data.email.length>254||!/^\S+@\S+\.\S+$/.test(data.email.trim()))throw Error('Enter an email address.');
   const email=data.email.trim().toLowerCase(),makeLink=route==='admin/invite-link';
   let invited;
   try{
    invited=makeLink
     ?await sb(e,'/auth/v1/admin/generate_link',null,request('POST',{type:'invite',email,redirect_to:url.origin+'/'}),true)
     :await sb(e,'/auth/v1/invite?redirect_to='+encodeURIComponent(url.origin+'/'),null,request('POST',{email}),true);
   }catch(err){
    if(!makeLink&&err.message.includes('(429)'))return json({error:'Email limit reached. Use Generate invitation link instead.'},429);
    throw err;
   }
   const inviteId=invited.id||invited.user?.id;
   if(!idOK(inviteId))throw Error('Invitation created; check Supabase Auth and add membership manually.');
   // Never issue an onboarding link for a confirmed account; Supabase also rejects such invitations.
   if(makeLink&&(invited.email_confirmed_at||invited.user?.email_confirmed_at))throw Error('This person already has a confirmed account.');
   const hash=invited.hashed_token||invited.properties?.hashed_token;
   if(makeLink&&(typeof hash!=='string'||!(/^[a-zA-Z0-9_-]{32,256}$/).test(hash)))throw Error('Could not generate a secure invitation link.');
   await db(e,'blog_members?on_conflict=user_id',{...request('POST',{user_id:inviteId,active:true}),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
   // Fragment is not included in HTTP requests or referrer headers.
   return makeLink?json({url:url.origin+'/#invite_token='+encodeURIComponent(hash)}):json({ok:true});
  }
  if(route==='admin/member'&&admin){
   if(!idOK(data.id)||data.id===id||typeof data.active!=='boolean')throw Error('Invalid member.');
   const updated=await db(e,'blog_members?'+eq('user_id',data.id),saved('PATCH',{active:data.active}));
   if(!updated.length)throw Error('Unknown member.');
   return json({ok:true});
  }
  if(route.startsWith('admin/'))return json({error:'Not authorized'},403);
  if(route==='github/finish')return json(await githubFinish(e,id,url.origin,data));
  if(route==='site'){
   const values=profile(data);
   if(site){
    if(data.mode!==site.mode||data.handle!==site.handle||(site.mode==='github'&&data.repo!==site.repo))throw Error('Publishing destination is fixed after setup. Contact the administrator to migrate it safely.');
    const rows=await byOwner(e,'blog_sites',id,saved('PATCH',values));return json({site:safeSite(rows[0],url.origin)});
   }
   if(!handleOK(data.handle))throw Error('Use 3–40 lowercase letters, numbers or hyphens for your blog address.');
   if(!['hosted','github'].includes(data.mode))throw Error('Choose a publishing method.');
   let repo=null,branch=null;
   if(data.mode==='github'){({repo,branch}=await selectedRepo(e,id,data.repo));if(!branch)throw Error('Repository has no default branch.')}
   const rows=await db(e,'blog_sites',saved('POST',{...values,owner_id:id,mode:data.mode,handle:data.handle,repo,branch}));
   return json({site:safeSite(rows[0],url.origin)});
  }
  if(route==='save'){
   const doc=data.document;
   if(!doc||typeof doc!=='object'||Array.isArray(doc)||typeof doc.title!=='string'||JSON.stringify(doc).length>6500000)throw Error('Invalid or oversized draft.');
   if(data.id&&!idOK(data.id))throw Error('Invalid draft ID');
   const rows=await sb(e,privateDrafts+(data.id?'?'+eq('id',data.id):''),token,saved(data.id?'PATCH':'POST',{document:doc,updated_at:new Date().toISOString()}));
   if(!rows.length)throw Error('Draft not saved.');return json(rows[0]);
  }
  if(!idOK(data.id))throw Error('Invalid draft ID');
  const rows=await sb(e,privateDrafts+'?'+eq('id',data.id),token);
  if(!rows.length||rows[0].owner_id!==id)throw Error('Draft not found.');
  if(route==='publish'||route==='unpublish'){
   if(!site)throw Error('Set up your website first.');
   if(site.mode==='hosted')return json(await hostedPublish(e,id,rows[0],route==='unpublish'));
   return json(await publish(await gitContext(e,site,id),rows[0],route==='unpublish'));
  }
  if(route==='delete'){
   if((await statusPosts(e,id,site)).some(p=>p.id===data.id))throw Error('Unpublish before deleting.');
   await sb(e,privateDrafts+'?'+eq('id',data.id),token,{method:'DELETE'});return json({ok:true});
  }
  return json({error:'Not found'},404);
 }catch(err){return json({error:err instanceof Error?err.message:'Request failed.'},400)}
}
