import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import test from 'node:test';
import {summarizeSoak} from '../../scripts/lib/soak-analysis.mjs';
import {REPOSITORY,publishPreview} from '../../scripts/docs-preview-publish.mjs';
const root=process.cwd();
test('preview publication refuses a checkout without an authorized remote before any publication',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-preview-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));spawnSync('git',['init','--initial-branch','main'],{cwd:directory});const result=spawnSync(process.execPath,[path.join(root,'scripts/docs-preview-publish.mjs'),'main'],{cwd:directory,encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/Unexpected repository/);
});

/** A scripted git and gh: each command answers from the table, an Error entry fails it, and the Pages PUT is the only write. */
function previewRig(overrides={}){
 const head='c'.repeat(40),branch='docs/next',calls=[],records=[],tracked=['100644 '+'1'.repeat(40)+' 0\tdocs/index.md','100644 '+'2'.repeat(40)+' 0\tdocs/_config.yml'];
 const answers={'git status --porcelain':'','git remote -v':`origin\thttps://github.com/${REPOSITORY}.git (fetch)\norigin\thttps://github.com/${REPOSITORY}.git (push)`,'git ls-files -s -z -- docs':tracked.join('\0')+'\0',[`git rev-parse --verify ${branch}^{commit}`]:head,[`git ls-remote origin refs/heads/${branch}`]:`${head}\trefs/heads/${branch}`,[`git show ${head}:docs/_config.yml`]:'url: https://docs.slawrensen.com\nbaseurl: /mac-streamdeck\n',[`gh api repos/${REPOSITORY}/pages`]:JSON.stringify({status:'built',source:{branch:'main',path:'/docs'}}),...overrides};
 const run=(...args)=>{const key=args.join(' ');calls.push(key);if(key.startsWith('gh api --method PUT'))return '{}';const answer=answers[key];if(answer instanceof Error)throw answer;if(answer===undefined)throw new Error('unscripted command: '+key);return answer;};
 return {head,branch,calls,records,tracked,publish:(options={})=>publishPreview({branch,run,record:(file,text)=>records.push([file,text]),...options}),puts:()=>calls.filter(call=>call.startsWith('gh api --method PUT'))};
}

test('preview publication switches Pages once, after every check, and prints the build to verify',()=>{
 const rig=previewRig(),result=rig.publish();
 assert.deepEqual(rig.puts(),[`gh api --method PUT repos/${REPOSITORY}/pages -f source[branch]=${rig.branch} -f source[path]=/docs`]);
 assert.equal(rig.calls.at(-1),rig.puts()[0],'the Pages change is the last command');
 assert.deepEqual(rig.records.map(([file])=>file),['build/pages-before.json']);assert.equal(JSON.parse(rig.records[0][1]).source.branch,'main');
 assert.equal(result.build,'docs-cccccccccccc');assert.equal(result.site,'https://docs.slawrensen.com/mac-streamdeck/');assert.match(result.deployment,/^UNVERIFIED/);
 assert.equal(result.verify,`npm run docs:crawl -- https://docs.slawrensen.com/mac-streamdeck/ --build-id docs-cccccccccccc --source-sha ${rig.head} --host-404 --manifest scripts/docs-route-contract.json`);
 assert.match(result.restore,/source\[branch\]=main -f source\[path\]=\/docs$/);
});

