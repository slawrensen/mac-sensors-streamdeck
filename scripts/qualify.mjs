// Ported qualification stages from slawrensen/hwinfo-streamdeck scripts/qualify.mjs at 11b9645b78395f157493648d873a3066673ba493; reviewed through 1.8 (9d2d471e).
// The bundle stage runs the bundle gate (scripts/bundle-inventory.mjs) right after the build; the archive stage records the
// payload hashes, the native readers included; the ABI stage records its one result and holds it to the extracted reader.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {elgatoCli,pinnedElgatoCliVersion} from './lib/elgato-cli.mjs';
import {NATIVE_MEMBERS} from './lib/pack-contract.mjs';
import {validatePack} from './lib/pack-validation.mjs';
const args=process.argv.slice(2),option=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
for(let i=0;i<args.length;i++){if(args[i]==='--list')continue;if(!['--stages','--out'].includes(args[i])||!args[i+1]||args[i+1].startsWith('--'))throw new Error('Invalid qualification arguments');i++;}
const order=['prerequisites','core','lint','typecheck','build:native','build','bundle','unit','native','pack','archive','abi','recovery','native-gate','cli-validate','copy','tree'];
if(args.includes('--list')){console.log(order.join('\n'));process.exit(0);}
const selected=new Set((option('--stages')??order.join(',')).split(','));if([...selected].some(stage=>!order.includes(stage)))throw new Error('Unknown qualification stage');
const root=process.cwd(),out=path.resolve(option('--out')??'release/qualification'),extracted=path.join(out,'extracted');fs.mkdirSync(out,{recursive:true});
const git=(...values)=>execFileSync('git',values,{encoding:'utf8'}).trim();
const fingerprint=()=>Object.fromEntries(execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard']).toString().split('\0').filter(Boolean).sort().map(file=>[file,fs.existsSync(file)?createHash('sha256').update(fs.readFileSync(file)).digest('hex'):null]));
const beforeInputs=fingerprint();
const before=git('status','--porcelain'),sourceSha=git('rev-parse','HEAD'),startedAt=new Date().toISOString(),results=[];
// The locked Elgato CLI (scripts/lib/elgato-cli.mjs): the exact version package.json pins, run by its entry script under this Node.
const cli=elgatoCli(root),pinnedCli=pinnedElgatoCliVersion(root);let bundle=null,payload=null,abi=null;
const upstream=process.env.MACSENSORS_UPSTREAM_DIR??process.env.MACSENSORS_UPSTREAM;
const run=(command,values,env={})=>{const result=spawnSync(command,values,{cwd:root,encoding:'utf8',env:{...process.env,PATH:path.dirname(process.execPath)+path.delimiter+(process.env.PATH??''),...env},maxBuffer:64*1024*1024});return {ok:result.status===0,output:(result.stdout??'')+(result.stderr??'')+(result.error?String(result.error):'')};};
const node=(script,...values)=>run(process.execPath,[script,...values]);
const many=commands=>{let output='';for(const [command,...values] of commands){const result=run(command,values);output+=result.output;if(!result.ok)return {ok:false,output};}return {ok:true,output};};
for(const stage of order) {
	if(!selected.has(stage)){results.push({stage,status:'SKIPPED'});continue;}
	const at=Date.now();let result;
	try {
		switch(stage) {
			case 'prerequisites':{if(process.platform!=='darwin'||Number(process.versions.node.split('.')[0])<24)throw new Error('Requires macOS and Node 24 or later');
				if(cli===null)throw new Error(`The Elgato CLI is not in node_modules; npm ci installs @elgato/cli ${pinnedCli}`);
				if(cli.version!==pinnedCli)throw new Error(`node_modules holds @elgato/cli ${cli.version}, package.json pins ${pinnedCli}; run npm ci`);
				const version=run(process.execPath,[cli.entry,'-v']);result=many([['xcrun','--find','clang'],['xcrun','--sdk','macosx','--show-sdk-version']]);result.output+=version.output;
				if(result.ok&&!(version.ok&&version.output.split(/\r?\n/).some(line=>line.trim()===pinnedCli)))throw new Error(`The Elgato CLI did not report ${pinnedCli}`);break;}
			case 'core':result=many([[process.execPath,'scripts/core/sync.mjs','check',...(upstream?['--upstream',upstream]:[])],[process.execPath,'scripts/core/parity.mjs',...(upstream?['--upstream',upstream]:[])]]);break;
			case 'lint':case 'typecheck':case 'build:native':case 'build':result=run('npm',['run',stage]);break;
			case 'bundle':{const file=path.join(out,'bundle-inventory.json');result=node('scripts/bundle-inventory.mjs','--out',file);if(fs.existsSync(file)){const inventory=JSON.parse(fs.readFileSync(file,'utf8'));bundle={record:path.basename(file),pluginJsSha256:inventory.pluginJsSha256,packages:inventory.packages,problems:inventory.problems};}break;}
			case 'unit':result=many([[process.execPath,'scripts/build-observer.mjs'],[process.execPath,'--test','test/mac/soak.test.mjs'],['npm','test'],['npm','run','test:mac'],['npm','run','test:mac:core'],[process.execPath,'--test','test/mac/core-sync.test.mjs','test/mac/panel-stage.test.mjs','test/mac/process-ownership.test.mjs','test/mac/release-gates.test.mjs','test/mac/verify-ci-checks.test.mjs','test/mac/load-metrics.test.mjs','test/mac/docs-crawl.test.mjs','test/mac/docs-tools.test.mjs']]);break;
			case 'native':result=run('npm',['run','test:native']);break;
			case 'pack':result=node('scripts/pack.mjs');break;
			case 'archive':{if(fs.existsSync(extracted))throw new Error('Use a fresh qualification output directory');const record=JSON.parse(fs.readFileSync('build/native/build-record.json'));const pkg=JSON.parse(fs.readFileSync('package.json'));const report=validatePack({archiveBytes:fs.readFileSync('release/com.lawrensen.mac.streamDeckPlugin'),stagingDir:'build/plugin',packageVersion:pkg.version,sourceId:record.sourceId,extractTo:extracted});payload=Object.fromEntries(['bin/plugin.js',...NATIVE_MEMBERS,'manifest.json'].map(member=>[member,report.payload[member]??null]));const rejection=node('test/mac/pack.test.mjs');result={ok:rejection.ok,output:JSON.stringify(report)+'\n'+rejection.output};break;}
			case 'abi':{result=node('scripts/abi-check.mjs',path.join(extracted,'bin'));if(!result.ok)break;
				// One result line, for the reader this Node loads, whose bytes are the extracted reader's.
				const lines=result.output.split(/\r?\n/).filter(line=>line.startsWith('{')),parsed=lines.length===1?JSON.parse(lines[0]):null,reader=path.join(extracted,'bin',`hwmac-${process.arch==='x64'?'x86_64':'arm64'}.node`);
				abi=parsed&&{architecture:parsed.architecture,node:parsed.node,nodeApi:parsed.nodeApi,sha256:parsed.sha256};
				if(!parsed||parsed.sha256!==createHash('sha256').update(fs.readFileSync(reader)).digest('hex')){result.ok=false;result.output+=`\nExpected one ABI result for the extracted ${path.basename(reader)}; found ${lines.length}${parsed?' for other bytes':''}\n`;}break;}
			case 'recovery':result=run(process.execPath,['scripts/e2e.mjs','native-edge'],{MACSENSORS_PLUGIN_DIR:extracted});break;
			case 'native-gate':result=node('scripts/validate-native.mjs',path.join(extracted,'bin'),'--bin');break;
			case 'cli-validate':{const directory=path.join(out,'com.lawrensen.mac.sdPlugin');fs.cpSync(extracted,directory,{recursive:true});if(cli===null)throw new Error('The Elgato CLI is not in node_modules; run npm ci');result=run(process.execPath,[cli.entry,'validate',directory,'--no-update-check']);if(/warning\s|\b[1-9]\d* problems?\b/i.test(result.output))result.ok=false;break;}
			case 'copy':result=node('scripts/validate-release-copy.mjs');break;
			case 'tree':result={ok:before===git('status','--porcelain')&&JSON.stringify(beforeInputs)===JSON.stringify(fingerprint()),output:'Tracked and unignored source bytes must remain identical.\n'+git('status','--porcelain')};break;
		}
	}catch(error){result={ok:false,output:String(error)};}
	fs.writeFileSync(path.join(out,stage.replaceAll(':','-')+'.log'),result.output);results.push({stage,status:result.ok?'PASS':'FAIL',elapsedMs:Date.now()-at});console.log(stage+': '+(result.ok?'PASS':'FAIL'));
	if(!result.ok)break;
}
for(const stage of order)if(!results.some(result=>result.stage===stage))results.push({stage,status:'SKIPPED'});
const complete=results.filter(result=>result.status==='PASS').length===selected.size;
const artifact=fs.existsSync('release/com.lawrensen.mac.streamDeckPlugin')?createHash('sha256').update(fs.readFileSync('release/com.lawrensen.mac.streamDeckPlugin')).digest('hex'):null;
fs.writeFileSync(path.join(out,'record.json'),JSON.stringify({sourceSha,startedAt,finishedAt:new Date().toISOString(),node:process.version,platform:process.platform,architecture:process.arch,selected:[...selected],results,artifactSha256:artifact,payload,bundle,abi,sourceInputs:beforeInputs,passed:complete,scope:'Software qualification; physical/device/soak evidence is separate'},null,2)+'\n');if(!complete)process.exitCode=1;
