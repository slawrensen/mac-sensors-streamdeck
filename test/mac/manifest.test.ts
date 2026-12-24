import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {macManifest} from '../../scripts/stage-manifest';
const identity=JSON.parse(fs.readFileSync('identity.json','utf8')) as {docs:string;minimumApp:string};
const manifest=macManifest(),action=(name:string)=>manifest.Actions.find(item=>item.Name===name);
/** kramdown's automatic heading id for the plain headings these pages use. */
const anchor=(heading:string):string=>heading.toLowerCase().replace(/[^a-z0-9 -]/g,'').replaceAll(' ','-');
test('the plugin and every action name a help page that exists in the Mac documentation',()=>{
	const urls:Array<[string,unknown]>=[['plugin',manifest.SupportURL],...manifest.Actions.map((item):[string,unknown]=>[item.Name,item.SupportURL])];
	assert.equal(urls.length,5);
	for(const [name,url] of urls){
		assert.ok(typeof url==='string'&&url.startsWith(identity.docs),`${name}: ${String(url)}`);
		const [page='',hash]=url.slice(identity.docs.length).split('#'),file=`docs/${page.replace(/\.html$/,'.md')}`;
		assert.match(page,/^[a-z-]+\.html$/,name);assert.ok(fs.existsSync(file),`${name}: ${file} is missing`);
		if(hash!==undefined)assert.ok([...fs.readFileSync(file,'utf8').matchAll(/^#+ (.+)$/gm)].some(match=>anchor(match[1]??'')===hash),`${name}: ${file} has no heading for #${hash}`);
	}
	// SupportURL needs Stream Deck 6.9 (Elgato's manifest reference), below the declared minimum.
	assert.ok(Number(identity.minimumApp)>=6.9);
});
test('the action list names the strip features this version ships',()=>{
	assert.match(action('Sensor Dial')?.Tooltip??'',/one graph across the touch strip/);
	assert.match(action('Sensor Control')?.Tooltip??'',/strip screens.*snooze alerts/);
	assert.match(manifest.Description,/one graph across the touch strip/);
	assert.match(manifest.Description,/without changing settings or controlling fans/);
});
