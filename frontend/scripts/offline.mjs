import { readdir, readFile, writeFile } from "node:fs/promises";
import { sep } from "node:path";

const version = (await readFile(".next/BUILD_ID", "utf8")).trim();
const chunks = (await readdir(".next/static", { recursive: true }))
  .filter((file) => /\.(css|js|woff2)$/.test(file))
  .map((file) => "/_next/static/" + file.split(sep).join("/"));
const assets = (await readdir("public"))
  .filter((file) => /\.(png|webp|svg|webmanifest)$/.test(file))
  .map((file) => "/" + file);
// Include worker chunks even when the user has not yet picked a directory.
await writeFile(
  "public/sw.js",
  `const CACHE="nightpress-${version}";
const shell=${JSON.stringify(["/", ...assets, ...chunks])};
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(shell.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith("nightpress-")&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==self.location.origin||url.protocol==="blob:")return;
  const path=url.pathname;
  // Always take the network for the document so a new build is not trapped behind the old shell.
  if(req.mode==="navigate"||path==="/"){
    event.respondWith(fetch(req).then(response=>{
      if(response.ok)caches.open(CACHE).then(cache=>cache.put("/",response.clone()));
      return response;
    }).catch(()=>caches.open(CACHE).then(cache=>cache.match("/"))));
    return;
  }
  if(shell.includes(path))event.respondWith(caches.open(CACHE).then(cache=>cache.match(path)).then(hit=>hit||fetch(req)));
});
`,
);
