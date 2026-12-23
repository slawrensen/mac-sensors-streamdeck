import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import {fileURLToPath} from 'node:url';
import { digest, exportCommit, pinDrift, run } from '../../scripts/core/sync.mjs';
function fixture() {
		const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-sync-test-'));
		const upstream = path.join(scratch, 'source'), root = path.join(scratch, 'target');
		fs.mkdirSync(upstream); fs.mkdirSync(root);
		const git = (...args) => execFileSync('git', args, { cwd: upstream, encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim();
		const fixtureDirectory=new URL('./fixtures/',import.meta.url);
		const pins=JSON.parse(fs.readFileSync(new URL('core-sync-pins.json',fixtureDirectory),'utf8'));
		git('init','-b','main');git('fetch',fileURLToPath(new URL('core-sync.bundle',fixtureDirectory)),'main');git('checkout','--detach',pins.A);
		git('remote','add','origin','https://github.com/slawrensen/hwinfo-streamdeck.git');
		const pin=pins.A;
		const bytes = fs.readFileSync(path.join(upstream,'src/a.ts')), hash = digest(bytes);
		const manifest = { schema:1,upstream:{repository:'slawrensen/hwinfo-streamdeck',commit:pin},rewrites:[],files:[{source:'src/a.ts',destination:'src/a.ts',sourceSha256:hash,rewriteCounts:[],rewrittenSha256:hash,patch:null,postPatchSha256:hash}],copiedTests:[],ports:[{source:'port',upstreamSha256:digest('A'),reviewedThroughSha256:digest('A'),disposition:'reviewed',destinations:['scripts/port.mjs'],reason:'fixture',evidence:['fixture']}],runtimePins:{},ownedRegions:[{path:'src',recursive:true}],ownedExclusions:[] };
		fs.writeFileSync(path.join(root,'core-sync.json'),JSON.stringify(manifest,null,2)+'\n'); fs.writeFileSync(path.join(root,'package-lock.json'),'{}'); fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({scripts:{test:'node scripts/core/test.mjs'}})); fs.mkdirSync(path.join(root,'scripts'));fs.writeFileSync(path.join(root,'scripts/port.mjs'),'// fixture');
		const call = (mode,extra={}) => run({root,upstream,mode,...extra});
		return {scratch,root,upstream,git,call,pin,pins,manifest,close(){fs.rmSync(scratch,{recursive:true,force:true});}};
}
test('sync and check preserve recorded bytes; failed promotion rolls back all files',()=>{
	const f=fixture();try {
		const before=fs.readFileSync(path.join(f.root,'core-sync.json'));assert.throws(()=>f.call('sync',{injectFailure:1}),/Injected/);
		assert.equal(fs.existsSync(path.join(f.root,'src/a.ts')),false);assert.deepEqual(fs.readFileSync(path.join(f.root,'core-sync.json')),before);
		f.call('sync');f.call('check');const first=fs.readFileSync(path.join(f.root,'core-sync.json'));f.call('sync');assert.deepEqual(fs.readFileSync(path.join(f.root,'core-sync.json')),first);
		fs.writeFileSync(path.join(f.root,'src/a.ts'),'user edit');assert.throws(()=>f.call('sync'),/Unrecorded/);assert.equal(fs.readFileSync(path.join(f.root,'src/a.ts'),'utf8'),'user edit');assert.equal(fs.existsSync(path.join(f.root,'.core-sync-transaction')),false);
	}finally{f.close();}
});
test('extra paths, missing tests, symlinks and case collisions fail closed',()=>{
	const f=fixture();try {
		f.call('sync');fs.writeFileSync(path.join(f.root,'src/extra.ts'),'extra');assert.throws(()=>f.call('check'),/Undeclared/);fs.unlinkSync(path.join(f.root,'src/extra.ts'));
		fs.symlinkSync('/tmp',path.join(f.root,'src/escape'));assert.throws(()=>f.call('check'),/Symlink/);fs.unlinkSync(path.join(f.root,'src/escape'));
		const file=path.join(f.root,'core-sync.json');const m=JSON.parse(fs.readFileSync(file));m.copiedTests=['missing.test.ts'];fs.writeFileSync(file,JSON.stringify(m));assert.throws(()=>f.call('check'),/membership/);
		m.copiedTests=[];m.files.push({...m.files[0],destination:'src/A.ts'});fs.writeFileSync(file,JSON.stringify(m));assert.throws(()=>f.call('check'),/Colliding/);
	}finally{f.close();}
});
test('recorded patches reproduce; damaged patches leave preimages unchanged',()=>{
	const f=fixture();try {
		f.call('sync');const file=path.join(f.root,'src/a.ts');fs.writeFileSync(file,'export const n = 2;\n');f.call('patch',{file:'src/a.ts',seam:'S1',reason:'fixture'});f.call('check');f.call('sync');assert.equal(fs.readFileSync(file,'utf8'),'export const n = 2;\n');
		const m=JSON.parse(fs.readFileSync(path.join(f.root,'core-sync.json')));fs.appendFileSync(path.join(f.root,m.files[0].patch.path),'damage');assert.throws(()=>f.call('sync'),/Patch hash/);assert.equal(fs.readFileSync(file,'utf8'),'export const n = 2;\n');
	}finally{f.close();}
});
test('a new upstream file under a covered root fails check until it is recorded',()=>{
	const f=fixture();try {
		const file=path.join(f.root,'core-sync.json');
		f.call('sync');const m=JSON.parse(fs.readFileSync(file));m.coveredRoots=['src','unrelated'];fs.writeFileSync(file,JSON.stringify(m));f.call('check');
		f.call('sync',{pin:f.pins.C});assert.throws(()=>f.call('check'),/no record.*unrelated/);
		const next=JSON.parse(fs.readFileSync(file));next.notTaken=[{source:'unrelated',sha256:null,reason:'fixture'}];fs.writeFileSync(file,JSON.stringify(next));f.call('check');
		delete next.coveredRoots;delete next.notTaken;fs.writeFileSync(file,JSON.stringify(next));f.call('check');
	}finally{f.close();}
});
test('a runtime pin that differs from the pinned core needs a reason, and a reason goes when the core catches up',()=>{
	const lock=versions=>({packages:Object.fromEntries(Object.entries(versions).map(([name,version])=>[`node_modules/${name}`,{version}]))});
	const manifest={runtimePins:{sdk:'2.1.2',ws:'8.23.4'}};
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2',ws:'8.23.4'}),manifest),[]);
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2',ws:'8.22.0'}),manifest),['ws']);
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2'}),manifest),['ws'],'a package the core does not lock is a difference too');
	const reasoned={...manifest,runtimePinReasons:{ws:'an advisory'}};
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2',ws:'8.22.0'}),reasoned),[]);
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2',ws:'8.23.4'}),reasoned),['ws']);
	assert.deepEqual(pinDrift(lock({sdk:'2.1.2',ws:'8.23.4'}),{...manifest,runtimePinReasons:{gone:'no pin'}}),['gone']);
});
test('check holds the pins to the lock of the pinned core commit',()=>{
	const f=fixture();try {
		f.call('sync');const file=path.join(f.root,'core-sync.json');const m=JSON.parse(fs.readFileSync(file));
		const lock=version=>JSON.stringify({packages:{'node_modules/ws':{version}}});
		fs.writeFileSync(path.join(f.upstream,'package-lock.json'),lock('8.22.0'));f.git('add','package-lock.json');
		f.git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-m','lock');
		m.upstream.commit=f.git('rev-parse','HEAD');fs.writeFileSync(path.join(f.root,'package-lock.json'),lock('8.23.4'));
		const check=pins=>{fs.writeFileSync(file,JSON.stringify({...m,...pins}));f.call('check');},differs=/Runtime pin differs from the pinned core's lock.*: ws$/;
		assert.throws(()=>check({runtimePins:{ws:'8.23.4'}}),differs);
		check({runtimePins:{ws:'8.23.4'},runtimePinReasons:{ws:'an advisory'}});
		assert.throws(()=>check({runtimePins:{},runtimePinReasons:{ws:'a reason whose pin is gone'}}),differs);
		fs.writeFileSync(path.join(f.root,'package-lock.json'),lock('8.22.0'));check({runtimePins:{ws:'8.22.0'}});
	}finally{f.close();}
});
test('a core commit larger than 64 MiB exports whole',()=>{
	const f=fixture();try {
		const bytes=65*1024*1024,out=path.join(f.scratch,'export');fs.mkdirSync(out);
		fs.writeFileSync(path.join(f.upstream,'large.bin'),Buffer.alloc(bytes));f.git('add','large.bin');
		f.git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-m','large');
		exportCommit(f.upstream,f.git('rev-parse','HEAD'),out);
		assert.equal(fs.statSync(path.join(out,'large.bin')).size,bytes);assert.deepEqual(fs.readFileSync(path.join(out,'src/a.ts')),fs.readFileSync(path.join(f.upstream,'src/a.ts')));
	}finally{f.close();}
});
test('unreviewed port A to B survives a later B to C pin with unchanged source',()=>{
	const f=fixture();try {
		f.call('sync');f.call('sync',{pin:f.pins.B});
		f.call('sync',{pin:f.pins.C});
		const port=JSON.parse(fs.readFileSync(path.join(f.root,'core-sync.json'))).ports[0];assert.equal(port.reviewedThroughSha256,digest('A'));assert.equal(port.upstreamSha256,digest('B'));assert.equal(port.disposition,'pending');assert.throws(()=>f.call('check',{release:true}),/unresolved/);
	}finally{f.close();}
});
