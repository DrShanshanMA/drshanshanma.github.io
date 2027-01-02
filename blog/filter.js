const search=document.querySelector("#search"),category=document.querySelector("#category"),empty=document.querySelector("#empty");
function filter(){let visible=0;document.querySelectorAll(".entry").forEach(p=>{p.hidden=!(p.dataset.search.includes(search.value.trim().toLowerCase())&&(!category.value||p.dataset.category===category.value));p.style.display=p.hidden?"none":"";if(!p.hidden)visible++});empty.hidden=visible>0}
search.addEventListener("input",filter);category.addEventListener("change",filter);
