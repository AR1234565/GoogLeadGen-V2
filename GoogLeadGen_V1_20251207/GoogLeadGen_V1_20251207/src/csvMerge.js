const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const csv=require('csv-parser');
const {createObjectCsvWriter}=require('csv-writer');
async function mergeFiles(files, output) {
  const target=path.resolve(output);const temp=target+`.${process.pid}.tmp`;
  const inputs=files.filter(file=>path.resolve(file)!==target);
  let headers,writer,count=0;
  try {
    for(const file of inputs) {
      const input=fs.createReadStream(file);const parser=csv({strict:true});
      input.on('error',e=>parser.destroy(e));input.pipe(parser);
      parser.on('headers', actual=>{
        if(headers && JSON.stringify(headers)!==JSON.stringify(actual)) parser.destroy(new Error('CSV_HEADER_MISMATCH'));
        else if(!headers){headers=actual;writer=createObjectCsvWriter({path:temp,header:headers.map(id=>({id,title:id}))});}
      });
      try {for await(const row of parser){await writer.writeRecords([row]);count++;}}
      finally {input.destroy();parser.destroy();}
    }
    if(writer && !count) await writer.writeRecords([]);
    if(writer) await fsp.rename(temp,target);
    return count;
  } catch(e){await fsp.unlink(temp).catch(()=>{});throw e;}
}
async function mergeBatch(dir) {
  const groups=new Map();
  async function walk(folder){for(const item of await fsp.readdir(folder,{withFileTypes:true})){
    const file=path.join(folder,item.name);
    if(item.isDirectory())await walk(file);
    else if(item.name.endsWith('.csv')&&!item.name.startsWith('merged_')){
      if(!groups.has(item.name))groups.set(item.name,[]);groups.get(item.name).push(file);
    }
  }}
  await walk(dir);
  for(const [name,files] of groups)await mergeFiles(files,path.join(dir,'merged_'+name));
}
module.exports={mergeFiles,mergeBatch};
