import {cp,mkdir} from "node:fs/promises";
await mkdir("dist",{recursive:true});
for(const name of ["_headers","_redirects","assets","favicon.svg","index.html","manifest.webmanifest","robots.txt","sitemap.xml","sw.js","templates"])await cp(name,"dist/"+name,{recursive:true});
