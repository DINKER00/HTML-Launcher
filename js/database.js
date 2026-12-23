const DB_NAME = 'html-launcher-db';
const DB_VERSION = 2;
let dbPromise;
export function database() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('apps')) db.createObjectStore('apps', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) { const store = db.createObjectStore('files', { keyPath: ['appId', 'path'] }); store.createIndex('appId', 'appId', { unique:false }); }
      if (!db.objectStoreNames.contains('appData')) db.createObjectStore('appData', { keyPath: ['appId', 'key'] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}
export async function allApps() { const db=await database(); return new Promise((res,rej)=>{const r=db.transaction('apps').objectStore('apps').getAll();r.onsuccess=()=>res(r.result.sort((a,b)=>a.name.localeCompare(b.name)));r.onerror=()=>rej(r.error);}); }
export async function getApp(id) { const db=await database(); return new Promise((res,rej)=>{const r=db.transaction('apps').objectStore('apps').get(id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);}); }
export async function saveApp(app, files) { const db=await database(); return new Promise((res,rej)=>{const tx=db.transaction(['apps','files'],'readwrite');tx.objectStore('apps').put(app);const store=tx.objectStore('files');for(const file of files)store.put({appId:app.id,path:file.path,blob:file.blob,type:file.type});tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error);}); }
export async function appFiles(id) { const db=await database(); return new Promise((res,rej)=>{const r=db.transaction('files').objectStore('files').index('appId').getAll(id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);}); }
export async function getAppData(appId, key) { const db=await database(); return new Promise((res,rej)=>{const r=db.transaction('appData').objectStore('appData').get([appId,key]);r.onsuccess=()=>res(r.result?.value);r.onerror=()=>rej(r.error);}); }
export async function allAppData(appId) { const db=await database(); return new Promise((res,rej)=>{const values={};const r=db.transaction('appData').objectStore('appData').openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return res(values);if(c.value.appId===appId)values[c.value.key]=c.value.value;c.continue();};r.onerror=()=>rej(r.error);}); }
export async function setAppData(appId, key, value) { const db=await database(); return new Promise((res,rej)=>{const tx=db.transaction('appData','readwrite');tx.objectStore('appData').put({appId,key,value});tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error);}); }
export async function removeAppData(appId, key) { const db=await database(); return new Promise((res,rej)=>{const tx=db.transaction('appData','readwrite');tx.objectStore('appData').delete([appId,key]);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);}); }
export async function clearAppData(appId) { const db=await database(); return new Promise((res,rej)=>{const tx=db.transaction('appData','readwrite');const store=tx.objectStore('appData');const req=store.openCursor();req.onsuccess=()=>{const c=req.result;if(c){if(c.value.appId===appId)c.delete();c.continue();}};tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);}); }
export async function deleteApp(id) { const db=await database(); return new Promise((res,rej)=>{const tx=db.transaction(['apps','files','appData'],'readwrite');tx.objectStore('apps').delete(id);const req=tx.objectStore('files').index('appId').openCursor(IDBKeyRange.only(id));req.onsuccess=()=>{const c=req.result;if(c){c.delete();c.continue();}};const dataReq=tx.objectStore('appData').openCursor();dataReq.onsuccess=()=>{const c=dataReq.result;if(c){if(c.value.appId===id)c.delete();c.continue();}};tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);});}
