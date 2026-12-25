// Runs the docs browser journeys (test/mac/docs-browser.test.mjs) against a real site and fails when there is none, because the
// test file on its own skips every journey without DOCS_TEST_URL and still exits 0.
//   node scripts/docs-browser.mjs <Jekyll build folder>      serves it on this Mac beneath the site's base path
//   DOCS_TEST_URL=<site>/mac-streamdeck/ node scripts/docs-browser.mjs
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const TYPES={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.txt':'text/plain; charset=utf-8'};
export const BASE_PATH=new URL(JSON.parse(fs.readFileSync(new URL('../identity.json',import.meta.url),'utf8')).docs).pathname;
/** Serves a built site as GitHub Pages does: beneath its base path, index.html for a folder, 404.html with status 404. */
export async function serveSite(directory,basePath=BASE_PATH) {
	const root=fs.realpathSync(directory);
	if(!fs.existsSync(path.join(root,'index.html')))throw new Error(`${directory} holds no index.html; build the docs with Jekyll first`);
	const server=createServer((request,response)=>{
		let pathname;try{pathname=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname);}catch{response.writeHead(400).end();return;}
		let file=pathname.startsWith(basePath)?path.join(root,pathname.slice(basePath.length)):null;
		if(file&&(file===root||pathname.endsWith('/')))file=path.join(file,'index.html');
		const inside=file!==null&&(file===root||file.startsWith(root+path.sep)),found=inside&&fs.statSync(file,{throwIfNoEntry:false})?.isFile(),missing=path.join(root,'404.html');
		if(!found&&!fs.existsSync(missing)){response.writeHead(404).end();return;}
		response.writeHead(found?200:404,{'content-type':TYPES[path.extname(found?file:missing).toLowerCase()]??'application/octet-stream','cache-control':'no-store'}).end(fs.readFileSync(found?file:missing));
	});
	await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
	return {url:`http://127.0.0.1:${server.address().port}${basePath}`,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
	const directory=process.argv[2];
	if(!directory&&!process.env.DOCS_TEST_URL){console.error('docs-browser: name a Jekyll build folder or set DOCS_TEST_URL; without a site every journey would be skipped');process.exit(1);}
	const site=directory?await serveSite(directory):null;
	try {
		const child=spawn(process.execPath,['--test','test/mac/docs-browser.test.mjs'],{stdio:'inherit',env:{...process.env,DOCS_TEST_URL:site?.url??process.env.DOCS_TEST_URL}});
		process.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>resolve(code??1));});
	}finally{await site?.close();}
}
