import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
export const skipExtraDrawCheck=data=>Boolean(data?.drawLock);
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const context={window:{}};
  vm.runInNewContext(fs.readFileSync(new URL('../public/data.js',import.meta.url),'utf8'),context,{timeout:1000});
  process.exitCode=skipExtraDrawCheck(context.window.NK_DATA)?0:1;
}
