/* Versioned static shell only. Authenticated API responses are NEVER cached. */
const PREFIX='never-map-shell-',CACHE=PREFIX+'__CACHE_VERSION__';
const CORE=__CORE_ASSETS__;
const ENTRY=__ENTRY_SCRIPT__;
// Hosting canonicalizes /index.html to /. Redirected responses fail navigation
// requests with redirect mode "manual" in Chromium (ERR_FAILED).
function navigationSafe(response){return response.redirected?new Response(response.body,{status:response.status,statusText:response.statusText,headers:response.headers}):response;}
function staticURL(url){return url.origin===self.location.origin && /^\/(assets|fonts)\//.test(url.pathname) && !url.search;}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // A failed core download leaves the previous working shell in control.
  const resources=await Promise.all(CORE.map(async url=>{
    const response=await fetch(new Request(url,{cache:'reload',credentials:'omit'}));
    if(!response.ok)throw new Error('Core asset unavailable');
    if(url==='/index.html'){if(!(await response.clone().text()).includes(ENTRY))throw new Error('Mixed shell versions');}
    else if((response.headers.get('Content-Type') || '').includes('text/html'))throw new Error('Invalid static asset');
    return [url,navigationSafe(response)];
  }));
  await Promise.all(resources.map(([url,response])=>cache.put(url,response)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=(await caches.keys()).filter(key=>key.startsWith(PREFIX));
  const previous=keys.filter(key=>key!==CACHE).slice(-1);
  await Promise.all(keys.filter(key=>key!==CACHE&&!previous.includes(key)).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==self.location.origin || url.pathname.startsWith('/api/'))return;
  if(request.mode==='navigate' && (url.pathname==='/'||url.pathname==='/index.html')){
    event.respondWith((async()=>{let cached;try{cached=await(await caches.open(CACHE)).match('/index.html');}catch{}return cached?navigationSafe(cached):fetch(request);})());return;
  }
  if(staticURL(url))event.respondWith((async()=>{
    // Android may reclaim CacheStorage or deny writes under disk pressure.
    // A healthy script from the network / APK must still reach the editor.
    let cache,cached;
    try {
      cache=await caches.open(CACHE);
      // The prefetch omits Origin, ES modules send it. Hosts may set Vary:
      // Origin even on public, content-hashed assets. Only ignore it for
      // same-origin, queryless static files inside our own shell caches.
      const options={ignoreVary:true};
      cached=await cache.match(request,options);
      if(!cached){
        for(const key of await caches.keys()){
          if(!key.startsWith(PREFIX)||key===CACHE)continue;
          cached=await (await caches.open(key)).match(request,options);
          if(cached)break;
        }
      }
    } catch {}
    if(cached)return cached;
    const response=await fetch(request);
    if(cache && response.ok && response.type!=='opaque' && !(response.headers.get('Content-Type') || '').includes('text/html')){
      try{await cache.put(request,response.clone());}catch{}
    }
    return response;
  })());
});
self.addEventListener('message',event=>{
  if(!event.data || event.data.type!=='WARM_STATIC' || !Array.isArray(event.data.urls))return;
  const urls=[...new Set(event.data.urls)].filter(value=>{try{return staticURL(new URL(value,self.location.origin));}catch{return false;}}).slice(0,50);
  event.waitUntil((async()=>{const cache=await caches.open(CACHE);for(const url of urls){try{if(!await cache.match(url)){const response=await fetch(new Request(url,{credentials:'omit'}));if(response.ok && !(response.headers.get('Content-Type') || '').includes('text/html'))await cache.put(url,response);}}catch{}}})());
});
