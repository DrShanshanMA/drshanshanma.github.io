import {cfg,db,eq,handleOK,meta} from '../../server/service.mjs';
import {baseFor,personalIndex,personalArticle,personalRSS,personalSitemap} from '../../public/personal-render.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const response=(body,status=200,type='text/html; charset=utf-8')=>new Response(body,{status,headers:{...headers,'Content-Type':type}});
export async function onRequest({request,env}){
 try{
  if(!['GET','HEAD'].includes(request.method))return response('Method not allowed',405,'text/plain');
  const url=new URL(request.url),parts=url.pathname.replace(/^\/b\//,'').replace(/\/$/,'').split('/');
  if(parts.length>2||!handleOK(parts[0]))return response('Blog not found',404,'text/plain');
  const e=cfg(env),site=(await db(e,'blog_sites?'+eq('handle',parts[0])+'&mode=eq.hosted'))[0];
  if(!site)return response('Blog not found',404,'text/plain');
  const base=baseFor(site,url.origin),slug=parts[1];
  if(slug&&!['rss.xml','sitemap.xml'].includes(slug)){
   if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))return response('Article not found',404,'text/plain');
   const row=(await db(e,'blog_publications?'+eq('owner_id',site.owner_id)+'&'+eq('slug',slug)))[0];
   return row?response(personalArticle(site,base,row.document,row.date)):response('Article not found',404,'text/plain');
  }
  const posts=(await db(e,'blog_publications?'+eq('owner_id',site.owner_id)+'&order=date.desc')).map(meta);
  if(slug==='rss.xml')return response(personalRSS(site,base,posts),200,'application/rss+xml; charset=utf-8');
  if(slug==='sitemap.xml')return response(personalSitemap(base,posts),200,'application/xml; charset=utf-8');
  return response(personalIndex(site,base,posts));
 }catch{return response('Blog unavailable',503,'text/plain')}
}