test('preview publication refuses unreviewed, unpushed or unsafe docs and failed reads without touching Pages',()=>{
 const entry=(mode,file)=>`${mode} ${'3'.repeat(40)} 0\t${file}`;
 const cases=[
  [{'git status --porcelain':'?? docs/notes.md'},/clean committed branch/],
  [{'git remote -v':`origin\thttps://github.com/${REPOSITORY}.git (fetch)\nfork\thttps://github.com/someone/fork.git (push)`},/Unexpected repository/],
  ...['docs/release/RELEASE_RUNBOOK.md','docs/CNAME','docs/.nojekyll'].map(file=>[{'git ls-files -s -z -- docs':entry('100644',file)+'\0'},/Private, domain-owner or Jekyll-disabling path/]),
  ...['120000','160000'].map(mode=>[{'git ls-files -s -z -- docs':entry(mode,'docs/assets/linked')+'\0'},/Only regular committed files/]),
  [{[`git ls-remote origin refs/heads/docs/next`]:''},/Push the exact docs branch/],
  [{[`git ls-remote origin refs/heads/docs/next`]:`${'d'.repeat(40)}\trefs/heads/docs/next`},/Push the exact docs branch/],
  [{[`gh api repos/${REPOSITORY}/pages`]:new Error('HTTP 401: Bad credentials')},/Bad credentials/],
  [{[`gh api repos/${REPOSITORY}/pages`]:'Not JSON'},/JSON/],
  [{[`gh api repos/${REPOSITORY}/pages`]:JSON.stringify({source:{branch:'docs/other',path:'/docs'}})},/Pages serves docs\/other\/docs, not main\/docs/],
  [{[`gh api repos/${REPOSITORY}/pages`]:JSON.stringify({source:{branch:'main',path:'/'}})},/Pages serves main\/, not main\/docs/]
 ];
 for(const [overrides,message] of cases){const rig=previewRig(overrides);assert.throws(()=>rig.publish(),message,JSON.stringify(overrides));assert.deepEqual(rig.puts(),[],message+' must not change Pages');assert.deepEqual(rig.records,[]);}
});

test('preview publication replaces another branch preview only when that branch is named, and republishes its own',()=>{
 const other=previewRig({[`gh api repos/${REPOSITORY}/pages`]:JSON.stringify({source:{branch:'docs/other',path:'/docs'}})});
 assert.equal(other.publish({expectedSource:'docs/other'}).previous.branch,'docs/other');assert.equal(other.puts().length,1);
 const same=previewRig({[`gh api repos/${REPOSITORY}/pages`]:JSON.stringify({source:{branch:'docs/next',path:'/docs'}})});
 same.publish();assert.equal(same.puts().length,1);
});
test('a performance report refuses an unfinished soak instead of fabricating results',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-report-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const result=spawnSync(process.execPath,['scripts/perf-report.mjs',directory,'a'.repeat(64),'123'],{encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/summary.json/);
});
test('completed soak reports preserve restarts, all samples, failures and private boundaries',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-report-complete-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const start=Date.UTC(2026,0,1),rows=Array.from({length:1441},(_,i)=>({type:'sample',at:new Date(start+i*60000).toISOString(),continuousMs:i*60000,identity:i<60?'private-process-1':'private-process-2',restarted:i===60,flags:[],logs:{warn:0,error:0},freshness:{valid:true},metrics:{continuousMs:i*60000,rssBytes:100*1048576,footprintBytes:80*1048576,fileDescriptors:49,threads:12,cpuUserNs:i*1000000,cpuSystemNs:i*1000000,idleWakeups:i,interruptWakeups:i}}));
 const state={startedAt:rows[0].at,hours:24,intervalMs:60000,files:{'bin/plugin.js':'b'.repeat(64)},directory:'/Users/private/example'};
 const write=()=>{fs.writeFileSync(path.join(directory,'state.json'),JSON.stringify(state));fs.writeFileSync(path.join(directory,'observations.jsonl'),rows.map(row=>JSON.stringify(row)).join('\n'));const summary={...summarizeSoak(rows),stoppedEarly:false,events:[],newDiagnosticReports:[],crashScanErrors:[],crashReview:'No new reports'};fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(summary));return summary;};
 write();const csv=path.join(directory,'samples.csv'),args=['scripts/perf-report.mjs',directory,'a'.repeat(64),'123'];
 const result=spawnSync(process.execPath,[...args,'--csv',csv],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/Resource\/freshness gate \| PASS/);assert.match(result.stdout,/Observed process identity changes \| 1/);assert.match(result.stdout,/49 \/ 49 \/ 49/);assert.match(result.stdout,/100.00 MiB \/ 100.00 MiB/);assert.doesNotMatch(result.stdout,/private-process|\/Users\/private/);
 const output=fs.readFileSync(csv,'utf8');assert.equal(output.trim().split('\n').length,1442);assert.doesNotMatch(output,/private-process|\/Users\/private/);const repeated=spawnSync(process.execPath,[...args,'--csv',csv],{encoding:'utf8'});assert.notEqual(repeated.status,0);assert.equal(fs.readFileSync(csv,'utf8'),output);
 rows[90].logs.warn=2;rows[90].flags.push({kind:'plugin-log',explained:false,detail:{warn:2,error:0}});const failed=write();const failure=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(failure.status,0,failure.stderr);assert.match(failure.stdout,/WARN \/ ERROR lines \| 2 \/ 0/);assert.match(failure.stdout,/Resource\/freshness gate \| NOT PASSED/);
 failed.samples--;fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(failed));const mismatch=spawnSync(process.execPath,args,{encoding:'utf8'});assert.notEqual(mismatch.status,0);assert.match(mismatch.stderr,/summary differs/);
});
test('docs screenshot command refuses a missing site URL before a browser is launched',()=>{
 const result=spawnSync(process.execPath,['scripts/docs-site-shots.mjs'],{encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/Usage:/);
});

test('renderer output errors remain failures despite the SDK exception listener',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-renderer-failure-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const blocker=path.join(directory,'file');fs.writeFileSync(blocker,'owned fixture');
 const result=spawnSync(process.execPath,['--import','tsx','scripts/dump-keys.mjs',path.join(blocker,'out.json')],{encoding:'utf8',env:{...process.env,TSX_TSCONFIG_PATH:'tsconfig.mac.json'}});assert.equal(result.status,1);assert.match(result.stderr,/EEXIST|ENOTDIR/);
});

