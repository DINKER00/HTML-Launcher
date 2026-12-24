// Small browser-side ZIP reader supporting standard stored and DEFLATE entries.
const decoder = new TextDecoder();
function u16(v,o){return v.getUint16(o,true)} function u32(v,o){return v.getUint32(o,true)}
async function inflateRaw(bytes) {
  if (!('DecompressionStream' in self)) throw new Error('This browser does not support ZIP decompression. Please update your browser.');
  try { const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(stream).arrayBuffer()); }
  catch { throw new Error('This ZIP uses a compression format this browser cannot extract. Try creating a standard ZIP archive.'); }
}
export async function readZip(file, onProgress=()=>{}) {
  const buffer=await file.arrayBuffer(), view=new DataView(buffer), bytes=new Uint8Array(buffer);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(u32(view,i)===0x06054b50){eocd=i;break;}}
  if(eocd<0) throw new Error('This file is not a valid ZIP archive.');
  const count=u16(view,eocd+10), centralOffset=u32(view,eocd+16);
  if(count===0xffff || centralOffset===0xffffffff) throw new Error('ZIP64 archives are not supported yet.');
  if(count>5000) throw new Error('This archive contains too many files (maximum 5,000).');
  const entries=[];let p=centralOffset,total=0;
  for(let i=0;i<count;i++){
    if(u32(view,p)!==0x02014b50) throw new Error('The ZIP directory is damaged.');
    const flags=u16(view,p+8), method=u16(view,p+10), compressed=u32(view,p+20), size=u32(view,p+24), nameLen=u16(view,p+28), extraLen=u16(view,p+30), commentLen=u16(view,p+32), localOffset=u32(view,p+42);
    const nameBytes=bytes.slice(p+46,p+46+nameLen);let path=decoder.decode(nameBytes);
    if(flags&1) throw new Error('Password-protected ZIP files are not supported.');
    path=path.replace(/\\/g,'/');
    if(path.startsWith('/') || /^[a-zA-Z]:/.test(path) || path.split('/').some(part=>part==='..')) throw new Error('The ZIP contains an unsafe file path.');
    if(!path.endsWith('/')) { total+=size; entries.push({path,method,compressed,size,localOffset}); }
    p+=46+nameLen+extraLen+commentLen;
  }
  if(total>150*1024*1024) throw new Error('The extracted project exceeds the 150 MB limit.');
  const output=[];
  for(let i=0;i<entries.length;i++){
    const e=entries[i], lp=e.localOffset;
    if(u32(view,lp)!==0x04034b50) throw new Error('A ZIP file entry is damaged.');
    const nameLen=u16(view,lp+26), extraLen=u16(view,lp+28), start=lp+30+nameLen+extraLen;
    const compressed=bytes.slice(start,start+e.compressed);let data;
    if(e.method===0)data=compressed; else if(e.method===8)data=await inflateRaw(compressed); else throw new Error(`Unsupported ZIP compression method (${e.method}).`);
    if(data.length!==e.size) throw new Error(`The extracted size of ${e.path} does not match the ZIP directory.`);
    output.push({path:e.path,blob:new Blob([data]),type:mime(e.path)});onProgress(i+1,entries.length);
  }
  return output;
}
export function mime(path){const ext=path.split('.').pop().toLowerCase();return ({html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',apng:'image/apng',bmp:'image/bmp',tif:'image/tiff',tiff:'image/tiff',ico:'image/x-icon',ktx2:'image/ktx2',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',mp4:'video/mp4',webm:'video/webm',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf',txt:'text/plain',xml:'application/xml',pdf:'application/pdf',wasm:'application/wasm',gltf:'model/gltf+json',glb:'model/gltf-binary',ktx:'image/ktx',obj:'text/plain',mtl:'text/plain'}[ext]||'application/octet-stream');}
