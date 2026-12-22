// Full and project backups. Deflate and ZIP64 via the locally bundled zip.js.
// The machine entry remains ordinary JSON. One compact draft per line lets a
// restore validate and consume it incrementally, without one giant JSON string.
(function(root,factory) {
  if (typeof module==="object" && module.exports) module.exports=factory(require("../vendor/zip.min.js"),require("./zip.js"));
  else root.DraftDeskArchive=factory(root.zip,root.DraftDeskZip);
})(globalThis,function(zip,Z) {
  "use strict";
  const options={useWebWorkers:false};
  const prefix='{"pieces":[';
  const encode=new TextEncoder();
  const bad=()=>new Error("Incomplete or damaged Sports Reporter backup.");
  function snapshot(state,encodeDraft,project) {
    const {pieces,...rest}=state;
    const list=project===undefined ? pieces : pieces.filter(p=>(p.project||"")===project);
    if(!list.length) throw Error("There are no drafts to back up.");
    // Capture immutable strings before any async work. Closed drafts already
    // have these strings in the store. A project must never include other projects.
    const meta=project===undefined ? rest : {version:state.version,project};
    return {drafts:list.map(encodeDraft),tail:JSON.stringify(meta).slice(1)};
  }
  function streamOf(parts) {
    return new ReadableStream({pull(c){
      const next=parts.next();
      if(next.done)c.close();
      else c.enqueue(encode.encode(next.value));
    }});
  }
  function* machine(snap) {
    yield prefix+"\n";
    for(let i=0;i<snap.drafts.length;i++)
      yield snap.drafts[i]+(i===snap.drafts.length-1?"\n":",\n");
    yield "]"+(snap.tail==="}" ? "" : ",")+snap.tail;
  }
  async function write(snap,recordFor,destination,progress=()=>{}) {
    const writer=new zip.ZipWriter(destination || new zip.BlobWriter("application/zip"),{...options,level:6,zip64:true});
    const add=(name,text)=>writer.add(name,new zip.TextReader(text));
    await writer.add(Z.BACKUP_JSON,streamOf(machine(snap)));
    await add("README.txt","Restore this ZIP in Sports Reporter using Restore a backup. The JSON holds the original data. The drafts folder contains readable copies. Keep private writing safe.");
    for(let i=0;i<snap.drafts.length;i++){
      const p=JSON.parse(snap.drafts[i]);
      const folder="drafts/"+String(i+1).padStart(2,"0")+" "+Z.safeName(p.title)+"/";
      await add(folder+"draft.md",p.text);
      const seen=new Set();
      for(const s of p.steps) if(s.type==="snapshot" && Number.isInteger(s.v)){
        let name="v"+s.v;
        while(seen.has(name)) name+="-copy";
        seen.add(name);
        await add(folder+"versions/"+name+".md",s.text||"");
      }
      await add(folder+"ai-use-record.md",recordFor(p));
      progress(i+1,snap.drafts.length);
    }
    return writer.close();
  }

  // Legacy pretty-printed JSON still uses the original whole-object decoder.
  // A new archive is consumed one draft at a time. No live collection is
  // mutated until the stream has finished and passed its CRC check.
  function decoder(accept,budget) {
    const text=new TextDecoder("utf-8",{fatal:true});
    let buf="",mode="",tail=false,count=0,comma=false,bytes=0;
    function draft(p) {
      if(!p || typeof p.id!=="string" || !p.id || typeof p.text!=="string" ||
          !Array.isArray(p.steps) || p.steps.some(s=>!s||typeof s.type!=="string"))throw bad();
      accept(p,count++);
    }
    function push(chunk) {
      bytes+=chunk.byteLength;
      if(bytes>budget)throw Error("Insufficient storage for this backup. Free space and try again.");
      buf+=text.decode(chunk,{stream:true});
      if(!mode && buf.length>=prefix.length+1)mode=buf.startsWith(prefix+"\n")?"lines":"legacy";
      if(mode!=="lines" || tail)return;
      let end;
      while((end=buf.indexOf("\n"))>=0){
        const line=buf.slice(0,end);
        buf=buf.slice(end+1);
        if(!count && line===prefix)continue;
        comma=line.endsWith(",");
        draft(JSON.parse(comma ? line.slice(0,-1) : line));
        if(!comma){tail=true;break;}
      }
    }
    function finish(){
      buf+=text.decode();
      if(mode==="lines"){
        if(!tail || !count || comma || !buf.startsWith("]"))throw bad();
        const meta=JSON.parse(prefix+buf);
        return {meta,count};
      }
      const {pieces,...meta}=JSON.parse(buf);
      if(!Array.isArray(pieces)||!pieces.length)throw bad();
      pieces.forEach(draft);
      return {meta,count};
    }
    return {push,finish};
  }
  async function read(file,accept=()=>{},{verify=false,budget=Infinity}={}) {
    const data=decoder(accept,budget);
    const magic=new Uint8Array(await file.slice(0,2).arrayBuffer());
    if(magic[0]!==80 || magic[1]!==75){
      if(verify)throw bad();
      await file.stream().pipeTo(new WritableStream({write:data.push}));
      return data.finish();
    }
    const archive=new zip.ZipReader(new zip.BlobReader(file),options);
    let found=false;
    try {
      for await(const entry of archive.getEntriesGenerator()){
        const machine=entry.filename===Z.BACKUP_JSON;
        if(!machine && !verify)continue;
        if(machine && found)throw bad();
        if(machine)found=true;
        if(entry.directory)continue;
        let size=0;
        await entry.getData(new WritableStream({write(chunk){
          size+=chunk.length;
          if(size>entry.uncompressedSize)throw bad();
          if(machine)data.push(chunk);
        }}),{checkSignature:true});
        if(size!==entry.uncompressedSize)throw bad();
      }
      if(!found)throw Error("Choose a Sports Reporter backup, not an individual draft file.");
      return data.finish();
    } finally {await archive.close();}
  }
  // Stage browser downloads on disk when possible, then hand off a File.
  // Browsers without OPFS can still assemble the compressed result as a Blob.
  async function download(snap,recordFor,progress) {
    let dir,stream;
    const name="dd-"+crypto.randomUUID()+".tmp";
    try {
      if(navigator.storage?.getDirectory){
        try {
          const root=await navigator.storage.getDirectory();
          dir=await root.getDirectoryHandle("sports-reporter-backup-staging",{create:true});
        } catch { /* private mode */ }
      }
      let file;
      if(dir){
        // A window closed before the download timer ran may leave a staging
        // file behind. Only remove our own old files from our private folder.
        for await(const [key,entry] of dir.entries()){
          if(!/^dd-[a-f0-9-]{36}\.tmp$/i.test(key) || entry.kind!=="file")continue;
          try {
            if((await entry.getFile()).lastModified<Date.now()-86400000)await dir.removeEntry(key);
          } catch { /* another tab removed it */ }
        }
        const handle=await dir.getFileHandle(name,{create:true});
        stream=await handle.createWritable();
        await write(snap,recordFor,stream,progress);
        file=await handle.getFile();
      }else file=await write(snap,recordFor,null,progress);
      const result=await read(file,(p,i)=>{
        if(JSON.stringify(p)!==snap.drafts[i])throw bad();
      },{verify:true});
      if(result.count!==snap.drafts.length)throw bad();
      return {file,dispose:()=>dir?.removeEntry(name).catch(()=>{})};
    }catch(e){
      if(stream)await stream.abort().catch(()=>{});
      if(dir)await dir.removeEntry(name).catch(()=>{});
      throw e;
    }
  }
  return {snapshot,write,read,download};
});