test('owner photo preparation preserves the input and measures supplied color patches',async t=>{
 const sharp=(await import('sharp')).default,directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-photo-fixture-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const original=path.join(directory,'original.png'),output=path.join(directory,'prepared.png'),regions=path.join(directory,'regions.json');const pixels=Buffer.alloc(32*16*3);
 for(let y=0;y<16;y++)for(let x=0;x<32;x++){const color=x<16?[232,148,13]:[203,33,20];for(let channel=0;channel<3;channel++)pixels[(y*32+x)*3+channel]=color[channel];}
 await sharp(pixels,{raw:{width:32,height:16,channels:3}}).png().toFile(original);const before=fs.readFileSync(original);fs.writeFileSync(regions,JSON.stringify({warn:{left:1,top:1,width:10,height:10},crit:{left:17,top:1,width:10,height:10}}));
 const result=spawnSync(process.execPath,['scripts/prepare-hardware-photo.mjs',original,output,'Synthetic test fixture only',regions],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.deepEqual(fs.readFileSync(original),before);
 const meta=await sharp(output).metadata(),report=JSON.parse(fs.readFileSync(output+'.json'));assert.equal(meta.width,1920);assert.equal(meta.height,960);assert.equal(meta.exif,undefined);assert.ok(report.measurements.every(row=>row.absoluteDifference.every(value=>value===0)&&row.clippedPixelFraction===0));
 const repeated=spawnSync(process.execPath,['scripts/prepare-hardware-photo.mjs',original,output],{encoding:'utf8'});assert.notEqual(repeated.status,0);assert.deepEqual(fs.readFileSync(original),before);
});

test('docs screenshots refuse a malformed extra viewport before a browser is launched',()=>{
 const result=spawnSync(process.execPath,['scripts/docs-site-shots.mjs',os.tmpdir(),'http://127.0.0.1:9/docs/'],{encoding:'utf8',env:{...process.env,DOCS_SHOTS_VIEWPORTS:'390x844,wide'}});assert.notEqual(result.status,0);assert.match(result.stderr,/DOCS_SHOTS_VIEWPORTS/);
});

test('docs screenshots capture every page in the docs navigation and the not-found route by default',()=>{
 const list=/selected\.length\?selected:\[([^\]]*)\]/.exec(fs.readFileSync('scripts/docs-site-shots.mjs','utf8'))?.[1];assert.ok(list,'the default page list is where this test reads it');
 const pages=[...list.matchAll(/'([^']*)'/g)].map(match=>match[1]),navigated=[...fs.readFileSync('docs/_data/navigation.yml','utf8').matchAll(/^\s+url: (\S+)$/gm)].map(match=>match[1]==='/'?'':match[1].slice(1));
 assert.deepEqual([...pages].sort(),[...navigated].sort());assert.match(list,/,NOT_FOUND$/);
});

