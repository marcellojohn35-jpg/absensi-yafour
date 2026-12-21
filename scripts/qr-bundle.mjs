import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
const require=createRequire(import.meta.url);
export function qrBundle(){
 const root=process.env.YAF_QR_PACKAGE_DIR||dirname(require.resolve('qrcode-terminal/package.json'));
 const dir=join(root,'vendor','QRCode');
 const files=readdirSync(dir).filter(n=>n.endsWith('.js'));
 return 'const QRCode=(()=>{const modules={'+files.map(n=>JSON.stringify('./'+n.slice(0,-3))+':(require,module,exports)=>{\n'+readFileSync(join(dir,n),'utf8')+'\n}').join(',')+'};const cache={};function require(n){if(!cache[n]){const m={exports:{}};cache[n]=m;modules[n](require,m,m.exports)}return cache[n].exports}return require("./index")})();\n';
}
