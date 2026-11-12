// Publish a committed docs branch through the existing repository's Pages site.
// The preview is the production URL served from a pushed branch: no separate
// preview repository, no orphan or rewritten history. Every check runs before
// the one Pages API change, and a read that fails stops it. Pages must serve
// main/docs (or this branch already); --expected-source names another branch
// preview it may replace. A switch is not a deployment: once the Pages build
// finishes, crawl the build ID this prints, and restore main after merge.
//
//   node scripts/docs-preview-publish.mjs [branch] [--expected-source <branch Pages serves now>]
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

export const REPOSITORY='slawrensen/mac-sensors-streamdeck';
const REMOTE=`https://github.com/${REPOSITORY}.git`;
const execute=(...args)=>execFileSync(args[0],args.slice(1),{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const save=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};

/** Runs every refusal before the Pages change, so a failed check never leaves the site switched to unreviewed or unpushed docs. */
export function publishPreview({branch,expectedSource='main',run=execute,record=save}={}){
	branch??=run('git','branch','--show-current');
	if(!branch||run('git','status','--porcelain'))throw new Error('Preview publication requires a clean committed branch');
	const urls=new Set(run('git','remote','-v').split('\n').map(line=>line.split(/\s+/)[1]));if(urls.size!==1||!urls.has(REMOTE))throw new Error('Unexpected repository');
	// Pages builds the branch's docs folder as committed: only regular files, never the private runbooks, a domain file or a switch that turns Jekyll off.
	for(const entry of run('git','ls-files','-s','-z','--','docs').split('\0').filter(Boolean)){
		const [,mode,file]=/^(\d{6}) [0-9a-f]+ \d\t(.+)$/s.exec(entry)??[];
		if(!file)throw new Error('Unreadable docs entry: '+entry);
		if(file.startsWith('docs/release/')||file==='docs/CNAME'||file==='docs/.nojekyll')throw new Error('Private, domain-owner or Jekyll-disabling path in docs: '+file);
		if(mode!=='100644'&&mode!=='100755')throw new Error('Only regular committed files can be published from docs: '+file);
	}
	const head=run('git','rev-parse','--verify',branch+'^{commit}');
	const remote=run('git','ls-remote','origin','refs/heads/'+branch).split(/\s/)[0];if(remote!==head)throw new Error('Push the exact docs branch before publishing');
	const config=run('git','show',head+':docs/_config.yml'),site=(/^url: (\S+)$/m.exec(config)?.[1]??'')+(/^baseurl: (\S+)$/m.exec(config)?.[1]??'')+'/';
	if(!/^https:\/\//.test(site))throw new Error('docs/_config.yml has no https url for the published site');
	const before=run('gh','api',`repos/${REPOSITORY}/pages`),source=JSON.parse(before).source??{};
	// Another branch preview may be live; replacing it needs the name of what was inspected.
	if(source.path!=='/docs'||(source.branch!==expectedSource&&source.branch!==branch))throw new Error(`Pages serves ${source.branch}${source.path}, not ${expectedSource}/docs; inspect it before replacing it with --expected-source`);
	record('build/pages-before.json',before+'\n');
	run('gh','api','--method','PUT',`repos/${REPOSITORY}/pages`,'-f',`source[branch]=${branch}`,'-f','source[path]=/docs');
	const build='docs-'+head.slice(0,12);
	return {branch,head,build,site,previous:source,deployment:'UNVERIFIED: wait for the Pages build, then run verify',verify:`npm run docs:crawl -- ${site} --build-id ${build} --source-sha ${head} --host-404 --manifest scripts/docs-route-contract.json`,restore:`gh api --method PUT repos/${REPOSITORY}/pages -f source[branch]=main -f source[path]=/docs`};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
	try{
		const {values,positionals}=parseArgs({allowPositionals:true,options:{'expected-source':{type:'string',default:'main'}}});
		if(positionals.length>1)throw new Error('Usage: docs-preview-publish [branch] [--expected-source <branch Pages serves now>]');
		const result=publishPreview({branch:positionals[0],expectedSource:values['expected-source']});
		console.log(JSON.stringify(result,null,2));
		console.log(`Pages now uses ${result.branch}/docs; verify the deployment and restore main after merge.`);
	}catch(error){console.error(error instanceof Error?error.message:String(error));process.exitCode=1;}
}
