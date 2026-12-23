import { readZip, mime } from './zip.js';
import { saveApp } from './database.js';
const textDecoder=new TextDecoder();
function safePath(path){const clean=path.replace(/\\/g,'/').replace(/^\.\//,'');if(clean.startsWith('/')||clean.split('/').includes('..'))return null;return clean;}
function findRoot(files){
  const html=files.filter(f=>/\.html?$/i.test(f.path));
  const exact=html.filter(f=>f.path.split('/').at(-1).toLowerCase()==='index.html');
  if(exact.length===1)return exact[0].path;
  if(exact.length>1){const root=exact.filter(f=>!f.path.includes('/'));if(root.length===1)return root[0].path;throw new Error('This ZIP contains multiple index.html files. Please package the intended application entry point clearly.');}
  if(html.length===1)return html[0].path;
  throw new Error('No unambiguous index.html file was found in this ZIP.');
}
function iconPath(html, entry){try{const doc=new DOMParser().parseFromString(html,'text/html');const candidates=[...doc.querySelectorAll('link[rel~="icon"],link[rel~="shortcut"]')];const link=candidates.find(x=>x.getAttribute('href'))||doc.querySelector('link[rel~="apple-touch-icon"][href]');if(!link)return null;const href=link.getAttribute('href');if(/^(https?:|data:)/i.test(href))return href;const resolved=new URL(href,new URL('https://launcher.invalid/'+entry));return decodeURIComponent(resolved.pathname.slice(1));}catch{return null;}}
export async function importZip(file,onProgress=()=>{}){
  if(file.size>100*1024*1024)throw new Error('The ZIP archive exceeds the 100 MB upload limit.');
  const files=await readZip(file,onProgress);if(!files.length)throw new Error('The ZIP archive is empty.');
  const normalized=files.map(f=>({...f,path:safePath(f.path)}));if(normalized.some(f=>!f.path))throw new Error('The ZIP contains an unsafe file path.');
  const entry=findRoot(normalized);const entryFile=normalized.find(f=>f.path===entry);const html=textDecoder.decode(await entryFile.blob.arrayBuffer());
  const doc=new DOMParser().parseFromString(html,'text/html');const name=(doc.querySelector('title')?.textContent||file.name.replace(/\.zip$/i,'')).trim().slice(0,100)||'Untitled App';
  const icon=iconPath(html,entry);let iconData=null;
  if(icon && !/^https?:|^data:/i.test(icon)){const match=normalized.find(f=>f.path===icon);if(match)iconData=await match.blob.arrayBuffer();}
  const id=crypto.randomUUID();const app={id,name,entry,installedAt:Date.now(),iconData:iconData?new Blob([iconData],{type:normalized.find(f=>f.path===icon)?.type||mime(icon)}):null,remoteIcon:/^(https?:|data:)/i.test(icon||'')?icon:null};
  await saveApp(app,normalized);return app;
}
