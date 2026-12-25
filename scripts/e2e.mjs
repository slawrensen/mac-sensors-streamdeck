import './lib/no-active-soak.mjs';
// Mac counterparts of the pinned slawrensen/hwinfo-streamdeck protocol, resilience, native-edge, drill-down and socket-close harnesses.
import './lib/script-failures.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {startMock,sleep,until,decodeSvg,DEFAULT_DEVICES} from './lib/mock-host.mjs';
import {trafficStats} from './lib/perf-metrics.mjs';
import {profileCells} from './lib/profile-cells.mjs';
import {assessLoadMetrics,expectedRssSampleCount} from './lib/load-metrics.mjs';
const mode=process.argv[2]??'core',output=process.argv[3]??`build/e2e-${mode}.json`;
const temperature='mac:v1:smc:Mac17%2C9:54423154:temp.v1',memory='mac:v1:system:memory-total';
const records=[];
const hasValue=(svg,value)=>new RegExp('>\\s*'+value+'(?:\\.0+)?\\s*<').test(svg??'');
async function withHost(run,options){const host=await startMock(options);try{await run(host);records.push({bundleSha256:host.hash,pluginVersion:host.version,frames:host.messages.filter(message=>['setImage','setFeedback'].includes(message.event)).length,passed:true});}catch(error){fs.mkdirSync('build',{recursive:true});fs.writeFileSync(`build/e2e-${mode}-failure.json`,JSON.stringify({messages:host.messages.slice(-100),output:host.output},null,2));throw error;}finally{await host.stop();}}
if(mode==='core')await withHost(async host=>{
	host.appear('key','reading',{readingKey:temperature,displayMode:'sparkline',future:{keep:true}});host.appear('dial','dial',{readingKey:temperature,rotationKeys:[temperature,memory],future:{keep:true}});
	await until(()=>hasValue(host.svg('key'),30)&&hasValue(host.svg('dial'),30));
	host.pi('key');host.request('key',{event:'getSensorTree'});host.request('key',{event:'getPreview'});await until(()=>host.messages.some(message=>message.payload?.event==='sensorTree'));
	assert.ok(host.messages.find(message=>message.payload?.event==='sensorTree').payload.groups.flatMap(group=>group.readings).some(reading=>reading.key===temperature));
	assert.equal(host.messages.filter(message=>message.event==='setSettings').length,0,'opening panel wrote settings');
	host.event('key','keyDown');host.event('key','keyUp');await until(()=>host.svg('key')?.includes('MIN')&&hasValue(host.svg('key'),30));assert.doesNotMatch(host.svg('key'),/N\/A/,'a pressed key shows its session minimum, never N/A');
	host.event('dial','dialRotate',{ticks:1,pressed:false});await until(()=>host.messages.some(message=>message.event==='setSettings'&&message.context==='dial'));
	const writes=host.messages.filter(message=>message.event==='setSettings'&&message.context==='dial');assert.equal(writes.length,1);assert.equal(writes[0].payload.readingKey,memory);assert.deepEqual(writes[0].payload.future,{keep:true});
	for(let index=1;index<6;index++)host.appear('dial'+index,'dial',{readingKey:temperature,rotationKeys:[temperature,memory]},index);
	await until(()=>[1,2,3,4,5].every(index=>hasValue(host.svg('dial'+index),30)));
	const before=host.messages.filter(message=>message.event==='setSettings').length;host.event('dial3','dialRotate',{ticks:1,pressed:false});await until(()=>host.messages.filter(message=>message.event==='setSettings').length>before);
	assert.ok(host.messages.filter(message=>message.event==='setSettings').slice(before).every(message=>message.context==='dial3'));
	// One dial per Background look, as neighbours on a touch strip. These frames are what the app lays over the strip picture, so
	// each look must leave the segment as see-through as its name says: a solid fill, a panel at its opacity, or nothing behind the words.
	const looks=['theme','glass','tint','outline','clear'],lookFrame=look=>host.svg('look-'+look),lookSettings=look=>({readingKey:temperature,theme:'midnight',...(look==='theme'?{}:{dialBackground:look})});
	looks.forEach((look,index)=>host.appear('look-'+look,'dial',lookSettings(look),index));
	await until(()=>looks.every(look=>hasValue(lookFrame(look),30)));
	const solidFace=/<rect width="200" height="100" fill="#[0-9A-Fa-f]{6}"\/>/,panelFace=id=>new RegExp(`<rect width="200" height="100" fill="url\\(#${id}\\)"/>`),anyFace=/<rect width="200" height="100"/;
	const panelOpacities=(svg,id)=>[...(new RegExp(`<linearGradient id="${id}"[^>]*>(.*?)</linearGradient>`).exec(svg)?.[1]??'').matchAll(/stop-opacity="([0-9.]+)"/g)].map(match=>Number(match[1]));
	assert.match(lookFrame('theme'),solidFace,'Theme fills its segment');assert.doesNotMatch(lookFrame('theme'),/<filter|stop-opacity/);
	assert.match(lookFrame('glass'),panelFace('p'));assert.deepEqual(panelOpacities(lookFrame('glass'),'p'),[.8,.8],'Glass is a panel at 80 %');assert.doesNotMatch(lookFrame('glass'),/<filter/);
	assert.match(lookFrame('tint'),panelFace('t'));assert.deepEqual(panelOpacities(lookFrame('tint'),'t'),[.5,.5],'Tint is a panel at 50 %');assert.match(lookFrame('tint'),/<filter id="h"/,'Tint outlines its words');
	assert.doesNotMatch(lookFrame('outline'),anyFace,'Outline draws nothing behind the words');assert.match(lookFrame('outline'),/<filter id="h"/);
	assert.doesNotMatch(lookFrame('clear'),anyFace,'Clear draws nothing behind the words');assert.doesNotMatch(lookFrame('clear'),/<filter|<defs/);
	// A stored value the reader does not know draws Theme, so a rollback or a hand edit cannot leave a dial see-through by accident.
	host.appear('look-unknown','dial',{readingKey:temperature,theme:'midnight',dialBackground:'Glass '},5);await until(()=>hasValue(lookFrame('unknown'),30));assert.match(lookFrame('unknown'),solidFace);
	// A live dial changes look from its settings alone, and Words in the accent color recolors a title only where the look takes it.
	const titleFill=svg=>/<text x="12" y="24"[^>]*fill="([^"]+)"/.exec(svg)?.[1];
	host.settings('look-theme',lookSettings('clear'));await until(()=>!anyFace.test(lookFrame('theme')));
	const plainTitle=titleFill(lookFrame('glass'));host.settings('look-glass',{...lookSettings('glass'),dialAccentWords:true});await until(()=>titleFill(lookFrame('glass'))!==plainTitle);
	const clearTitle=titleFill(lookFrame('clear'));host.settings('look-clear',{...lookSettings('clear'),dialAccentWords:true});await sleep(300);assert.equal(titleFill(lookFrame('clear')),clearTitle,'Clear keeps its one ink');
	assert.equal(host.messages.filter(message=>message.event==='setSettings'&&String(message.context).startsWith('look-')).length,0,'drawing a look writes no settings');
	// The frames as sent, kept so they can be drawn through the app's own renderer. Theme is the unknown-value dial: look-theme was switched to Clear above.
	fs.mkdirSync('build',{recursive:true});fs.writeFileSync('build/e2e-dial-looks.json',JSON.stringify(Object.fromEntries(['tint','outline','unknown'].map(look=>[look==='unknown'?'theme':look,lookFrame(look)]).concat([['glass',lookFrame('glass')],['clear',lookFrame('clear')]])),null,1)+'\n');
	host.appear('control','control',{command:'resetStats',target:''});await sleep(100);host.event('control','keyDown');host.event('control','keyUp');await until(()=>host.svg('control')?.includes('cx="59"'));
	const keyWritesBefore=host.messages.filter(message=>message.event==='setSettings'&&message.context==='key').length;host.settings('key',{readingKey:'old:windows:key',future:{keep:true}});await until(()=>host.svg('key')?.includes('Sensor missing'));assert.equal(host.messages.filter(message=>message.event==='setSettings'&&message.context==='key').length,keyWritesBefore);
	host.request('key',{event:'getSupportReport',requestId:'report'});await until(()=>host.messages.some(message=>message.payload?.event==='supportReport'));
	const report=JSON.stringify(host.messages.find(message=>message.payload?.event==='supportReport').payload);assert.doesNotMatch(report,/\/Users\/|serialNumber|hardwareUUID|HWINFO_|HWiNFO/);
	// The shared key Background (src/ui/shared-looks.ts): a key with no look of its own repaints on the shared Glass at once, and
	// back to the Theme face when the shared default goes. The fixture holds its values, so the return is compared byte for byte.
	const themeFaceOf=svg=>/<rect width="144" height="144" fill="#[0-9A-Fa-f]{6}"\/>/.exec(svg??'')?.[0],tagsOf=svg=>(svg??'').match(/<[a-z]+\b/g)?.join('')??'';
	const deck={theme:'void',pollIntervalMs:'250'},sharedWritesBefore=host.messages.filter(message=>message.event==='setSettings'||message.event==='setGlobalSettings').length;
	host.appear('shared','reading',{readingKey:memory},2);await until(()=>themeFaceOf(host.svg('shared'))!==undefined);await sleep(300);
	const plainFace=host.svg('shared'),themeFace=themeFaceOf(plainFace);
	host.pushGlobals({...deck,keyBackground:'glass',keyAccentWords:true});await until(()=>host.svg('shared')!==plainFace);
	assert.ok(!host.svg('shared').includes(themeFace),'the shared Glass still draws the Theme face');
	host.pushGlobals(deck);await until(()=>host.svg('shared')?.includes(themeFace));
	assert.equal(tagsOf(host.svg('shared')),tagsOf(plainFace),'removing the shared Background left another drawing');assert.equal(host.svg('shared'),plainFace,'removing the shared Background did not restore the Theme face');
	assert.equal(host.messages.filter(message=>message.event==='setSettings'||message.event==='setGlobalSettings').length,sharedWritesBefore,'a shared Background wrote settings');
	// The load report's traffic record (scripts/lib/perf-metrics.mjs trafficStats) holds every frame, in order, with its socket size.
	const frameMessages=host.messages.filter(message=>message.event==='setImage'||message.event==='setFeedback');
	assert.deepEqual(host.traffic.map(row=>[row.event,row.context]),frameMessages.map(message=>[message.event,message.context]));assert.ok(host.traffic.every((row,index)=>row.bytes>=JSON.stringify(frameMessages[index]).length&&(index===0||row.at>=host.traffic[index-1].at)),'a traffic row is smaller than its frame or out of order');
	const coreTraffic=trafficStats(host.traffic,host.traffic[0].at,host.traffic.at(-1).at);assert.equal(coreTraffic.setImage.calls+coreTraffic.setFeedback.calls,frameMessages.length);
});
else if(mode==='resilience')await withHost(async host=>{
	host.appear('temperature','reading',{readingKey:temperature});host.appear('memory','reading',{readingKey:memory});await until(()=>hasValue(host.svg('temperature'),30));
	host.setFixture({smc:{fault:5}});await until(()=>host.svg('temperature')?.includes('Sensor missing'));assert.ok(!host.svg('memory')?.includes('Source error'));
	host.setFixture({smc:{fault:0,value:0}});await until(()=>hasValue(host.svg('temperature'),0));
	host.setFixture({public:{fault:4}});await until(()=>host.svg('temperature')?.includes('data:image/png;base64'));
	host.setFixture({public:{fault:0},smc:{fault:0,value:35}});await until(()=>hasValue(host.svg('temperature'),35));
	host.setFixture({hold:['smc'],smc:{value:35}});await sleep(16_000);assert.ok(host.svg('temperature')?.includes('Sensor missing'));assert.ok(!host.svg('memory')?.includes('No sensor data'));
	host.setFixture({smc:{value:40}});await until(()=>hasValue(host.svg('temperature'),40));
	host.event('temperature','willDisappear');host.event('memory','willDisappear');await sleep(300);host.appear('temperature-return','reading',{readingKey:temperature});await until(()=>hasValue(host.svg('temperature-return'),40));
});
else if(mode==='load')await withHost(async host=>{
	// MACSENSORS_E2E_PLUGIN_DIR runs another checkout's test build here, so an older release is measured by this same code.
	console.log(`plugin directory: ${host.root} (manifest ${host.version})`);
	const count=64,start=performance.now();
	for(let i=0;i<count;i++)host.appear('load'+i,i%4===0?'dial':'reading',{readingKey:temperature,displayMode:i%2?'sparkline':'numeric'},i%6);
	await until(()=>Array.from({length:count},(_,i)=>hasValue(host.svg('load'+i),30)).every(Boolean),10_000);
	const firstFramesMs=performance.now()-start;
	host.setFixture({smc:{value:55}});
	await until(()=>Array.from({length:count},(_,i)=>hasValue(host.svg('load'+i),55)).every(Boolean),10_000);
	const rss=[],durationMs=45_000,intervalMs=15_000,started=performance.now(),soakFrom=Date.now();
	for(let sample=0;sample<expectedRssSampleCount(durationMs,intervalMs);sample++){
		const delay=started+sample*intervalMs-performance.now();if(delay>0)await sleep(delay);
		rss.push(Number(execFileSync('/bin/ps',['-p',String(host.child.pid),'-o','rss='],{encoding:'utf8'}).trim())/1024);
	}
	// Reported, never gated: the bytes of every frame message and the calls per second per context over the RSS window.
	const traffic=trafficStats(host.traffic,soakFrom,Date.now());
	for(const kind of ['setImage','setFeedback']){const t=traffic[kind];console.log(`soak ${kind}: ${t.calls} calls on ${t.contexts} contexts, ${t.callsPerSec?.toFixed(1)}/s aggregate, per context median ${t.perContextPerSec.median?.toFixed(2)}/s max ${t.perContextPerSec.max?.toFixed(2)}/s (peak ${t.peakIn1sPerContext} in 1 s), bytes per call p50 ${t.bytesPerCall.p50} p95 ${t.bytesPerCall.p95} max ${t.bytesPerCall.max}, ${Math.round(t.bytesPerSec??0)} B/s`);}
	const invalidFrames=host.messages.filter(message=>['setImage','setFeedback'].includes(message.event)).filter(message=>{const svg=decodeSvg(message.payload?.image??message.payload?.canvas);return !svg||!svg.startsWith('<svg')||/\b(?:NaN|Infinity|undefined)\b/.test(svg);}).length;
	const metrics=assessLoadMetrics(rss,expectedRssSampleCount(durationMs,intervalMs),invalidFrames);
	assert.ok(metrics.complete&&metrics.framesValid&&metrics.peak<300&&metrics.growth<25,JSON.stringify(metrics));
	for(let i=0;i<count;i++)host.event('load'+i,'willDisappear');
	await sleep(700);const frames=host.messages.filter(message=>['setImage','setFeedback'].includes(message.event)).length;
	await sleep(1200);assert.equal(host.messages.filter(message=>['setImage','setFeedback'].includes(message.event)).length,frames,'hidden actions kept rendering');
	assert.equal(host.messages.filter(message=>message.event==='setSettings').length,0);
	records.push({actions:count,firstFramesMs,allAdvanced:true,hiddenActionsStopped:true,durationMs,rssMiB:rss,metrics,traffic});
});
else if(mode==='socket-close')await withHost(async host=>{
	host.appear('key','reading',{readingKey:temperature});await until(()=>hasValue(host.svg('key'),30));host.closeSocket();await until(()=>host.exit()!==undefined,5000);assert.equal(host.exit().code,0);
});
else if(mode==='native-edge') {
	for(const damage of ['missing','protocol','hash']) {
		const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'mac-edge-'));fs.cpSync(process.env.MACSENSORS_PLUGIN_DIR??'build/plugin',scratch,{recursive:true});
		try {
			const architecture=process.arch==='x64'?'x86_64':'arm64',name=`hwmac-${architecture}.node`,target=path.join(scratch,'bin',name);
			if(damage==='missing')fs.unlinkSync(target);
			else if(damage==='protocol'){fs.copyFileSync(path.join('build/native/wrong-protocol',name),target);const hashes=JSON.parse(fs.readFileSync(path.join(scratch,'bin/native-artifacts.json')));hashes[architecture]=createHash('sha256').update(fs.readFileSync(target)).digest('hex');fs.writeFileSync(path.join(scratch,'bin/native-artifacts.json'),JSON.stringify(hashes));}
			else fs.appendFileSync(target,'bad');
			await withHost(async host=>{host.appear('key','reading',{readingKey:temperature});await until(()=>host.svg('key')?.includes('Bridge failed'));assert.ok(!host.svg('key')?.includes('>30<'));},{directory:scratch});
		}finally{fs.rmSync(scratch,{recursive:true,force:true});}
	}
}
else if(mode==='drilldown')await withHost(async host=>{
	const settings={readingKey:temperature,pressBehavior:'open-details'};host.appear('opener','reading',settings);await until(()=>hasValue(host.svg('opener'),30));
	host.event('opener','keyDown');host.event('opener','keyUp');await until(()=>host.messages.some(message=>message.event==='switchToProfile'));
	const switched=host.messages.find(message=>message.event==='switchToProfile');assert.equal(switched.payload.profile,'profiles/detail-r3-standard');
	host.event('opener','willDisappear');const cells=profileCells(host.root,switched.payload.profile);let back;
		records.push({profile:switched.payload.profile,cells:cells.length,archiveLoaded:true});
	// Drive the real archive's Back action; saved role alone must route Back.
	back=cells.find(cell=>cell.settings?.detailRole==='back'||cell.Settings?.detailRole==='back');assert.ok(back,'archive has no configurable Back tile');
	host.appear('back','reading',{detailRole:'back'});host.event('back','keyDown');host.event('back','keyUp');await until(()=>host.messages.filter(message=>message.event==='switchToProfile').length>=2);
	assert.equal(host.messages.filter(message=>message.event==='switchToProfile').at(-1).payload.profile,undefined);
	// The 1.8 legs: a "|" union, the opener's own page layout (detailGaps) and keys placed on the page limited by detailScope.
	// Each runs on a device no other leg touches and drives the real archive's cells, as the app does after switchToProfile.
	const READING='com.lawrensen.mac.reading',SLOT='com.lawrensen.mac.detail-slot',switches=()=>host.messages.filter(message=>message.event==='switchToProfile');
	const deliver=(event,action,context,device,settings,coord)=>{const [column,row]=coord.split(',').map(Number);host.send({event,action,context,device,payload:{settings,coordinates:{column,row},controller:'Keypad',isInMultiAction:false}});};
	const press=(action,context,device,settings,coord)=>{deliver('keyDown',action,context,device,settings,coord);deliver('keyUp',action,context,device,settings,coord);};
	const slotOf=(device,coord)=>`slot-${device}-${coord.replace(',','x')}`,surface=(event,device,list)=>{for(const cell of list)deliver(event,cell.uuid,slotOf(device,cell.coord),device,cell.settings,cell.coord);};
	const roleOf=(list,role)=>list.find(cell=>cell.settings.slot===role),indexOf=(list,index)=>list.find(cell=>cell.settings.slot==='reading'&&cell.settings.index===index);
	const labels=svg=>[...(svg??'').matchAll(/<text[^>]*>([^<]*)</g)].map(match=>match[1]),blank=svg=>typeof svg==='string'&&svg.length>0&&!svg.includes('<text');
	const frames=context=>host.messages.filter(message=>message.event==='setImage'&&message.context===context).length,writes=()=>host.messages.filter(message=>message.event==='setSettings'||message.event==='setGlobalSettings').length;
	// Waits for a state, then lets the assertion after it say what was there instead of a bare timeout.
	const settle=async(predicate,timeout=4000)=>{try{await until(predicate,timeout);}catch{/* The assertion that follows reports the state. */}};
	const open=async(context,device,opener,coord,profile)=>{deliver('willAppear',READING,context,device,opener,coord);await until(()=>typeof host.svg(context)==='string');const before=switches().length;press(READING,context,device,opener,coord);await until(()=>switches().length>before);assert.equal(switches().at(-1).device,device);assert.equal(switches().at(-1).payload.profile,profile);deliver('willDisappear',READING,context,device,opener,coord);};
	const leave=async(device,list)=>{const backCell=list.find(cell=>cell.settings.detailRole==='back'),before=switches().length;press(backCell.uuid,slotOf(device,backCell.coord),device,backCell.settings,backCell.coord);await until(()=>switches().length>before);assert.equal(switches().at(-1).device,device);assert.equal(switches().at(-1).payload.profile,undefined,'Back did not restore the previous profile');};
	const standard=profileCells(host.root,'profiles/detail-r3-standard'),plus=profileCells(host.root,'profiles/detail-r3-plus');
	// W1. "cycles | ram" names Battery cycles first, and the page still lists the provider's order: RAM total (Memory, an earlier
	// group) on slot 0, Battery cycles on slot 1, nothing on slot 2, under 1-2 / 2.
	const union={readingKey:temperature,pressBehavior:'open-details',detailMode:'filter',detailFilter:'cycles | ram',detailMirrorBack:false};
	await open('or-opener','dev-or',union,'2,1','profiles/detail-r3-standard');surface('willAppear','dev-or',standard);
	const orTitle=()=>labels(host.svg(slotOf('dev-or',roleOf(standard,'title').coord))),orSlot=index=>host.svg(slotOf('dev-or',indexOf(standard,index).coord));
	await settle(()=>orTitle().includes('1-2 / 2')&&labels(orSlot(1))[0]==='Battery cycles'&&blank(orSlot(2)));
	assert.ok(orTitle().includes('1-2 / 2'),'a | union title counts both patterns: '+orTitle().join(' '));
	assert.deepEqual([labels(orSlot(0))[0],labels(orSlot(1))[0],blank(orSlot(2))],['RAM total','Battery cycles',true],'a | union keeps the provider order, not the typed order');
	await leave('dev-or',standard);surface('willDisappear','dev-or',standard);
	// GP. The opener keeps (3,0) empty on page one of the Stream Deck + bundle (four reading slots). Page one holds three readings
	// around the space (1-3 / 6), the space draws the page's blank and its press does nothing, page two holds the next three with
	// no space (4-6 / 6) and ends in the same blank, and Previous lands back on page one.
	const gaps={readingKey:temperature,pressBehavior:'open-details',detailMode:'filter',detailFilter:'cpu usage | ram | storage | network',detailGaps:{plus:[[{column:3,row:0}]],standard:[[{column:2,row:0}]]}};
	await open('gap-opener','dev-gap',gaps,'0,0','profiles/detail-r3-plus');surface('willAppear','dev-gap',plus);
	const gapTitle=()=>labels(host.svg(slotOf('dev-gap',roleOf(plus,'title').coord))),gapPage=()=>[0,1,2,3].map(index=>host.svg(slotOf('dev-gap',indexOf(plus,index).coord))),firsts=list=>list.map(svg=>labels(svg)[0]??null);
	await settle(()=>gapTitle().includes('1-3 / 6')&&firsts(gapPage()).filter(Boolean).length===3);
	const page1=gapPage(),gapCell=indexOf(plus,1),gapContext=slotOf('dev-gap',gapCell.coord);
	assert.ok(gapTitle().includes('1-3 / 6'),'page one range: '+gapTitle().join(' '));assert.deepEqual(firsts(page1),['CPU usage',null,'RAM total','Storage read']);assert.ok(blank(page1[1]),'the kept-empty cell draws text');
	const gapFrames=frames(gapContext);press(SLOT,gapContext,'dev-gap',gapCell.settings,gapCell.coord);await sleep(700);
	assert.equal(frames(gapContext)-gapFrames,0,'a press on the kept-empty cell repainted it');assert.equal(host.svg(gapContext),page1[1]);
	const nextCell=roleOf(plus,'next'),previousCell=roleOf(plus,'previous');
	press(SLOT,slotOf('dev-gap',nextCell.coord),'dev-gap',nextCell.settings,nextCell.coord);await settle(()=>gapTitle().includes('4-6 / 6')&&blank(gapPage()[3]));
	const page2=gapPage();assert.ok(gapTitle().includes('4-6 / 6'),'page two range: '+gapTitle().join(' '));assert.deepEqual(firsts(page2),['Storage write','Network in','Network out',null]);
	assert.equal(page2[3],page1[1],'the kept-empty cell is not the same blank as a tile past the list end');
	press(SLOT,slotOf('dev-gap',previousCell.coord),'dev-gap',previousCell.settings,previousCell.coord);await settle(()=>gapTitle().includes('1-3 / 6'));
	assert.ok(gapTitle().includes('1-3 / 6'),'Previous did not land on page one');assert.equal(host.svg(gapContext),page1[1]);
	assert.equal(host.messages.filter(message=>message.event==='setSettings'&&(message.context==='gap-opener'||message.context.startsWith('slot-dev-gap'))).length,0,'the page layout wrote settings');
	await leave('dev-gap',plus);surface('willDisappear','dev-gap',plus);
	// SC. Keys placed by hand on the shared page take three slots: one limited to a source that is not this page's draws blank and
	// its press does nothing, one limited to this opener's source (Battery) is live and its press cycles as always, and an unscoped
	// one shows as before. Its panel learns the page's source and its scope by a question that writes nothing, and the read-only page
	// preview shows the kept-empty cell. Through the beat after Back the limited key stays blank.
	await open('sc-opener','dev-sc',{readingKey:temperature,pressBehavior:'open-details'},'2,1','profiles/detail-r3-standard');
	const placed=[{context:'sc-other',coord:'4,2',settings:{readingKey:temperature,detailScope:{sources:['Gone source']}}},{context:'sc-own',coord:'3,2',settings:{readingKey:temperature,detailScope:{sources:['Battery']}}},{context:'sc-plain',coord:'2,2',settings:{readingKey:temperature}}];
	const page=standard.filter(cell=>!placed.some(key=>key.coord===cell.coord));
	for(const key of placed)deliver('willAppear',READING,key.context,'dev-sc',key.settings,key.coord);
	surface('willAppear','dev-sc',page);await settle(()=>placed.every(key=>typeof host.svg(key.context)==='string')&&labels(host.svg('sc-own')).length>0);await sleep(300);
	assert.ok(blank(host.svg('sc-other')),'a key limited to another source draws on this page');assert.ok(labels(host.svg('sc-own')).length>0,'a key limited to this source is not live');assert.ok(labels(host.svg('sc-plain')).length>0,'an unscoped placed key is not shown');
	const scSwitches=switches().length,otherFrames=frames('sc-other');press(READING,'sc-other','dev-sc',placed[0].settings,placed[0].coord);await sleep(500);
	assert.equal(host.messages.filter(message=>message.event==='setSettings'&&message.context==='sc-other').length,0,'the limited key press wrote settings');assert.equal(frames('sc-other'),otherFrames,'the limited key press repainted');assert.ok(!host.messages.some(message=>message.event==='showAlert'&&message.context==='sc-other'));
	press(READING,'sc-own','dev-sc',placed[1].settings,placed[1].coord);await settle(()=>host.messages.some(message=>message.event==='setSettings'&&message.context==='sc-own'&&message.payload?.statMode==='min'));
	assert.ok(host.messages.some(message=>message.event==='setSettings'&&message.context==='sc-own'&&message.payload?.statMode==='min'),'the key limited to this source did not cycle');assert.equal(switches().length,scSwitches,'a placed key press switched profiles');
	const asked=host.messages.length,writesBeforePanel=writes();
	host.send({event:'propertyInspectorDidAppear',action:READING,context:'sc-other',device:'dev-sc'});host.send({event:'sendToPlugin',action:READING,context:'sc-other',device:'dev-sc',payload:{event:'getDetailScope'}});
	host.send({event:'sendToPlugin',action:READING,context:'sc-other',device:'dev-sc',payload:{event:'getDetailPreview',draft:{readingKey:temperature,detailMode:'filter',detailFilter:'*',detailGaps:{standard:[[{column:2,row:0}]]}},page:0}});
	await settle(()=>host.messages.slice(asked).some(message=>message.payload?.event==='detailPreview'));
	const answer=name=>host.messages.slice(asked).filter(message=>message.payload?.event===name).at(-1)?.payload,scope=answer('detailScope'),preview=answer('detailPreview');
	assert.deepEqual({onDetailPage:scope?.onDetailPage,opener:scope?.opener,sources:scope?.sources},{onDetailPage:true,opener:{id:'Battery',name:'Battery'},sources:[{id:'Gone source',name:'Gone source',state:'absent'}]},'the panel scope answer');
	assert.deepEqual({supported:preview?.supported,bundle:preview?.bundle,first:preview?.cells?.[0]},{supported:true,bundle:'standard',first:{column:2,row:0,kind:'gap'}},'the page preview answer');
	host.send({event:'propertyInspectorDidDisappear',action:READING,context:'sc-other',device:'dev-sc'});await sleep(200);assert.equal(writes(),writesBeforePanel,'the panel questions wrote settings');
	await leave('dev-sc',page);await sleep(200);assert.ok(blank(host.svg('sc-other')),'the limited key drew through the Back beat');
	for(const key of placed)deliver('willDisappear',READING,key.context,'dev-sc',key.settings,key.coord);surface('willDisappear','dev-sc',page);
	records.push({legs:['union','page layout','scoped keys'],devices:['dev-or','dev-gap','dev-sc']});
},{devices:[...DEFAULT_DEVICES,{id:'dev-or',type:0,size:{columns:5,rows:3},name:'Union keypad'},{id:'dev-gap',type:7,size:{columns:4,rows:2},name:'Layout plus'},{id:'dev-sc',type:0,size:{columns:5,rows:3},name:'Scope keypad'}]});
else throw new Error('Unknown e2e mode '+mode);
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify({mode,scope:'Mock Stream Deck host, built bundle and isolated fake addon',records},null,2)+'\n');console.log(JSON.stringify({mode,passed:true,runs:records.length}));
