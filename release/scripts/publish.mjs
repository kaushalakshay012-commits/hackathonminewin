import {cp,mkdir} from "node:fs/promises";
await mkdir("dist",{recursive:true});
for(const name of ["_headers","_redirects","assets","favicon.png","favicon.svg","icon-192.png","index.html","logo.png","manifest.webmanifest","og-card.png","robots.txt","sitemap.xml","sw.js","templates","disclaimer","guide","developer","hi"])await cp(name,"dist/"+name,{recursive:true});
