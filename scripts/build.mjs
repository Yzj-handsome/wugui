import { mkdir, copyFile, chmod } from 'node:fs/promises';
import path from 'node:path';
const files=['package.json','backend/http.mjs','backend/sql.cjs','backend/store.mjs','backend/service.mjs',
  'web/demo-data.js',...['demo','demo-search','item-fields','campus-places'].map(n=>'web/js/'+n+'.js')];
for (const name of files) {
  const out=path.join('build/function',name);
  await mkdir(path.dirname(out),{recursive:true});
  await copyFile(name,out);
}
await copyFile('backend/scf_bootstrap','build/function/scf_bootstrap');
await chmod('build/function/scf_bootstrap',0o755);
