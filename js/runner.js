import { appFiles, getApp } from './database.js';
const frame=document.getElementById('appFrame');
let currentId=null;
export async function launchApp(id){
  const app=await getApp(id);if(!app)throw new Error('This application is no longer installed.');
  const files=await appFiles(id);if(!files.length)throw new Error('The installed application has no files.');
  const byPath=new Map(files.map(f=>[f.path,f]));
  const route=`${location.pathname.replace(/[^/]*$/,'')}__html_apps/${encodeURIComponent(id)}/`;
  const registration=await navigator.serviceWorker.ready;
  const controller=navigator.serviceWorker.controller;
  if(!controller)throw new Error('The launcher service worker is not ready yet. Close and reopen the PWA, then try again.');
  // Register project files with the active service worker through a MessageChannel.
  const channel=new MessageChannel();
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('The local application could not be prepared.')),15000);channel.port1.onmessage=e=>{clearTimeout(timer);if(e.data?.ok)resolve();else reject(new Error(e.data?.error||'Could not prepare the application.'));};const payload=files.map(f=>({path:f.path,blob:f.blob,type:f.type}));controller.postMessage({type:'REGISTER_APP',id,files:payload},[channel.port2]);});
  currentId=id;frame.src=route+app.entry.split('/').map(encodeURIComponent).join('/');
}
export function stopApp(){currentId=null;frame.src='about:blank';}
export function runningApp(){return currentId;}