/** Serves a small docs fixture under /docs/ and runs the screenshot command against it in a real headless Chromium. */
async function shotsRig(t,pages,extraPages,{env={},onSpawn=()=>{}}={}){
 const output=fs.mkdtempSync(path.join(os.tmpdir(),'mac-docs-shots-'));
 const html=(title,body)=>`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="data:,"><style>html{scroll-behavior:smooth}body{margin:0}</style></head><body><div class="main-content"><h1>${title}</h1>${body}</div></body></html>`;
 const server=createServer((request,response)=>{
  const name=new URL(request.url,'http://127.0.0.1').pathname.replace(/^\/docs\//,'');
  if(name==='stall.svg')return;// never answers: an image that does not settle
  if(name==='swatch.svg'){response.writeHead(200,{'content-type':'image/svg+xml'});response.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#f02814"/></svg>');return;}
  if(!pages[name]){response.writeHead(404,{'content-type':'text/html; charset=utf-8'});response.end(html('Page not found | Docs','<p>Not here.</p>'));return;}
  response.writeHead(200,{'content-type':'text/html; charset=utf-8'});response.end(html('Fixture',pages[name]));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(output,{recursive:true,force:true});});
 const result=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['scripts/docs-site-shots.mjs',output,`http://127.0.0.1:${server.address().port}/docs/`,'fixture',...extraPages],{env:{...process.env,DOCS_SHOTS_VIEWPORTS:'390x844',...env},stdio:['ignore','pipe','pipe']});
  let text='';child.stdout.on('data',chunk=>{text+=chunk;});child.stderr.on('data',chunk=>{text+=chunk;});child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal,text}));onSpawn(child);
 });
 const manifestFile=path.join(output,'manifest.json');
 return {...result,output,manifest:fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile,'utf8')).results:null};
}
// Opt-in passes through an actual disposable browser; ordinary runs stay independent of an installed Chrome.
const browserShots={skip:process.env.DOCS_SHOTS_BROWSER_TESTS==='1'?false:'set DOCS_SHOTS_BROWSER_TESTS=1 to drive a real Chromium',timeout:60000};

