import {mkdir,copyFile,rm,chmod} from 'node:fs/promises';
const dist=new URL('./dist/',import.meta.url);
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const name of ['index.mjs','index.d.mts','ui-inventory.mjs','ui-inventory-cli.mjs'])await copyFile(new URL('./src/'+name,import.meta.url),new URL(name,dist));
await chmod(new URL('ui-inventory-cli.mjs', dist), 0o755);
