import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('.',import.meta.url));
const target=path.resolve(process.argv[2]??'.');
const publicDir=path.join(target,'public'),indexPath=path.join(publicDir,'index.html');
const index=await fs.readFile(indexPath,'utf8');
const required=['public/app.js','public/data.js','public/styles.css','scripts/update.mjs','.github/workflows/monitor.yml','package.json'];
for(const p of required)await fs.access(path.join(target,p));
if(!index.includes('<script src="data.js"></script>')||!index.includes('<script src="app.js"></script>')||!index.includes('class="changes-section"')||!index.includes('</head>')||!index.includes('</body>'))throw Error('Onverwachte index.html; niets aangepast.');
const files=['public/rankings-data.mjs','public/rankings.mjs','public/ranking-xlsx.mjs','public/ranking-view.mjs','public/ranking.css','test/ranking.test.mjs','test/ranking-fixture.json'];
// Refuse to overwrite a modified extension file; preserve all existing monitor files.
for(const p of files){try{const old=await fs.readFile(path.join(target,p));const next=await fs.readFile(path.join(source,p));if(!old.equals(next))throw Error(`Bestand bestaat met andere inhoud: ${p}`);}catch(e){if(e.code!=='ENOENT')throw e;}}
for(const p of files){await fs.mkdir(path.dirname(path.join(target,p)),{recursive:true});await fs.copyFile(path.join(source,p),path.join(target,p));}
let next=index;if(!next.includes('href="ranking.css"'))next=next.replace('</head>','  <link rel="stylesheet" href="ranking.css">\n</head>');
if(!next.includes('src="ranking-view.mjs"'))next=next.replace('</body>','  <script type="module" src="ranking-view.mjs"></script>\n</body>');
if(next!==index)await fs.writeFile(indexPath,next);
console.log('Uitbreiding geplaatst. Voer npm test uit en controleer git diff voordat je commit.');
