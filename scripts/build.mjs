import {readFileSync,writeFileSync} from 'node:fs';
const r=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=r('assets/index.html').replace('/*CSS*/',()=>r('assets/style.css')).replace('/*JS*/',()=>r('assets/app.js'));
writeFileSync(new URL('../lib/v5-app.mjs',import.meta.url),'export default '+JSON.stringify(html)+';\n');
writeFileSync(new URL('../docs/NEO-V5-demo.html',import.meta.url),html);
