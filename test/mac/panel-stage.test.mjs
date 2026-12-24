import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { stagePanels } from '../../scripts/stage-panels.mjs';
test('staged panels use one build token, Mac guidance, no source or font setting control',()=>{
	const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-panel-stage-'));
	try {
		const token='0.9.90.0-mac1';const records=stagePanels(temp,token);assert.equal(records.length,17); // 1.8: pi-calc, pi-client, pi-links, pi-strings, pi-strip-model and pi-strip staged; sdpi-components.js retired
		for(const name of ['sensor-reading.html','sensor-dial.html']) {
			const text=fs.readFileSync(path.join(temp,name),'utf8');
			assert.doesNotMatch(text,/data-setting="(?:source|textFont)"/);assert.match(text,/data-setting="pollIntervalMs"/);assert.match(text,/Read every/);
			assert.doesNotMatch(text,/HWiNFO|Shared Memory|Gadget|Windows|Segoe UI/);
			for(const match of text.matchAll(/(?:href|src)="pi[^"?]+\?v=([^"]+)"/g))assert.equal(match[1],token);
		}
		const model={};model.self=model;vm.runInNewContext(fs.readFileSync(path.join(temp,'pi-model.js'),'utf8'),model);
		const globals={source:'gadget',textFont:'segoe-ui',future:{keep:true}};const before=structuredClone(globals);
		assert.match(model.hwModel.sharedDefaultsSummary(globals),/saved font kept/);assert.match(model.hwModel.connectionSummary(globals),/Mac sensors/);assert.deepEqual(globals,before);
	}finally{fs.rmSync(temp,{recursive:true,force:true});}
});
/** Stages the panels into a temporary folder and hands each test the staged text. */
function withStaged(check){
	const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-panel-stage-'));
	try {stagePanels(temp,'0.9.90.0-mac1');return check((name)=>fs.readFileSync(path.join(temp,name),'utf8'));}
	finally{fs.rmSync(temp,{recursive:true,force:true});}
}
/** Values JSON cannot carry are named in the shared fixture and rebuilt here. */
const SPECIAL={undefined:undefined,NaN:Number.NaN,Infinity:Number.POSITIVE_INFINITY,'-Infinity':Number.NEGATIVE_INFINITY};
test('staged Read every summaries follow the same case table as the Mac runtime parse',()=>withStaged((read)=>{
	const table=JSON.parse(fs.readFileSync(new URL('./fixtures/poll-interval-cases.json',import.meta.url),'utf8'));
	const text=read('pi-model.js');assert.match(text,/mirroring parsePollInterval\n\t \* \(src\/mac\/poller\.ts\)/);assert.doesNotMatch(text,/60_000/);
	const model={};model.self=model;vm.runInNewContext(text,model);
	assert.ok(table.cases.length>40);
	for(const entry of table.cases) {
		const raw=entry.special?SPECIAL[entry.special]:entry.raw;
		assert.equal(model.hwModel.pollIntervalOf(raw),entry.expected,entry.label);
		const globals=entry.special==='undefined'?{}:{pollIntervalMs:raw};const before=structuredClone(globals);
		const shown=entry.expected>=1000?`${entry.expected/1000} s`:`${entry.expected} ms`;
		assert.equal(model.hwModel.connectionSummary(globals),`Mac sensors · read every ${shown}`,entry.label);assert.deepEqual(globals,before,entry.label);
	}
}));
test('Read every has its own help directly under its select, and the select points to it',()=>withStaged((read)=>{
	for(const name of ['sensor-reading.html','sensor-dial.html']) {
		const text=read(name);
		assert.equal(text.split('aria-describedby="poll-help"').length-1,1,name);assert.equal(text.split('id="poll-help"').length-1,1,name);
		assert.match(text,/<select id="shared-poll"[^>]* aria-describedby="poll-help">/,name);
		const select=text.indexOf('id="shared-poll"'),help=text.indexOf('id="poll-help"'),source=text.indexOf('id="source-help"');
		assert.ok(select<help&&help<source,`${name}: the Read every help sits between its select and the availability help`);
		assert.match(text.slice(select,help),/<\/select>\s*<\/div>\s*<\/div>\s*<p class="hw-help" $/,`${name}: nothing between the select row and its help`);
		assert.match(text,/<p class="hw-help" id="poll-help">Every reading key and dial updates from one shared read at this interval\. Changing it clears sparkline history\.[^<]*<\/p>/,name);
	}
}));
test('Sensor Control lists every command the copied panel has, in four groups',()=>withStaged((read)=>{
	const OPTION=/<option value="(\w+)">([^<]*)<\/option>/g,menu=(text)=>/<select id="f-command"[\s\S]*?<\/select>/.exec(text)[0];
	const panel=read('control.html'),copied=new Map([...menu(fs.readFileSync('com.lawrensen.mac.sdPlugin/ui/control.html','utf8')).matchAll(OPTION)].map(([,value,label])=>[value,label]));
	const groups=[...menu(panel).matchAll(/<optgroup label="([^"]+)">([\s\S]*?)<\/optgroup>/g)].map(([,name,body])=>[name,[...body.matchAll(OPTION)].map(([,value,label])=>[value,label])]);
	assert.deepEqual(groups.map(([name])=>name),['Readings','Statistics','Alerts','Strip']);
	const listed=groups.flatMap(([,options])=>options);
	assert.equal(listed.length,copied.size);assert.equal(listed[0][0],'next');assert.deepEqual(new Set(listed.map(([value])=>value)),new Set(copied.keys()));
	// Inside the Strip group a label drops the prefix; the panel header, which stands alone, keeps it.
	for(const [name,options] of groups)for(const [value,label] of options)assert.equal(name==='Strip'?`strip: ${label.toLowerCase()}`:label,name==='Strip'?copied.get(value).toLowerCase():copied.get(value));
	assert.doesNotMatch(panel,/G-key/);
}));
test('the reset menu of a dial has its own row, and says what Every dial, everywhere reaches as the control panel does',()=>withStaged((read)=>{
	const HELP=/<p class="hw-help" id="reset-help">([^<]*)<\/p>/,dial=read('sensor-dial.html');
	assert.match(dial,/<div class="hw-field">\s*<label for="f-reset">A stats reset clears<\/label>\s*<select id="f-reset"[^>]* aria-describedby="reset-help">/);
	assert.match(dial,/<\/p>\s*<\/div>\s*<div class="hw-field">\s*<label for="f-reset">/,'no pair around it');
	assert.equal(HELP.exec(dial)?.[1],HELP.exec(read('control.html'))[1]);
}));
test('Clear by says what it does, in the same words on a key and a dial',()=>withStaged((read)=>{
	const LINE='An alert stays on until the value is back past its limit by the Clear by amount.',key=read('sensor-reading.html'),dial=read('sensor-dial.html');
	assert.ok(key.includes(`<p class="hw-help" id="clear-help">${LINE}</p>`));
	assert.match(dial,new RegExp(`id="timing-help"[^>]*>${LINE.replaceAll('.','\\.')} Snooze with`));
	const field=(text)=>/<input id="f-hyst"[^>]*>/.exec(text)[0];
	assert.match(field(key),/aria-describedby="clear-help /);assert.match(field(dial),/aria-describedby="timing-help /);
	for(const text of [key,dial])assert.match(field(text),/placeholder="0 \(at the limit\)" data-l10n-placeholder="pi\.timing\.zeroAtLimitPlaceholder"/);
}));
test('the panel style names Mac fonts alone',()=>withStaged((read)=>{
	const css=read('pi.css'),font=(name)=>new RegExp(`--hw-${name}: ([^;]*);`).exec(css)[1];
	assert.equal(font('font'),'system-ui, -apple-system, "Helvetica Neue", sans-serif');assert.equal(font('mono'),'ui-monospace, Menlo, monospace');
	assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,''),/Segoe UI|Consolas|Cascadia|Arial/);
}));
test('the page layout help and notes share a place, and the calculated preview hides its empty value line',()=>withStaged((read)=>{
	const css=read('pi.css'),key=read('sensor-reading.html');
	assert.match(key,/<div class="hw-layout-foot">\s*<div class="hw-layout-notes" id="layout-note"[\s\S]*?<\/div>\s*<p class="hw-help" id="layout-help">[^<]*<\/p>\s*<\/div>/,'the help and the notes share one place');
	assert.match(css,/\.hw-layout-foot > \* \{\n\tgrid-area: 1 \/ 1;/);
	// A value on its way keeps its line, so only a message without one hides it.
	assert.match(css,/\.hw-calc-preview:has\(> #calc-preview-message:not\(:empty\)\) > \.hw-calc-value:empty \{\n\tdisplay: none;/);
	assert.match(css,/\.hw-note-line \{\n\tmin-height: 1lh;/);
}));
test('the text font line waits hidden for a saved font, and uses the field label style',()=>withStaged((read)=>{
	for(const name of ['sensor-reading.html','sensor-dial.html']) {
		const text=read(name);
		assert.match(text,/<div class="hw-field" id="mac-font" hidden><div class="hw-label">Text font: Tahoma Bold<\/div><p class="hw-help">Tahoma Bold is used\. Your saved font setting is kept\.<\/p><\/div>/,name);
		assert.doesNotMatch(text,/<p>Text font/,name);
	}
	assert.match(read('pi.css'),/\.hw-field > label,\n\.hw-label \{/);
}));
test('panel status copy never names the plugin as the source of sensor data and promises no restart',()=>withStaged((read)=>{
	const shell=read('pi-shell.js'),common=read('pi-common.js'),model=read('pi-model.js');
	assert.match(shell,/return \{ text: "No sensor data", tone: "danger" \};/);
	assert.match(common,/"Saved reading kept \(no sensor data to show it\)"/);
	assert.match(model,/return "Saved reading not found on this Mac";/);
	// Shown for every unavailable status of an unconfigured panel, Tahoma missing included: it names no cause.
	assert.match(shell,/: "Readings appear under Reading once data returns\."\);/);
	assert.doesNotMatch(shell,/once this Mac reports data/);
	assert.match(shell,/keeps the saved reading with its label and colors\. This Mac does not report it right now/);
	// Skipped rotation members and the two fallback lines name this Mac too.
	assert.match(common,/"the missing one is skipped until this Mac reports it again" : `the \$\{missing\} missing ones are skipped until this Mac reports them again`/);
	assert.match(common,/skipped until this Mac reports \$\{missing === 1 \? "it" : "them"\} again\.`;/);
	// The held dial and the empty picker show for every unavailable status, Tahoma missing included, where this Mac still reports readings: they name no cause.
	assert.match(common,/\? "Nothing moves the dial until readings return\."/);
	assert.match(common,/`No readings match "\$\{raw\.trim\(\)\}"\.` : "No readings to show right now\.";/);
	assert.doesNotMatch(common,/until this Mac reports readings|This Mac reports no readings/);
	assert.match(shell,/lines = \[p\.hint \|\| "Sensor data from this Mac is unavailable\."\];/);
	assert.match(shell,/lines = \["This Mac reports no readings right now\."\];/);
	// The recovery announcement leads with the result and names no source: the plugin answered the whole time, and it also fires when a problem clears without a press.
	assert.match(shell,/announce\("check", picked \? "The reading is live again\." : "Readings are available again\.", \{ repeat: true \}\);/);
	for(const [name,text] of [['pi-shell.js',shell],['pi-common.js',common],['pi-model.js',model]])assert.doesNotMatch(text,/No Mac Sensors data|no Mac Sensors data|not found in Mac Sensors|once Mac Sensors publishes|Mac Sensors restarts|Mac Sensors answered:|Mac Sensors is answering again|sensor source's current sensor list|Mac Sensors (?:publishes|lists|data returns|data is unavailable|is running but)/,name);
}));
/** Every filter example the panel shows must select something from the checked Mac catalog, or the example teaches a dead pattern. */
test('alert direction and filter examples name readings the Mac catalog has',()=>withStaged((read)=>{
	const LABEL='Alert when the value drops to or below these numbers (for fans and free space)';
	for(const name of ['sensor-reading.html','sensor-dial.html']) {
		const text=read(name);
		assert.equal(text.split(LABEL).length-1,1,name);
		assert.doesNotMatch(text,/clocks|4090|RTX|gpu\*fan/i,name);
	}
	// The panel's own matcher: since 1.8 the staged model exports it and pi-common.js calls it through the model.
	const model={};model.self=model;vm.runInNewContext(read('pi-model.js'),model);
	assert.match(read('pi-common.js'),/model\.detailFilterMatcher\(pattern\)/,'the panel no longer filters through the model matcher');
	const matcher=model.hwModel.detailFilterMatcher;assert.equal(typeof matcher,'function');
	// A reading is tested as its group name, one space, then its label (docs/sensor-details.md, Filter patterns).
	const catalog=JSON.parse(fs.readFileSync('native/hwmac/catalog.json','utf8')).rows.map(row=>`${row.group} ${row.label}`);
	const panel=read('sensor-reading.html');
	// 1.8 gives one example that also shows | (another pattern); each half must select a Mac reading.
	const placeholder=panel.match(/data-setting="detailFilter" placeholder="([^"]+)"/)?.[1],example=panel.match(/adds another pattern \(([^)]+)\)\./)?.[1];
	assert.equal(placeholder,'*fan*');assert.equal(example,'*cpu*core* | fan');
	for(const pattern of [placeholder,example,...example.split('|').map(part=>part.trim())]) {
		const hits=catalog.filter(matcher(pattern));
		assert.ok(hits.length>0,`${pattern} matches no catalog reading`);
	}
	// The Windows samples these replaced select nothing here, which is why they went.
	for(const pattern of ['*4090*','*gpu*fan*'])assert.equal(catalog.filter(matcher(pattern)).length,0,pattern);
}));
/** Help and tooltips name the Mac keyboard and only kinds of reading the Mac provider produces. */
test('panel hints name the Option key and no Yes/No reading',()=>withStaged((read)=>{
	for(const name of ['control.html','sensor-reading.html','sensor-dial.html']) {
		const text=read(name);
		assert.equal(text.split('(or Option-click a section title)').length-1,2,name);
		// aria-keyshortcuts keeps the ARIA key name (see below); every word a person reads says Option.
		assert.doesNotMatch(text.replace(/aria-keyshortcuts="[^"]*"/g,''),/Alt[- +]|Alt with|Yes\/No/,name);
	}
	assert.match(read('sensor-reading.html'),/id="display-help" hidden>Spans 0 to 100 for percentages<span data-pressure-help hidden> and 0 to 4 for RAM pressure<\/span>, otherwise the observed range,/);
	const common=read('pi-common.js');
	assert.match(common,/const TOOL_KEYS = \{ earlier: "Option\+Left", later: "Option\+Right", rename: "F2 or fn\+F2", remove: "Delete" \};/);
	// aria-keyshortcuts keeps the ARIA key name: the Option key is "Alt" there (WAI-ARIA 1.2, aria-keyshortcuts).
	assert.match(common,/"aria-keyshortcuts", "Alt\+ArrowLeft Alt\+ArrowRight Alt\+Home Alt\+End F2 Delete Backspace"/);
	// 1.8: the strip's screen tools name the Option key in their tooltips as the rotation tools do.
	assert.match(read('pi-strip.js'),/const TOOL_KEYS = \{ earlier: "Option\+Left", later: "Option\+Right", rename: "F2 or fn\+F2", remove: "Delete" \};/);
}));
/** The key printed delete on a Mac sends Backspace, and a MacBook has no Home, End or plain F2: the panels take the one and say the others. */
test('the list keys work and read as a MacBook owner sees them',()=>withStaged((read)=>{
	const common=read('pi-common.js'),strip=read('pi-strip.js'),dial=read('sensor-dial.html');
	for(const [name,text] of [['pi-common.js',common],['pi-strip.js',strip]])assert.doesNotMatch(text,/ev\.key [!=]== "Delete"/,`${name} tests the forward delete key alone`);
	assert.equal(common.split('if (model.isDeleteKey(ev)) {').length-1,1);
	assert.equal(strip.split('if (hw.model.isDeleteKey(ev)) {').length-1,1);
	assert.equal(strip.split('if (!hw.model.isDeleteKey(ev) && armedRemove !== null) disarmRemove();').length-1,1,'a second delete must not disarm the removal it confirms');
	assert.match(dial,/id="strip-screen-select"[^>]* aria-keyshortcuts="[^"]*F2 Delete Backspace"/);
	const keys='On a MacBook keyboard, fn+Left Arrow is Home, fn+Right Arrow is End and fn+F2 is F2.';
	assert.equal(dial.split(keys).length-1,2);assert.equal(read('pi-strings.js').split(keys).length-1,1);
	for(const name of ['sensor-reading.html','sensor-dial.html']){assert.match(read(name),/Arrow keys browse, Return picks,/);assert.doesNotMatch(read(name),/Enter picks/);}
}));
/** Specific sentences: the scripts still compare the Yes/No unit in code a Mac never reaches. */
test('no strip or calculated reading sentence names a Yes/No reading',()=>withStaged((read)=>{
	for(const name of ['pi-strip.js','pi-strings.js','pi-strip-model.js'])assert.doesNotMatch(read(name),/Events(?: ·| marks)[^\n]*Yes\/No/,name);
	for(const name of ['pi-strip.js','pi-strings.js'])assert.ok(read(name).includes('Events · readings with alert bands'),name);
	assert.match(read('pi-strip-model.js'),/`Events marks readings with an alert band: /);
	assert.doesNotMatch(fs.readFileSync('src/editors/calc-editor.ts','utf8'),/Yes\/No/);
}));
test('every limit and bar field names its unit and the help says to type in it',()=>withStaged((read)=>{
	const TAG=/<label for="(f-[a-z-]+)"[^>]*>[^<]+ <span class="hw-unit-tag" data-limit-unit><\/span><\/label>/g;
	assert.deepEqual([...read('sensor-reading.html').matchAll(TAG)].map(match=>match[1]),['f-warn','f-crit','f-hyst']);
	assert.deepEqual([...read('sensor-dial.html').matchAll(TAG)].map(match=>match[1]),['f-bar-min','f-bar-max','f-warn','f-crit','f-hyst']);
	for(const name of ['sensor-reading.html','sensor-dial.html']){assert.match(read(name),/Type each number in the unit beside its name\./);assert.doesNotMatch(read(name),/sensor source's (?:number and )?unit/);}
}));
/** RAM pressure reads Normal, Warning or Critical everywhere, and its limits are the numbers behind the words (src/ui/measure.ts). */
test('the panels say which number each RAM pressure word is, only where a reading is RAM pressure',()=>withStaged((read)=>{
	const said='RAM pressure is 1 for Normal, 2 for Warning and 4 for Critical.';
	for(const name of ['sensor-reading.html','sensor-dial.html']) {
		const help=/<p class="hw-help" id="alerts-help">(.*?)<\/p>/.exec(read(name))[1];
		assert.ok(help.includes(`<span data-pressure-help hidden> ${said}</span>`),name);
		for(const id of ['f-warn','f-crit'])assert.match(read(name),new RegExp(`id="${id}"[^>]*aria-describedby="alerts-help `),`${name}: VoiceOver reads it with ${id}`);
	}
	const dial=read('sensor-dial.html');
	assert.match(dial,/id="bar-help">Blank ends follow the session low and high\. Type ends in the unit beside their names\.<span data-pressure-help hidden> On RAM pressure blank ends are 0 and 4: 1 is Normal, 2 is Warning and 4 is Critical\.<\/span>/);
	for(const half of [0,1])assert.ok(dial.includes(`<p class="hw-help" id="sp${half}-pressure-help" hidden>${said}</p>`));
	const strip=read('pi-strip.js');
	assert.match(strip,/showEl\(pane\.pressureHelp, pressureScale \|\| /);assert.match(strip,/if \(view\.unit === "level"\) input\.setAttribute\("aria-describedby", pane\.pressureHelp\.id\);/);
	const model={};model.self=model;vm.runInNewContext(read('pi-model.js'),model);
	const common=read('pi-common.js'),start=common.indexOf('\tconst pressureHelp = '),end=common.indexOf('\thw.on("render", syncPressureHelp);');assert.ok(start>0&&end>start);
	const PRESSURE='mac:v1:system:memory-pressure',USAGE='mac:v1:system:memory-usage';
	const shown=(kind,settings,turnsTo=[])=>{const el={hidden:true};vm.runInNewContext(`${common.slice(start,end)};syncPressureHelp();`,{readingColorKeys:()=>turnsTo,hw:{kind,state:{settings}},model:model.hwModel,document:{querySelectorAll:()=>[el]}});return !el.hidden;};
	assert.equal(shown('key',{readingKey:PRESSURE}),true);assert.equal(shown('key',{readingKey:USAGE}),false);assert.equal(shown('key',{}),false);
	assert.equal(shown('key',{readingKey:USAGE,secondaryReadingKey:PRESSURE,keyLayout:'dual'}),true);
	assert.equal(shown('key',{readingKey:USAGE,secondaryReadingKey:PRESSURE}),false,'a reading the key does not draw says nothing');
	assert.equal(shown('dial',{readingKey:USAGE,rotationKeys:[USAGE,PRESSURE]},[USAGE,PRESSURE]),true,'it stays while the dial turns');
	assert.equal(shown('dial',{readingKey:USAGE,rotationKeys:[USAGE]},[USAGE]),false);
	// With no rotation set the dial turns through the picked reading's whole sensor, which readingColorKeys lists.
	const from=common.indexOf('\tfunction readingColorKeys() {'),lists=common.slice(from,common.indexOf('\n\t}\n',from)+3),memory=[USAGE,PRESSURE],cpu=['mac:v1:system:cpu-usage'];
	const turns=(key)=>vm.runInNewContext(`${lists};readingColorKeys();`,{primaryPicker:{selectedKey:()=>key},rotationGroups:null,rotationKeys:[],sameReading:(a,b)=>a===b,treeEntryOf:(k)=>({group:{readings:(memory.includes(k)?memory:cpu).map((each)=>({key:each}))}})});
	for(const key of memory)assert.equal(shown('dial',{readingKey:key},turns(key)),true,'every Memory reading keeps the help');
	assert.equal(shown('dial',{readingKey:cpu[0]},turns(cpu[0])),false);
}));
test('the reading menus of a calculated reading wear the shared field style',()=>withStaged((read)=>{
	assert.match(read('pi.css'),/\.hw-field select,\n\.hw-calc-input select,\n\.hw-field input\[type="text"\],/);
	assert.match(read('pi.css'),/\.hw-field select:hover,\n\.hw-calc-input select:hover,/);
}));
test('a reading saved on another Mac model is not promised back',()=>withStaged((read)=>{
	assert.match(read('pi-shell.js'),/This reading was saved on another Mac model \(\$\{hwModel\.otherMacOf\(s\.readingKey, tree\?\.groups\)\}\), so this Mac cannot show it\./);
	// The lists say the same: only a reading this Mac may report again is promised back.
	const common=read('pi-common.js');
	assert.equal(common.split('until it returns').length-1,1);assert.equal(common.split('missingTitleOf(key)').length-1,2);
	assert.match(common,/other === null \? "[^"]*until it returns" : `Saved on another Mac model \(\$\{other\}\): this Mac cannot show it, so it is skipped`/);
	const counts=common.slice(common.indexOf('\tfunction rotationCounts(keys) {'),common.indexOf('\tfunction skippedNote(')),model={otherMacOf:(key)=>key.startsWith('other')?'Mac16,1':null};
	const {rotationCounts,foreignNote}=vm.runInNewContext(`(()=>{const tree=[],treeResting={},sameReading=(a,b)=>a===b,keyIsMissing=(key)=>key!=='live';${counts};return {rotationCounts,foreignNote};})()`,{model});
	assert.deepEqual({...rotationCounts(['live','other1','other2','gone'])},{total:4,live:1,resting:0,missing:3,foreign:2});
	assert.equal(foreignNote(0),'');assert.match(foreignNote(1),/^ One reading was saved on another Mac model and is skipped: remove it, or tick/);assert.match(foreignNote(2),/^ 2 readings were saved .* are skipped: remove them,/);
}));
test('a reading at rest gets its own hint and no repair; a missing one keeps the repair it had',()=>withStaged((read)=>{
	const shell=read('pi-shell.js'),between=(start,end)=>{const from=shell.indexOf(start),to=shell.indexOf(end,from);assert.ok(from>=0&&to>from,start);return shell.slice(from,to);};
	// The shell's own decisions, run on their own: which state line the header shows, and what the status block says and offers.
	const code=`${between('\tconst atRest = ',';\n')};${between('\tconst stripJoined = ',';\n')};${between('\tfunction dataState() {','\n\t}\n')}\n}
		${between('\tfunction renderStatus() {','\t\trenderSourceNow(p);')}return {tone,lines,actions:actions.map(([action])=>action)};}`;
	const EMPTY='mac:v1:health:battery-time-to-empty:minutes.v1',rest={name:'Time to empty',hint:'The key shows "No estimate".'};
	const shows=(kind,more)=>{
		const state={preview:{state:'ok',missing:true,...more},settings:{readingKey:EMPTY},tree:{state:'ok',groups:[{}]},globals:{},connectedAt:0};
		return JSON.parse(vm.runInNewContext(`(()=>{${code};return JSON.stringify({head:dataState(),status:renderStatus()});})()`,{state,kind,isDoc:(value)=>typeof value==='object'&&value!==null,hwModel:{otherMacOf:()=>null},pairAction:()=>null,document:{getElementById:()=>({})}}));
	};
	for(const kind of ['key','dial'])assert.deepEqual(shows(kind,{resting:rest}),{head:{text:'No value right now',tone:'muted'},status:{tone:'info',lines:[rest.hint],actions:[]}},kind);
	const missing=shows('key',{});assert.deepEqual(missing.head,{text:'Saved reading not found',tone:'warn'});assert.deepEqual([missing.status.tone,missing.status.actions],['warn',['retry','pick']]);
	assert.match(missing.status.lines[0],/^The key keeps the saved reading with its label and colors\. This Mac does not report it right now/);
	// A dial in a strip draws its slice, so its own reading says nothing there, at rest or missing.
	const joined={strip:{status:'joined'}};assert.deepEqual(shows('dial',{resting:rest,...joined}),shows('dial',joined));
	const model={};model.self=model;vm.runInNewContext(read('pi-model.js'),model);
	const summary=(preview,settings={})=>model.hwModel.readingSummary('key',{readingKey:EMPTY,...settings},{state:'ok',missing:true,...preview},()=>null);
	assert.deepEqual([summary({resting:rest}),summary({resting:rest},{label:'Left'}),summary({})],['Time to empty · no value right now','Left · no value right now','Saved reading not found on this Mac']);
	const common=read('pi-common.js');
	assert.match(common,/searchEl\.placeholder = `\$\{treeResting\[selectedKey\]\} \(no value now\)`;/);
	// Rotation and detail chips: the pill, the tooltip and the name of a reading at rest, and those of a missing one.
	const lift=(start,end)=>{const from=common.indexOf(start),to=common.indexOf(end,from);assert.ok(from>=0&&to>from,start);return common.slice(from,to+end.length);};
	const chip=JSON.parse(vm.runInNewContext(`(()=>{${lift('\tfunction restingNameOf(','\n\t}\n')}${lift('\tfunction savedNameOf(key) {','\n\t}\n')}${lift('\tconst missingTitleOf = ','\n\t};\n')}${lift('\tfunction missingPill(key) {','\n\t}\n')}
		return JSON.stringify(['rests','gone'].map((key)=>[missingPill(key).textContent,missingTitleOf(key),savedNameOf(key)]));})()`,{treeResting:{rests:'Perf core 3'},tree:{},model:{otherMacOf:()=>null,savedMacName:()=>null},document:{createElement:()=>({})}}));
	assert.deepEqual(chip,[['no value','No value right now: keeps its place and is skipped until it has one','Perf core 3'],['missing',"Not in the sensor source's current list: keeps its place and is skipped until it returns",'gone']]);
	// The line under the dial's picker: a dial at rest moves like any other, a missing one holds.
	const moves=(preview)=>vm.runInNewContext(`(()=>{${lift('\t\t\tconst text =','this too.`;')}return text;})()`,{st:{preview:{state:'ok',missing:true,...preview}},movers:{words:['turning','auto cycle'],turnsOff:false},said:'turning and auto cycle'});
	assert.deepEqual([moves({resting:rest}),moves({})],['Turning and auto cycle change this too.','Nothing moves the dial while its reading is missing; pick another to move on.']);
	// The rotation note and chip classes count what rests apart from what is missing.
	const functions=['rotationCounts(keys)','foreignNote(foreign)','skippedNote(missing)','restingNote(resting)','absentClass(key)'].map((name)=>lift(`\tfunction ${name} {`,'\n\t}\n')).join('');
	const treeResting=Object.fromEntries(['r1','r2'].map((key)=>[key,key])),names={treeResting,keyIsMissing:(key)=>!key.startsWith('v'),sameReading:(a,b)=>a===b,tree:{},model:{otherMacOf:()=>null},setNote:(text)=>text,unionKeys:(groups)=>groups.flatMap((group)=>group.keys),groupJumpers:['x']};
	const flat=(...rotationKeys)=>vm.runInNewContext(`(()=>{${functions}const out=[];const frag={appendChild:(text)=>out.push(text)};${lift('\t\t\tconst { total, live, resting,','"rotation"\n\t\t\t\t)\n\t\t\t);')}return out[0];})()`,{...names,rotationKeys});
	assert.equal(flat('v1','v2'),'Rotation moves through these 2 readings only, in this order.');
	assert.equal(flat('v1','r1','v2'),'Rotation moves through 2 of these 3 readings, in this order; the one with no value now is skipped until its value is back.');
	assert.equal(flat('v1','r1','r2','m','v2'),'Rotation moves through 2 of these 5 readings, in this order; the missing one is skipped until this Mac reports it again; the 2 with no value now are skipped until their values are back.');
	assert.equal(flat('v1','r1'),'Only one of these 2 readings has a value now, so rotation stays on it until another value is back.');
	assert.equal(flat('r1','r2'),'None of these 2 readings has a value now, so rotation does not move until a value is back.');
	assert.equal(flat('v1','m','v2'),'Rotation moves through 2 of these 3 readings, in this order; the missing one is skipped until this Mac reports it again.');
	assert.equal(flat('v1','m'),"Only one of these 2 readings is in the sensor source's list now, so rotation does not move until another returns.");
	const grouped=(...lists)=>vm.runInNewContext(`(()=>{${functions}const out=[];const frag={appendChild:(text)=>out.push(text)};${lift('\t\t\tconst populated = ','"rotation"\n\t\t\t\t)\n\t\t\t);')}return out[0];})()`,{...names,rotationGroups:lists.map((keys)=>({keys}))});
	const base='2 groups. Rotation needs two or more readings in a group to move inside it.';
	assert.deepEqual([grouped(['v1'],['v2']),grouped(['v1','r1'],['v2']),grouped(['v1','r1'],['r2','m'])],[base,`${base} One reading has no value now and is skipped until its value is back.`,`${base} One missing reading is skipped until this Mac reports it again. 2 readings have no value now and are skipped until their values are back.`]);
	assert.deepEqual(JSON.parse(vm.runInNewContext(`(()=>{${functions}return JSON.stringify(['v1','r1','m'].map(absentClass));})()`,names)),['',' resting',' missing']);
	assert.match(read('pi.css'),/\.hw-set-chip\.resting \{\n\tcolor: var\(--hw-muted\);\n\}/);
}));
/** Lifts one function or statement out of a staged script, to run it on its own. */
const liftFrom=(text,start,end)=>{const from=text.indexOf(start),to=text.indexOf(end,from);assert.ok(from>=0&&to>from,start);return text.slice(from,to+end.length);};
/** A saved reading at rest, one this Mac does not list, and the names the tree gives. */
const RESTS='mac:v1:smc:Mac16%2C8:54703034:temp.v1',ABSENT='mac:v1:smc:Mac16%2C8:54703075:temp.v1',NAMES={[RESTS]:'Super core 1'};
const makeElement=()=>({children:[],classList:{add(){}},dataset:{},append(...items){this.children.push(...items);},appendChild(item){this.children.push(item);},setAttribute(name,value){this[name]=value;}});
test('the strip names a reading at rest in its list, its bands and Remove, and only a missing one is not in the list',()=>withStaged((read)=>{
	const strip=read('pi-strip.js'),model={};model.self=model;vm.runInNewContext(read('pi-model.js'),model);
	const code=`${liftFrom(strip,'\tfunction readingOf(key) {','\n\t}\n')}${liftFrom(strip,'\tconst savedLabel = ',';\n')}`;
	const names=JSON.parse(vm.runInNewContext(`(()=>{${code}return JSON.stringify([RESTS,'calc:rests',ABSENT,'calc:gone'].map((key,at)=>{const r=readingOf(key),text={},remove={setAttribute(name,value){this[name]=value;}};
		${liftFrom(strip,'text.textContent = r.found ?',';\n')}${liftFrom(strip,'remove.setAttribute("aria-label", `Remove ',';\n')}return [text.textContent,savedLabel(r),remove['aria-label']];}));})()`,
		{RESTS,ABSENT,model:{},hw:{model:model.hwModel,state:{tree:{groups:[]}},pickers:{treeEntryOf:()=>null,restingNameOf:(key)=>({...NAMES,'calc:rests':'My cores'})[key]??null}}}));
	assert.deepEqual(names,[['Super core 1 (no value now)','Super core 1','Remove Super core 1 (number 1)'],['My cores (no value now)','My cores','Remove My cores (number 2)'],['Temperature Tp0u (not in the sensor list now)','Temperature Tp0u','Remove Temperature Tp0u (number 3)'],['Saved reading (not in the sensor list now)','Saved reading','Remove this reading (number 4)']]);
	assert.match(strip,/p\.series\.map\(\(s\) => \[s\.key, readingOf\(s\.key\)\.label, unitWord\(\{ key: s\.key \}\)\]\)/,'a new name draws the band list again');
	assert.match(read('pi-common.js'),/limitViewFor,\n\t\trestingNameOf\n\t\};/);
}));
test('a key names its second reading at rest in Alerts and in Unit and decimals, as the dial does',()=>withStaged((read)=>{
	const common=read('pi-common.js'),rest=liftFrom(common,'\tfunction restingNameOf(','\n\t}\n');
	const alertRow=(key)=>vm.runInNewContext(`(()=>{${rest}const row={slot:1,key,kind:'same',nameEl:{}},info=null,label=${liftFrom(common,'hw.labelOf(row.key) ??',';\n')}setText(row.nameEl,${liftFrom(common,'`Reading ${slot + 1}: ${label ?? "not in the sensor list right now"}`',');\n')}return row.nameEl.text;})()`,
		{key,slot:1,treeResting:{},hw:{labelOf:()=>null,state:{tree:{resting:NAMES}}},setText:(el,text)=>{el.text=text;}});
	assert.deepEqual([alertRow(RESTS),alertRow(ABSENT)],['Reading 2: Super core 1','Reading 2: not in the sensor list right now'],'the names come with the tree just received');
	const formatRow=(key)=>JSON.parse(vm.runInNewContext(`(()=>{${rest}${liftFrom(common,'\tfunction savedNameOf(key) {','\n\t}\n')}${liftFrom(common,'\tfunction planFormatRows() {','\n\t\t}\n').replace('\tfunction','function')}return JSON.stringify(planFormatRows());})()`,
		{treeResting:NAMES,tree:null,inStrip:()=>false,sameReading:(a,b)=>a===b,readingLabelOf:()=>null,twinTagOf:()=>null,twinSpokenName:(k,scope,nameOf)=>nameOf(k),hw:{kind:'key',state:{settings:{}}},model:{savedMacName:()=>null,formatRowPlan:()=>[{slot:1,key}]}}))[0];
	assert.deepEqual([formatRow(RESTS).shown,formatRow(RESTS).spoken],['Reading 2: Super core 1','Reading 2: Super core 1']);
	assert.deepEqual([formatRow(ABSENT).shown,formatRow(ABSENT).spoken],['Reading 2: not in the sensor list right now','Reading 2, not in the sensor list right now']);
}));
test('the calculated editor names a saved input at rest, and shows a raw key only when nothing names it',()=>withStaged((read)=>{
	const calc=read('pi-calc.js'),model={};model.self=model;vm.runInNewContext(read('pi-model.js'),model);
	const rest=liftFrom(read('pi-common.js'),'\tfunction restingNameOf(','\n\t}\n');
	const kept=(selected,resting)=>{const option=vm.runInNewContext(`(()=>{${rest}hw.pickers={restingNameOf};${liftFrom(calc,'\tfunction readingOptions(selected) {','\n\t}\n')}return readingOptions(selected).at(-1);})()`,
		{selected,treeResting:{[selected]:'an older tree'},editingId:'',document:{createElement:makeElement},hw:{model:model.hwModel,state:{tree:{groups:[],resting}}}});return [option.value,option.textContent];};
	assert.deepEqual(kept(RESTS,NAMES),[RESTS,'Super core 1 · no value now']);
	assert.deepEqual(kept(ABSENT,NAMES),[ABSENT,'Not in the sensor list now (Temperature Tp0u)']);
	assert.deepEqual(kept('calc:gone',undefined),['calc:gone','Not in the sensor list now (calc:gone)']);
}));
test('the details list says a tile at rest stays, where a rotation chip says it is skipped',()=>withStaged((read)=>{
	const common=read('pi-common.js');
	const title=(key)=>vm.runInNewContext(`(()=>{${liftFrom(common,'\tfunction restingNameOf(','\n\t}\n')}${liftFrom(common,'\tconst missingTitleOf = ','\n\t};\n')}const name={};${liftFrom(common,'name.title = restingNameOf(key)',';\n')}return name.title;})()`,{key,treeResting:NAMES,tree:null,model:{otherMacOf:()=>null}});
	assert.equal(title(RESTS),'No value right now: its tile stays and shows it again when there is one');
	assert.equal(title(ABSENT),"Not in the sensor source's current list: keeps its place and is skipped until it returns");
}));
test('missing staging anchors fail before an output is packaged',()=>{
	const source='core-patches/panel-stage.json';const saved=fs.readFileSync(source);const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mac-panel-negative-'));
	try {
		const rules=JSON.parse(saved);rules.files['control.html'][0].before+='unmatched';fs.writeFileSync(source,JSON.stringify(rules));assert.throws(()=>stagePanels(temp,'0.9.90.0-mac1'),/anchor changed/);
	}finally{fs.writeFileSync(source,saved);fs.rmSync(temp,{recursive:true,force:true});}
});
