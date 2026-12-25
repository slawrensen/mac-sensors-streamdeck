import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),run=(script,args=[],cwd=root,env={})=>spawnSync(process.execPath,[path.join(root,'scripts',script),...args],{cwd,env:{...process.env,...env},encoding:'utf8',timeout:30_000});
test('qualification preserves ordered stages and refuses invalid input before work',()=>{
	const listed=run('qualify.mjs',['--list']);assert.equal(listed.status,0);
	assert.deepEqual(listed.stdout.trim().split('\n'),['prerequisites','core','lint','typecheck','build:native','build','bundle','unit','native','pack','archive','abi','recovery','native-gate','cli-validate','copy','tree']);
	for(const args of [['--stages','prerequisites,nope'],['--out'],['--unexpected']])assert.notEqual(run('qualify.mjs',args).status,0);
});
test('qualification refuses stale extraction and never runs later stages',t=>{
	const out=fs.mkdtempSync(path.join(os.tmpdir(),'mac-qualify-test-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));fs.mkdirSync(path.join(out,'extracted'));
	assert.equal(run('qualify.mjs',['--stages','archive,abi,recovery','--out',out]).status,1);
	const record=JSON.parse(fs.readFileSync(path.join(out,'record.json')));assert.equal(record.passed,false);
	assert.deepEqual(record.results.filter(row=>['archive','abi','recovery'].includes(row.stage)).map(row=>row.status),['FAIL','SKIPPED','SKIPPED']);
	// Nothing passed that would describe the shipped bytes, so the record claims none.
	assert.deepEqual([record.payload,record.bundle,record.abi],[null,null,null]);
});
test('release tag gate rejects injection, disagreement, duplicate and impossible dates',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-release-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	const put=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value));
	put('package.json',{version:'1.2.3'});put('package-lock.json',{version:'1.2.3',packages:{'':{version:'1.2.3'}}});put('identity.json',{uuid:'com.lawrensen.mac'});
	const log=date=>fs.writeFileSync(path.join(dir,'CHANGELOG.md'),`## 1.2.3.0 - ${date}\n`);log('2026-10-12');
	const check=tag=>run('verify-release-tag.mjs',[],dir,{RELEASE_TAG:tag});assert.equal(check('v1.2.3').status,0);
	for(const tag of ['v1.2.3\n','v1.2.4','v01.2.3','v1.2.3; echo unsafe'])assert.notEqual(check(tag).status,0);
	log('2026-02-30');assert.notEqual(check('v1.2.3').status,0);log('2026-10-12\n## 1.2.3.0 - 2026-10-12');assert.notEqual(check('v1.2.3').status,0);
	log('2026-10-12');put('package-lock.json',{version:'1.2.3',packages:{'':{version:'1.2.2'}}});assert.notEqual(check('v1.2.3').status,0);
});
test('asynchronous failures stay nonzero even when another exception listener handles them',()=>{
	const guard=path.join(root,'scripts/lib/script-failures.mjs');
	const result=spawnSync(process.execPath,['--input-type=module','-e',`import ${JSON.stringify(guard)}; process.on('uncaughtException',()=>{}); setImmediate(()=>{throw new Error('EXPECTED_SCRIPT_FAILURE')});`],{encoding:'utf8'});
	assert.equal(result.status,1);assert.match(result.stderr,/EXPECTED_SCRIPT_FAILURE/);
});
test('upload kit takes the update notes for its own version and stops before any download when they are missing',t=>{
	const listing=fs.readFileSync(path.join(root,'test/mac/fixtures/stage-upload-listing.md'),'utf8');
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-stage-upload-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	// A stand-in gh that records every call and answers the release lookup as published, so only the listing check can stop the run.
	const calls=path.join(dir,'gh-calls.txt');fs.mkdirSync(path.join(dir,'bin'));
	fs.writeFileSync(path.join(dir,'bin','gh'),`#!/bin/sh\nexec ${JSON.stringify(process.execPath)} "$0.cjs" "$@"\n`,{mode:0o755});// a #! line cannot hold a Node path with spaces
	fs.writeFileSync(path.join(dir,'bin','gh.cjs'),`require('node:fs').appendFileSync(${JSON.stringify(calls)},process.argv.slice(2).join(' ')+'\\n');\nif(process.argv[2]==='api')process.stdout.write(JSON.stringify({draft:false,published_at:'2026-10-13T13:25:34Z',html_url:'https://example.invalid/release'}));\n`,{mode:0o755});
	fs.mkdirSync(path.join(dir,'docs/release'),{recursive:true});fs.writeFileSync(path.join(dir,'docs/release/STREAM_DECK_MARKETPLACE.md'),listing);
	const stage=tag=>run('stage-upload.mjs',[tag],dir,{PATH:path.join(dir,'bin')+path.delimiter+process.env.PATH});
	const missing=stage('v1.0.2');
	assert.notEqual(missing.status,0);assert.match(missing.stderr,/Missing listing section "## Update notes 1\.0\.2\.0" in docs\/release\/STREAM_DECK_MARKETPLACE\.md; add the Marketplace update notes for v1\.0\.2/);
	assert.equal(fs.existsSync(calls),false,'no gh call before the listing check');assert.equal(fs.existsSync(path.join(dir,'release')),false,'no upload folder left behind');
});
test('upload kit listing sections map to their portal files with the versioned notes',async()=>{
	const {listingFiles,updateNotesHeading}=await import(pathToFileURL(path.join(root,'scripts/stage-upload.mjs')).href);
	const listing=fs.readFileSync(path.join(root,'test/mac/fixtures/stage-upload-listing.md'),'utf8');
	assert.equal(updateNotesHeading('v1.0.1'),'Update notes 1.0.1.0');
	const files=Object.fromEntries(listingFiles(listing,'v1.0.1'));
	assert.deepEqual(Object.keys(files),['name-and-tagline.txt','description.txt','release-notes.txt','features.txt','portal-fields.txt']);
	assert.equal(files['release-notes.txt'],'Fixture notes for 1.0.1.0.\n\n- One fixture change.\n');assert.doesNotMatch(files['release-notes.txt'],/FIRST RELEASE/);
	assert.equal(files['name-and-tagline.txt'],'Fixture name\nFixture tagline\n');
	assert.throws(()=>listingFiles(listing.replace(/## Update notes 1\.0\.1\.0\n[\s\S]*?(?=## Feature bullets)/,'## Update notes 1.0.1.0\n\n'),'v1.0.1'),/Missing listing section "## Update notes 1\.0\.1\.0"/);
	assert.throws(()=>listingFiles(listing.replace('## Portal fields','## Portal'),'v1.0.1'),/Missing listing section "## Portal fields"/);
});
test('panel suites keep the guard\'s nonzero exit when every check passed but an uncaught error happened',()=>{
	// The suites end with an explicit process.exit; run their real closing statements after a handled asynchronous error.
	const guard=path.join(root,'scripts/lib/script-failures.mjs');
	// Long enough for the setImmediate throw to land first; the tail is synchronous.
	const TAIL_DELAY_MS=20;
	for(const suite of ['e2e-pi-panels.mjs','e2e-pi-persistence.mjs']){
		const source=fs.readFileSync(path.join(root,'scripts',suite),'utf8'),tail=source.slice(source.lastIndexOf('\n}\n')+3);
		assert.match(tail,/^process\.exit\(/m,suite);assert.doesNotMatch(tail,/\bawait\b/,suite);
		const exitOf=failing=>spawnSync(process.execPath,['--input-type=module','-e',`import ${JSON.stringify(guard)}; process.on('uncaughtException',()=>{}); const failures=[]; const results={errors:[]}; ${failing?"setImmediate(()=>{throw new Error('EXPECTED_SUITE_FAILURE')});":''} setTimeout(()=>{${tail}},${TAIL_DELAY_MS});`],{encoding:'utf8'});
		assert.equal(exitOf(false).status,0,suite);
		const failed=exitOf(true);assert.equal(failed.status,1,suite);assert.match(failed.stderr,/EXPECTED_SUITE_FAILURE/);
	}
});
test('native drift fails moved addon bytes without a native source change, even when the toolchain changed',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-native-drift-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	// Shaped like the published v1.0.0 native-manifest.json fields native-drift.mjs reads.
	const previous={sourceId:'a'.repeat(64),compiler:'Apple clang version 21.0.0 (clang-2100.1.1.101)',sdk:'26.5',entries:[{architecture:'arm64',sha256:'1'.repeat(64)},{architecture:'x86_64',sha256:'2'.repeat(64)}]};
	const write=(name,manifest)=>{const file=path.join(dir,name);fs.writeFileSync(file,JSON.stringify(manifest));return file;};
	const before=write('previous.json',previous),drift=manifest=>run('native-drift.mjs',[write('current.json',manifest),before]);
	const moved={...previous,entries:[{architecture:'arm64',sha256:'3'.repeat(64)},previous.entries[1]]};
	const same=drift(previous);assert.equal(same.status,0,same.stderr);assert.deepEqual(JSON.parse(same.stdout).moved,[]);
	assert.equal(drift({...moved,sourceId:'b'.repeat(64)}).status,0,'a native source change explains new bytes');
	for(const toolchain of [{compiler:'Apple clang version 21.0.0 (clang-2100.9.9.9)'},{sdk:'26.6'}]){
		const result=drift({...moved,...toolchain});
		assert.notEqual(result.status,0,`a toolchain change alone must not pass moved bytes: ${JSON.stringify(toolchain)}`);assert.match(result.stderr,/Unexplained native byte drift for arm64.*toolchainChanged true/);
	}
	const bare=drift(moved);assert.notEqual(bare.status,0);assert.match(bare.stderr,/Unexplained native byte drift for arm64.*toolchainChanged false/);
	// A toolchain move that leaves the addon bytes alone has nothing to explain.
	const rebuilt=drift({...previous,compiler:'Apple clang version 21.0.0 (clang-2100.9.9.9)',sdk:'26.6'});assert.equal(rebuilt.status,0,rebuilt.stderr);
	assert.deepEqual(JSON.parse(rebuilt.stdout).moved,[]);assert.equal(JSON.parse(rebuilt.stdout).toolchainChanged,true);
	// When both releases recorded their tools, the refusal names the one that moved and the way out.
	const tools={compiler:{sha256:'c'},linker:{sha256:'l'},strip:{sha256:'s'},codesign:{sha256:'g'},sdk:{version:'26.5',build:'25F1'},macOSBuild:'25F1'};
	const recorded=write('previous-tools.json',{...previous,toolchain:tools}),named=run('native-drift.mjs',[write('current.json',{...moved,toolchain:{...tools,codesign:{sha256:'other'}}}),recorded]);
	assert.notEqual(named.status,0);assert.match(named.stderr,/tools moved codesign\. Restore the toolchain, or raise HWMAC_NATIVE_VERSION/);
	assert.match(bare.stderr,/tools moved not recorded by both releases/);
	const first=run('native-drift.mjs',[before]);assert.equal(first.status,0);assert.match(first.stdout,/establishes the baseline/);
});
test('the docs browser command serves a build beneath its base path and refuses to run without a site',async t=>{
	const none=run('docs-browser.mjs',[],root,{DOCS_TEST_URL:''});assert.equal(none.status,1);assert.match(none.stderr,/every journey would be skipped/);
	const {serveSite,BASE_PATH}=await import(pathToFileURL(path.join(root,'scripts/docs-browser.mjs')).href);
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-docs-serve-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	const site=path.join(dir,'site');fs.mkdirSync(site);fs.writeFileSync(path.join(dir,'secret.txt'),'outside');
	await assert.rejects(serveSite(site),/holds no index\.html/);
	fs.writeFileSync(path.join(site,'index.html'),'home');fs.writeFileSync(path.join(site,'404.html'),'missing');
	const served=await serveSite(site);t.after(()=>served.close());
	assert.equal(new URL(served.url).pathname,BASE_PATH);assert.equal(BASE_PATH,'/mac-streamdeck/');
	const get=async url=>{const response=await fetch(new URL(url,served.url));return [response.status,await response.text()];};
	assert.deepEqual(await get(''),[200,'home']);assert.deepEqual(await get('gone.html'),[404,'missing']);
	assert.deepEqual(await get('/index.html'),[404,'missing'],'nothing answers outside the base path');
	assert.deepEqual(await get('%2e%2e%2fsecret.txt'),[404,'missing']);
	// The workflow runs the journeys on the site it just built, so a skip cannot pass for a check.
	assert.match(fs.readFileSync(path.join(root,'.github/workflows/docs-static.yml'),'utf8'),/run: npm run docs:test:browser -- build\/docs-static$/m);
});
test('every ci and release job sets its own timeout, so a hung job cannot bill the 360-minute default',()=>{
	// Each job is a two-space key, which may carry trailing spaces or a comment; its own keys sit four spaces in.
	const jobBlocks=text=>text.slice(text.indexOf('\njobs:\n')+7).split(/^(?= {2}[\w-]+:[ \t]*(?:#.*)?$)/m).filter(block=>/^ {2}[\w-]+:[ \t]*(?:#.*)?$/.test(block.split('\n')[0]));
	// A commented job key must start its own block, or the job before it would lend it its timeout.
	assert.deepEqual(jobBlocks('on: push\njobs:\n  a:\n    timeout-minutes: 5\n  b: # note\n    runs-on: x\n').map(block=>/timeout-minutes/.test(block)),[true,false]);
	for(const name of ['ci.yml','release.yml']){
		const blocks=jobBlocks(fs.readFileSync(path.join(root,'.github/workflows',name),'utf8'));
		assert.ok(blocks.length>=2,name);
		for(const block of blocks)assert.match(block,/^ {4}timeout-minutes: \d+$/m,`${name} ${block.split(':')[0].trim()}`);
	}
});
test('the Elgato CLI is the locked devDependency, found by its own package.json and entry script',async t=>{
	const {elgatoCli,pinnedElgatoCliVersion}=await import(pathToFileURL(path.join(root,'scripts/lib/elgato-cli.mjs')).href);
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-elgato-cli-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	const cli=path.join(dir,'node_modules/@elgato/cli');
	assert.equal(elgatoCli(dir),null,'no npm ci yet');
	fs.mkdirSync(path.join(cli,'bin'),{recursive:true});fs.writeFileSync(path.join(cli,'package.json'),'{');assert.equal(elgatoCli(dir),null,'unreadable package.json');
	fs.writeFileSync(path.join(cli,'package.json'),JSON.stringify({version:'1.0.0',bin:{streamdeck:'bin/streamdeck.mjs'}}));assert.equal(elgatoCli(dir),null,'entry script missing');
	fs.writeFileSync(path.join(cli,'bin/streamdeck.mjs'),'');assert.deepEqual(elgatoCli(dir),{entry:path.join(cli,'bin/streamdeck.mjs'),version:'1.0.0'});
	fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({devDependencies:{'@elgato/cli':'1.7.4'}}));assert.equal(pinnedElgatoCliVersion(dir),'1.7.4');
	// This checkout after npm ci: the installed CLI is the pinned one, so pack and qualify can run it.
	assert.equal(elgatoCli(root)?.version,pinnedElgatoCliVersion(root));
});
test('pack refuses a missing native manifest and an Elgato CLI other than the pinned one before staging anything',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-pack-refusal-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({version:'1.2.3',devDependencies:{'@elgato/cli':'1.7.4'}}));
	fs.mkdirSync(path.join(dir,'build/native'),{recursive:true});fs.writeFileSync(path.join(dir,'build/native/build-record.json'),'{}');
	const pack=(env={})=>run('pack.mjs',[],dir,{MACSENSORS_NATIVE_MANIFEST:'',...env});
	let result=pack({MACSENSORS_NATIVE_MANIFEST:path.join(dir,'missing.json')});assert.notEqual(result.status,0);assert.match(result.stderr,/MACSENSORS_NATIVE_MANIFEST names .*missing\.json, which does not exist/);
	result=pack();assert.notEqual(result.status,0);assert.match(result.stderr,/The Elgato CLI is not installed in node_modules; run npm ci/);
	const cli=path.join(dir,'node_modules/@elgato/cli');fs.mkdirSync(path.join(cli,'bin'),{recursive:true});
	// A stand-in for a newer CLI; it exits nonzero if pack ever runs it.
	fs.writeFileSync(path.join(cli,'package.json'),JSON.stringify({version:'1.10.3',bin:{streamdeck:'bin/streamdeck.mjs'}}));fs.writeFileSync(path.join(cli,'bin/streamdeck.mjs'),'process.exit(9);\n');
	result=pack();assert.notEqual(result.status,0);assert.match(result.stderr,/node_modules holds @elgato\/cli 1\.10\.3, package\.json pins 1\.7\.4; run npm ci/);
	assert.equal(fs.existsSync(path.join(dir,'release')),false,'nothing packed');
});
test('pack refuses a build older than its sources, and packs nothing',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-pack-stale-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	for(const name of ['package.json','package-lock.json','identity.json','platform-map.json','rollup.config.mjs','tsconfig.json','tsconfig.mac.json','src','core-patches','com.lawrensen.mac.sdPlugin','scripts','native/hwmac','build/native/build-record.json'])fs.cpSync(path.join(root,name),path.join(dir,name),{recursive:true});
	fs.symlinkSync(path.join(root,'node_modules'),path.join(dir,'node_modules'));fs.mkdirSync(path.join(dir,'build/plugin'),{recursive:true});
	const record=spawnSync(process.execPath,['--input-type=module','-e',`import {recordBuild} from ${JSON.stringify(pathToFileURL(path.join(root,'scripts/lib/build-evidence.mjs')).href)};recordBuild('build/plugin');`],{cwd:dir,encoding:'utf8'});assert.equal(record.status,0,record.stderr);
	const pack=()=>run('pack.mjs',[],dir,{MACSENSORS_NATIVE_MANIFEST:''});
	// The recorded build passes the freshness check, so the empty staging folder is what stops this one.
	assert.match(pack().stderr,/Package member inventory differs/);
	fs.appendFileSync(path.join(dir,'com.lawrensen.mac.sdPlugin/ui/sensor-reading.html'),'<!-- edited after the build -->\n');
	const stale=pack();assert.notEqual(stale.status,0);assert.match(stale.stderr,/Build inputs or outputs changed; run npm run build/);
	assert.equal(fs.existsSync(path.join(dir,'release')),false,'nothing packed');
});
test('validate-pack refuses an unknown option or a native manifest it cannot use before reading the archive',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-validate-pack-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	fs.writeFileSync(path.join(dir,'empty.json'),'{}');
	const cases=[[['archive.zip','--native-manifest'],/--native-manifest needs a file/],[['archive.zip','--native-manifest',path.join(dir,'missing.json')],/missing\.json not found/],[['archive.zip','--native-manifest',path.join(dir,'empty.json')],/has no entries list/],
		// One shell word holding the option and its file must not become the folder the archive is extracted into.
		[['archive.zip','--native-manifest x.json'],/Unexpected arguments/],[['archive.zip','out','extra'],/Unexpected arguments/]];
	for(const [args,message] of cases){const result=run('validate-pack.mjs',args,dir,{MACSENSORS_NATIVE_MANIFEST:''});assert.notEqual(result.status,0,args.join(' '));assert.match(result.stderr,message,args.join(' '));}
	assert.deepEqual(fs.readdirSync(dir),['empty.json'],'nothing extracted or created');
});
test('workflows never fail open: actions pinned to a commit, no continue-on-error, no global installs, expressions only through env',()=>{
	const runBlocks=text=>{
		const lines=text.split('\n'),blocks=[];
		for(let i=0;i<lines.length;i++){
			const match=/^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);if(!match)continue;
			if(!/^[|>][-+]?$/.test(match[2])){blocks.push(match[2]);continue;}
			const indent=match[1].length,block=[];while(i+1<lines.length&&(lines[i+1].trim()===''||lines[i+1].search(/\S/)>indent))block.push(lines[++i]);blocks.push(block.join('\n'));
		}
		return blocks;
	};
	// The parser must see block scalars, or an expression inside one would pass unseen.
	assert.deepEqual(runBlocks('    - run: a\n      run: |\n        b ${{ x }}\n        c\n    - name: d\n'),['a','        b ${{ x }}\n        c']);
	const directory=path.join(root,'.github/workflows'),files=fs.readdirSync(directory).filter(file=>/\.ya?ml$/.test(file));
	assert.ok(files.includes('ci.yml')&&files.includes('release.yml'));
	for(const file of files){
		const text=fs.readFileSync(path.join(directory,file),'utf8');
		for(const [,ref] of text.matchAll(/uses: ([^\s#]+)/g))assert.match(ref,/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/,`${file}: ${ref}`);
		assert.doesNotMatch(text,/continue-on-error/,file);
		assert.doesNotMatch(text,/npm (?:i|install) (?:-g|--global)\b/,file);
		for(const block of runBlocks(text))assert.doesNotMatch(block,/\$\{\{/,`${file}: ${block.slice(0,80)}`);
	}
});
test('release copy keeps retired panel names out of current guidance and em dashes out of runtime strings',t=>{
	const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-copy-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
	const put=(file,text)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),text);};
	put('package.json',JSON.stringify({version:'1.2.3'}));put('package-lock.json',JSON.stringify({version:'1.2.3',packages:{'':{version:'1.2.3'}}}));
	put('build/plugin/manifest.json',JSON.stringify({UUID:'com.lawrensen.mac',Version:'1.2.3.0',Description:'Reads this Mac. '.repeat(20)}));
	put('README.md','Not affiliated with Apple. Mac and macOS are trademarks of Apple Inc.\n');
	for(const file of ['SECURITY.md','PERF.md','NOTICE.md','native/hwmac/TESTING.md','src/mac/state-screens.ts','src/i18n-catalog.ts'])put(file,'Plain text.\n');
	for(const file of ['sensor-reading.html','sensor-dial.html','control.html','detail-slot.html'])put('build/plugin/ui/'+file,'<p>Plain text.</p>\n');
	put('build/plugin/ui/pi-common.js','const NO_VALUE = "\u2014";\n');
	// Older entries, the generated changelog page and a "(was ...)" note keep an old label.
	put('CHANGELOG.md','# Changelog\n\n## 1.2.3.0 - 2026-11-11\n\n- New.\n\n## 1.2.2.0 - 2026-10-01\n\n- The Trend window, as released.\n');
	put('docs/changelog.md','- Quick setup, as released.\n');put('docs/link.md','Pick **Link ID** (was Target) and Build screens (was Quick setup).\n');
	const copy=()=>run('validate-release-copy.mjs',[],dir);
	let result=copy();assert.equal(result.status,0,result.stderr);
	put('docs/guide.md','Open Quick setup.\nThe **Target** field.\n');
	put('CHANGELOG.md','# Changelog\n\n## 1.2.3.0 - 2026-11-11\n\n- A snooze\n  lasts longer.\n\n## 1.2.2.0 - 2026-10-01\n\n- Old.\n');
	put('build/plugin/ui/pi-strip.js','// one \u2014 two\n');
	result=copy();assert.equal(result.status,1);
	assert.deepEqual(result.stderr.trim().split('\n').sort(),[
		'docs/guide.md:1: "Quick setup" is a retired name; the panels say Build screens',
		'docs/guide.md:2: "**Target**" is a retired name; the panels say Link ID on the Sensor Control key',
		'CHANGELOG.md:5: "A snooze lasts" is a retired name; the panels say Snooze lasts',
		'build/plugin/ui/pi-strip.js:1: em dash (use a period, comma, colon or parentheses)'
	].sort());
	// Apple's property name, quoted as code, is a name; the same word anywhere else is still refused.
	put('docs/guide.md','Read from `Device Utilization %`.\n');put('CHANGELOG.md','## 1.2.3.0 - 2026-11-11\n');put('build/plugin/ui/pi-strip.js','// one\n');
	result=copy();assert.equal(result.status,0,result.stderr);
	put('docs/guide.md','GPU utilization.\nDevice Utilization %\n`Device Utilization`\n`Device Utilization %` to utilize it.\n');
	result=copy();assert.equal(result.status,1);
	assert.deepEqual(result.stderr.trim().split('\n'),[1,2,3,4].map(line=>`docs/guide.md:${line}: "utilize"`));
});