test('docs screenshots capture long pages whole, paint lazy images, expose broken assets and accept the not-found 404',browserShots,async t=>{
 const sharp=(await import('sharp')).default;
 const rig=await shotsRig(t,{'long.html':'<div style="height:19000px">Long article</div><img src="swatch.svg" alt="Lazy image fixture" width="80" height="80" loading="lazy" decoding="async" style="display:block"><footer style="height:40px">End</footer>','broken.html':'<img src="missing.png" alt="Missing fixture">'},['long.html','broken.html','this-page-does-not-exist.html']);
 assert.equal(rig.code,1,rig.text);
 const long=rig.manifest.find(row=>row.url.endsWith('long.html'));assert.equal(long.documentStatus,200);assert.ok(long.height>19000);assert.deepEqual(long.failedRequests,[]);
 assert.equal(fs.readFileSync(path.join(rig.output,long.file)).readUInt32BE(20),long.height,'the full-page capture is never cut short');
 assert.equal(fs.readFileSync(path.join(rig.output,long.viewportFile)).readUInt32BE(20),844);
 const pixel=await sharp(path.join(rig.output,long.file)).extract({left:40,top:long.height-80,width:1,height:1}).removeAlpha().raw().toBuffer();
 assert.deepEqual([...pixel],[240,40,20],'a lazy image below the fold is painted, not left blank');
 const broken=rig.manifest.find(row=>row.url.endsWith('broken.html'));assert.deepEqual(broken.brokenImages,['missing.png']);assert.ok(broken.failedRequests.some(request=>request.startsWith('404 ')));
 const missing=rig.manifest.find(row=>row.url.endsWith('this-page-does-not-exist.html'));assert.equal(missing.documentStatus,404);assert.equal(missing.statusOk,true);assert.deepEqual(missing.failedRequests,[]);
 assert.match(rig.text,/FAIL 390x844-broken\.png/);assert.doesNotMatch(rig.text,/FAIL 390x844-(?:long|not-found)\.png/);
});

test('docs screenshots stop with an error when an image never settles instead of waiting forever',browserShots,async t=>{
 const rig=await shotsRig(t,{'stall.html':'<div style="height:3000px">Article</div><img src="stall.svg" alt="Stalled fixture" width="80" height="80" loading="lazy">'},['stall.html']);
 assert.notEqual(rig.code,0,rig.text);assert.match(rig.text,/Images did not settle/);assert.equal(rig.manifest,null,'no manifest claims a capture that did not finish');
});

