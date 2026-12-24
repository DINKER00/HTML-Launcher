import { readZip, mime } from './zip.js';
import { saveApp } from './database.js';
const textDecoder=new TextDecoder();
function safePath(path){const clean=path.replace(/\\/g,'/').replace(/^\.\//,'');if(clean.startsWith('/')||clean.split('/').includes('..'))return null;return clean;}
function findRoot(files){
  // Prefer the conventional ZIP-root entry point. If it is absent, accept one
  // unambiguous nested index.html without moving or rewriting any project files.
  const indexes=files.filter(f=>f.path.split('/').at(-1).toLowerCase()==='index.html');
  const root=indexes.find(f=>!f.path.includes('/'));
  if(root)return root.path;
  if(indexes.length===1)return indexes[0].path;
  if(indexes.length>1){
    throw new Error('This ZIP contains multiple possible index.html entry points and none is at the ZIP root. Please package one application clearly, or remove the unrelated HTML files.');
  }
  throw new Error('This ZIP does not contain an index.html entry point. The launcher could not find a compatible HTML application.');
}
function validateApplication(html, doc, entry){
  if(!doc.documentElement || !doc.body){
    throw new Error(`The file "${entry}" is not a valid HTML document. This ZIP is not compatible.`);
  }
  const body=doc.body;
  const hasContent=Boolean((body.textContent||'').trim()) || body.children.length>0;
  if(!hasContent){
    throw new Error(`The file "${entry}" is empty or contains no usable page content. This ZIP is not compatible.`);
  }
  // Accept common app/game entry points: scripts, canvas/WebGL, interactive
  // controls, app landmarks, and custom app elements. Do not require a title
  // or favicon; those are optional metadata and receive safe fallbacks.
  const appSignals=doc.querySelector('script,canvas,form,button,input,select,textarea,[role="application"],[role="main"],main,[data-app],unity-webgl, [id*="unity" i], [class*="unity" i]');
  if(!appSignals){
    throw new Error(`The file "${entry}" looks like a regular HTML document rather than an HTML application or game. The launcher could not identify a compatible app interface.`);
  }
  if(/<\s*frameset\b/i.test(html)){
    throw new Error(`The file "${entry}" uses an unsupported frameset layout. This ZIP is not compatible.`);
  }
}
function iconPath(html, entry){try{const doc=new DOMParser().parseFromString(html,'text/html');const candidates=[...doc.querySelectorAll('link[rel~="icon"],link[rel~="shortcut"]')];const link=candidates.find(x=>x.getAttribute('href'))||doc.querySelector('link[rel~="apple-touch-icon"][href]');if(!link)return null;const href=link.getAttribute('href');if(/^(https?:|data:)/i.test(href))return href;const resolved=new URL(href,new URL('https://launcher.invalid/'+entry));return decodeURIComponent(resolved.pathname.slice(1));}catch{return null;}}
export async function importZip(file,onProgress=()=>{}){
  if(file.size>100*1024*1024)throw new Error('The ZIP archive exceeds the 100 MB upload limit.');
  const files=await readZip(file,onProgress);if(!files.length)throw new Error('The ZIP archive is empty.');
  const normalized=files.map(f=>({...f,path:safePath(f.path)}));if(normalized.some(f=>!f.path))throw new Error('The ZIP contains an unsafe file path.');
  const entry=findRoot(normalized);const entryFile=normalized.find(f=>f.path===entry);const html=textDecoder.decode(await entryFile.blob.arrayBuffer());
  const doc=new DOMParser().parseFromString(html,'text/html');validateApplication(html,doc,entry);const name=(doc.querySelector('title')?.textContent||'').trim().slice(0,100)||file.name.replace(/\.zip$/i,'').trim().slice(0,100)||'Untitled App';
  const icon=iconPath(html,entry);let iconData=null;
  if(icon && !/^https?:|^data:/i.test(icon)){const match=normalized.find(f=>f.path===icon);if(match)iconData=await match.blob.arrayBuffer();}
  const id=crypto.randomUUID();const app={id,name,entry,installedAt:Date.now(),iconData:iconData?new Blob([iconData],{type:normalized.find(f=>f.path===icon)?.type||mime(icon)}):null,remoteIcon:/^(https?:|data:)/i.test(icon||'')?icon:null};
  await saveApp(app,normalized);return app;
}
