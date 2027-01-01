import {esc,body,css} from './render.mjs';
export const baseFor=(site,origin)=>site.mode==='hosted'?origin+'/b/'+site.handle+'/':'https://'+site.repo.split('/')[0].toLowerCase()+'.github.io/blog/';
const rel=(base,slug='')=>base+slug+(slug?'/':'');
const imgData=b=>/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.data)?b.data:'';
export function layout(site,base,title,content,desc=site.description){
 const color=/^#[a-fA-F0-9]{6}$/.test(site.accent)?site.accent:'#6b3e91';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | '+esc(site.name)+'</title><meta name="description" content="'+esc(desc)+'"><style>'+css+':root{--accent:'+color+'}a{overflow-wrap:anywhere}</style></head><body><header><nav class="wrap"><a class="brand" href="'+esc(base)+'">'+esc(site.name)+'</a><div class="navlinks">'+(site.mode==='github'?'<a href="/">Home</a>':'')+'<a href="'+esc(base)+'">Blog</a></div></nav></header><main>'+content+'</main><footer class="wrap">© '+esc(site.author)+'</footer></body></html>';
}
export function personalArticle(site,base,p,date,asset=imgData){
 return layout(site,base,p.title,'<article class="article"><a href="'+esc(base)+'">← All articles</a><p class="eyebrow">'+esc(p.category)+' · '+esc(date.slice(0,10))+'</p><h1>'+esc(p.title)+'</h1><p class="muted">'+esc(site.author)+' · '+esc(p.tags.join(' · '))+'</p><p class="muted">'+esc(p.summary)+'</p>'+body(p,asset)+'</article>',p.summary);
}
export function personalIndex(site,base,posts){
 return layout(site,base,'Blog','<div class="wrap"><section class="intro"><p class="eyebrow">'+esc(site.author)+'</p><h1>'+esc(site.name)+'</h1><p class="muted">'+esc(site.description)+'</p></section>'+(posts.length?posts.map(p=>'<article class="entry'+(p.image?' has-image':'')+'">'+(p.image?'<img src="'+esc(p.image)+'" alt="'+esc(p.imageAlt)+'" loading="lazy">':'')+'<div><p class="eyebrow">'+esc(p.category)+' · '+esc(p.date.slice(0,10))+'</p><h2><a href="'+esc(rel(base,p.slug))+'">'+esc(p.title)+'</a></h2><p>'+esc(p.summary)+'</p><a href="'+esc(rel(base,p.slug))+'">Read article →</a></div></article>').join(''):'<p class="empty">No published articles yet.</p>')+'</div>');
}
export function personalRSS(site,base,posts){return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>'+esc(site.name)+'</title><link>'+esc(base)+'</link><description>'+esc(site.description||site.name)+'</description>'+posts.map(p=>'<item><title>'+esc(p.title)+'</title><link>'+esc(rel(base,p.slug))+'</link><guid>'+esc(rel(base,p.slug))+'</guid><description>'+esc(p.summary)+'</description><pubDate>'+new Date(p.date).toUTCString()+'</pubDate></item>').join('')+'</channel></rss>'}
export function personalSitemap(base,posts){return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+esc(base)+'</loc></url>'+posts.map(p=>'<url><loc>'+esc(rel(base,p.slug))+'</loc></url>').join('')+'</urlset>'}
