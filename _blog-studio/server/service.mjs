export const json=(r,s=200)=>new Response(JSON.stringify(r),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export const request=(method,body)=>({method,body:JSON.stringify(body)});
export const idOK=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export const handleOK=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s);
export const eq=(k,v)=>k+'=eq.'+encodeURIComponent(v);
export function cfg(e){
 for(const k of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY','BLOG_OWNER_ID'])if(!e[k])throw Error('BlogStudio setup incomplete.');
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(e.SUPABASE_URL)||!idOK(e.BLOG_OWNER_ID))throw Error('Invalid config.');
 return e;
}
export async function sb(e,path,token,opts={},admin=false){
 const key=admin?e.SUPABASE_SERVICE_ROLE_KEY:e.SUPABASE_PUBLISHABLE_KEY;
 const r=await fetch(e.SUPABASE_URL+path,{...opts,headers:{apikey:key,...(admin?{Authorization:'Bearer '+key}:token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...opts.headers}});
 if(!r.ok)throw Error('Account or data request failed ('+r.status+').');
 // PostgREST's return=minimal writes can succeed with 200 or 201 and no body, not only 204.
 if(r.status===204||r.status===205)return null;
 const raw=await r.text();
 if(!raw.trim()){
  if(/(?:^|[,; ])return=minimal(?:$|[,; ])/.test(opts.headers?.Prefer||''))return null;
  throw Error('The account service returned an empty response.');
 }
 try{return JSON.parse(raw)}catch{throw Error('The account service returned an invalid response.')}
}
export const db=(e,path,opts={})=>sb(e,'/rest/v1/'+path,null,opts,true);
export const byOwner=(e,table,id,opts={})=>db(e,table+'?'+eq('owner_id',id),opts);
export const getSite=async(e,id)=>(await byOwner(e,'blog_sites',id))[0]||null;
export const active=async(e,id)=>!!(await db(e,'blog_members?select=active&'+eq('user_id',id)))[0]?.active;
export async function identity(e,req){
 const m=req.headers.get('authorization')?.match(/^Bearer (.+)$/);
 if(!m)return null;
 const user=await sb(e,'/auth/v1/user',m[1]);
 if(!idOK(user.id)||user.is_anonymous||!await active(e,user.id))return null;
 return {user,token:m[1]};
}
export function saved(method,body){return {...request(method,body),headers:{Prefer:'return=representation'}}}
export function profile(data){
 const t=(k,max,required=true)=>{const v=data[k];if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid '+k);return v.trim()};
 const s={name:t('name',100),author:t('author',100),description:t('description',500,false),accent:t('accent',7)};
 if(!/^#[0-9a-fA-F]{6}$/.test(s.accent))throw Error('Invalid accent color');
 return s;
}
export function meta(row){
 const p=row.document;return {id:row.draft_id,slug:p.slug,title:p.title,summary:p.summary,category:p.category,tags:p.tags,date:row.date,image:p.cover?.data||'',imageAlt:p.cover?.alt||'',revision:row.revision};
}
