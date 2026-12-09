from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
root=Path.cwd()
release=root/'release'
inner=release/'mydpyojana-netlify.zip'
outer=release/'MyDpYojana_Competition_Delivery.zip'
def add(zipfile,folder,base=''):
    for path in sorted(folder.rglob('*')):
        if path.is_file():
            zipfile.write(path,base+str(path.relative_to(folder)))
with ZipFile(inner,'w',ZIP_DEFLATED) as z: add(z,release/'site')
with ZipFile(outer,'w',ZIP_DEFLATED) as z:
    z.write(inner,inner.name)
    z.write(root/'READ-ME-FIRST.txt','READ-ME-FIRST.txt')
    for folder in ['src','public','scripts','tests','netlify','qa']: add(z,root/folder,'source/'+folder+'/')
    for name in ['index.html','package.json','package-lock.json','tsconfig.json','vite.config.ts','tailwind.config.cjs','postcss.config.cjs','netlify.toml','READ-ME-FIRST.txt']:
        z.write(root/name,'source/'+name)
for path in [inner,outer]:
    with ZipFile(path) as z: assert z.testzip() is None
    print(path.name,path.stat().st_size,'bytes',hashlib.sha256(path.read_bytes()).hexdigest())