/** Closes, through its own debugger port, any browser a failed run left in a test-owned profile root; nothing is stopped by name. */
async function closeLeftovers(browsers){
 const WebSocket=(await import('ws')).default;
 for(const profile of fs.readdirSync(browsers)){
  try{
   const port=Number(fs.readFileSync(path.join(browsers,profile,'DevToolsActivePort'),'utf8').split('\n')[0]),{webSocketDebuggerUrl}=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
   const socket=new WebSocket(webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
   socket.send(JSON.stringify({id:1,method:'Browser.close'}));await new Promise(resolve=>{socket.once('close',resolve);setTimeout(resolve,3000).unref();});
  }catch{/* no debugger left to close */}
 }
}

test('an interrupted screenshot run stops its own browser, during launch and during a capture',browserShots,async t=>{
 for(const [moment,delayMs] of [['launch',0],['capture',4000]]){
  const browsers=fs.mkdtempSync(path.join(os.tmpdir(),'mac-sensors-suite-shots-'));t.after(async()=>{await closeLeftovers(browsers);fs.rmSync(browsers,{recursive:true,force:true});});
  // The profile appears just before the browser is spawned, so the first signal lands while launch() is still running.
  const onSpawn=child=>{const poll=setInterval(()=>{if(fs.readdirSync(browsers).length){clearInterval(poll);setTimeout(()=>child.kill('SIGTERM'),delayMs);}},10);child.once('close',()=>clearInterval(poll));};
  const rig=await shotsRig(t,{'stall.html':'<div style="height:3000px">Article</div><img src="stall.svg" alt="Stalled fixture" width="80" height="80" loading="lazy">'},['stall.html'],{env:{MACSENSORS_SUITE_BROWSER_ROOT:browsers},onSpawn});
  assert.equal(rig.code,143,`${moment}: ${rig.signal??''} ${rig.text}`);
  assert.deepEqual(fs.readdirSync(browsers),[],`${moment}: close() stopped the run's own browser and removed its profile`);
 }
});

test('the docs brand mark is the shipped plugin icon, byte for byte, and the favicon sizes are pinned resizes of it',()=>{
 assert.deepEqual(fs.readFileSync('docs/assets/img/brand/mac-sensors-icon-256.png'),fs.readFileSync('com.lawrensen.mac.sdPlugin/imgs/plugin/marketplace.png'));
 // docs-crops.test.mjs recomputes each derived size from the shipped icon.
 const derived=JSON.parse(fs.readFileSync('docs/assets/img/crops/provenance.json','utf8')).images.filter(image=>image.file.startsWith('brand/'));
 assert.ok(derived.every(image=>image.source.file.startsWith('com.lawrensen.mac.sdPlugin/imgs/plugin/marketplace')),'favicon sizes come from the shipped icon');
 assert.deepEqual(fs.readdirSync('docs/assets/img/brand').sort(),['mac-sensors-icon-256.png',...derived.map(image=>image.file.slice('brand/'.length))].sort(),'no unpinned brand image is published');
 const head=fs.readFileSync('docs/_includes/head_custom.html','utf8');for(const size of [16,32,180])assert.match(head,new RegExp(`mac-sensors-icon-${size}\\.png`));
});

test('the shared docs frontend keeps the theme license, names no sibling product and links the public repository',()=>{
 assert.match(fs.readFileSync('docs/assets/js/just-the-docs.LICENSE.txt','utf8'),/MIT License[\s\S]*Patrick Marsceill/);
 assert.match(fs.readFileSync('docs/assets/js/just-the-docs.js','utf8'),/^---\nlayout: null\n---\n\/\/ Just the Docs v0\.10\.1/);
 for(const file of ['docs/assets/css/docs.css','docs/assets/js/docs.js','docs/assets/js/just-the-docs.js',...fs.readdirSync('docs/_includes/components').map(name=>'docs/_includes/components/'+name),'docs/_layouts/default.html','docs/_includes/head_custom.html','docs/_config.yml']){
  const text=fs.readFileSync(file,'utf8');assert.doesNotMatch(text,/HWiNFO|REALiX|—/,file);assert.doesNotMatch(text,/github\.com[/:]slawrensen\/mac-streamdeck-private/i,file);
 }
 const config=fs.readFileSync('docs/_config.yml','utf8');
 assert.match(config,/^gh_edit_repository: https:\/\/github\.com\/slawrensen\/mac-sensors-streamdeck$/m,'header and edit links point at the public product repository');
 assert.match(config,/^bug_reports: https:\/\/github\.com\/slawrensen\/mac-sensors-streamdeck\/issues$/m,'bug reports go to the product repository');
});

test('the docs source validator rejects broken Liquid links, kindless figure captions and a body h1',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mac-docs-validate-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 fs.cpSync('docs',path.join(directory,'docs'),{recursive:true,filter:source=>!source.includes(path.join('docs','release'))});
 const run=()=>spawnSync(process.execPath,[path.join(root,'scripts/validate-docs.mjs')],{cwd:directory,encoding:'utf8'});
 assert.equal(run().status,0,run().stderr);
 const home=path.join(directory,'docs/index.md'),original=fs.readFileSync(home,'utf8');
 fs.writeFileSync(home,original.replace("{{ '/getting-started.html' | relative_url }}","{{ '/getting-startd.html' | relative_url }}").replace('<figcaption>Settings-panel capture.</figcaption>','<figcaption>The Sensor Control panel.</figcaption>'));
 const broken=run();assert.notEqual(broken.status,0);assert.match(broken.stderr,/index\.md: missing \{\{ '\/getting-startd\.html' \| relative_url \}\}/);assert.match(broken.stderr,/figure caption lacks kind/);
 fs.writeFileSync(home,original);const faq=path.join(directory,'docs/faq.md');fs.writeFileSync(faq,fs.readFileSync(faq,'utf8').replace('\n---\n\n','\n---\n\n# FAQ and privacy\n\n'));
 assert.match(run().stderr,/faq\.md: the layout renders the page title/);
});
