"""Read both ZIP layers and verify build inputs, publish assets and SEO without deployment."""
import hashlib, io, json, sys, tomllib
from pathlib import Path
from zipfile import ZipFile
from html.parser import HTMLParser
import xml.etree.ElementTree as ET
class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids=[]; self.count=0; self.urls=[]; self.meta={}; self.canonical=''; self.in_schema=False; self.schema=''
    def handle_starttag(self,tag,attrib):
        a=dict(attrib); self.count+=tag=='h1'
        if 'id' in a:self.ids.append(a['id'])
        if tag in ('img','script','link','a'):
            url=a.get('src',a.get('href',''))
            if url.startswith('/'):self.urls.append(url[1:])
        if tag=='meta':self.meta[a.get('name',a.get('property',''))]=a.get('content','')
        if tag=='link' and a.get('rel')=='canonical':self.canonical=a['href']
        if tag=='script' and a.get('type')=='application/ld+json':self.in_schema=True
    def handle_endtag(self,tag):
        if tag=='script':self.in_schema=False
    def handle_data(self,s):
        if self.in_schema:self.schema+=s
outer=Path('release/MyDpYojana_Competition_Delivery.zip')
with ZipFile(outer) as wrapper:
    assert wrapper.testzip() is None
    assert {'mydpyojana-netlify.zip','source/package-lock.json','source/src/engine/planner.ts','source/tests/browser.mjs'}<=set(wrapper.namelist())
    with ZipFile(io.BytesIO(wrapper.read('mydpyojana-netlify.zip'))) as z:
        assert z.testzip() is None; names=set(z.namelist()); html=z.read('index.html').decode()
        page=Page();page.feed(html)
        assert page.count==1 and len(page.ids)==len(set(page.ids)) and set(page.urls)<=names
        assert page.canonical=='https://mydpyojana.com/' and page.meta['description'] and page.meta['og:title'] and page.meta['twitter:card']
        assert json.loads(page.schema)['@type']=='SoftwareApplication'
        ET.fromstring(z.read('sitemap.xml'));assert b'Sitemap:' in z.read('robots.txt')
        cfg=tomllib.loads(z.read('netlify.toml').decode());assert cfg['build']['publish']=='dist'
        headers=cfg['headers'][0]['values'];assert all((k+': '+v).encode() in z.read('_headers') for k,v in headers.items())
        assert {'_redirects','netlify/functions/planner-brief.mjs','scripts/publish.mjs','templates/hda.csv','templates/finance.csv','templates/inventory.csv'}<=names
        assert '<svg' in html and 'Daily decision list' in html
        if len(sys.argv)>1:z.extractall(sys.argv[1])
result={'bothArchivesIntact':True,'entryAtRoot':True,'sourceAndLockfile':True,'preRenderedDashboard':True,'seo':['canonical','meta description','social tags','JSON-LD','sitemap','robots','one H1','local asset references'],'securityHeaders':list(headers)}
Path('qa/package-and-seo.json').write_text(json.dumps(result,indent=2)+'\n')
print('Verified nested artifacts, headers, prerendering and SEO.')
