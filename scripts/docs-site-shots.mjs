// Published-page browser evidence; independent of the plugin's e2e harness.
// Full-page and first-view screenshots at a desktop and a phone width (more with
// DOCS_SHOTS_VIEWPORTS=360x800,768x1024,1440x900,2560x1440), with a manifest of
// URL, document status, viewport, browser version, page size, broken images,
// script errors and failed same-site requests. Lazy images are painted before
// capture. Exit 1 when any page has a problem. A missing route must answer 404
// with the site's own not-found page. A page that does not finish loading, or
// fonts or images that do not settle within 15 s, stop the run with an error;
// so do a watchdog (20 s a capture, at least 300 s) and an interrupt, each
// stopping only the browser this run launched.
import fs from 'node:fs';
import path from 'node:path';
import {launch} from './lib/cdp.mjs';
const [output,root,commit='unknown',...selected]=process.argv.slice(2);
if(!output||!/^https?:\/\//.test(root??''))throw new Error('Usage: docs-site-shots <output directory> <site URL> <commit> [pages]');
const base=root.endsWith('/')?root:root+'/',NOT_FOUND='this-page-does-not-exist.html';
const pages=selected.length?selected:['','installation.html','getting-started.html','sensor-reading.html','sensor-details.html','sensor-dial.html','strip-display.html','dial-controls.html','themes.html','thresholds.html','thresholds-alerts.html','data-sources.html','status-screens.html','hardware.html','faq.html','troubleshooting.html','whats-new-1.0.1.html','whats-new-1.0.2.html','whats-new-1.2.html','changelog.html',NOT_FOUND];
const viewports=process.env.DOCS_SHOTS_VIEWPORTS?process.env.DOCS_SHOTS_VIEWPORTS.split(',').map(item=>{const match=/^(\d{3,4})x(\d{3,4})$/.exec(item.trim());if(!match||Number(match[1])<320||Number(match[2])<300)throw new Error('DOCS_SHOTS_VIEWPORTS must be a comma-separated list such as 360x800,768x1024,1440x900,2560x1440');return{name:`${match[1]}x${match[2]}`,width:Number(match[1]),height:Number(match[2])};}):[{name:'desktop',width:1280,height:900},{name:'phone',width:390,height:844}];
const SETTLE_MS=15000,POLL_MS=250,WATCHDOG_MS=Math.max(300000,pages.length*viewports.length*20000);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
fs.mkdirSync(output,{recursive:true});const results=[];let browser=null,interrupted=null,errors=[],requests=[],documentStatus,current="",stopping=false;
/** A stalled browser call or an interrupt must not leave this run's browser behind; close() stops only the process launch() spawned. */
const stop=async code=>{if(stopping)return;stopping=true;try{await browser?.close();}finally{process.exit(code);}};
// An interrupt during launch waits for the browser handle, so even that browser is stopped.
const onSignal=signal=>{const code=signal==='SIGINT'?130:143;if(browser)void stop(code);else interrupted=code;};process.on('SIGINT',onSignal);process.on('SIGTERM',onSignal);
browser=await launch();if(interrupted!==null)await stop(interrupted);
const watchdog=setTimeout(()=>{console.error(`[docs-shots] watchdog: ${WATCHDOG_MS/1000} s elapsed, aborting`);void stop(2);},WATCHDOG_MS);watchdog.unref();
browser.on('Runtime.exceptionThrown',event=>errors.push(event.exceptionDetails?.exception?.description??event.exceptionDetails?.text??'page exception'));
browser.on('Runtime.consoleAPICalled',event=>{if(event.type==='error')errors.push(String(event.args?.[0]?.value??'console.error'));});
browser.on('Network.loadingFailed',event=>{if(!event.canceled)requests.push(event.errorText);});
// Only the site's own path counts: the automatic /favicon.ico probe at the domain root belongs to the umbrella site.
browser.on('Network.responseReceived',event=>{const response=event.response;if(event.type==='Document')documentStatus=response.status;const expected=current===NOT_FOUND&&response.status===404&&event.type==='Document';if(response.status>=400&&String(response.url).startsWith(base)&&!expected)requests.push(`${response.status} ${response.url}`);});
let version;
try{
 await browser.send('Network.enable');version=(await browser.send('Browser.getVersion')).product;
 for(const viewport of viewports){
  await browser.viewport(viewport.width,viewport.height,1);
  for(const page of pages){
   errors=[];requests=[];documentStatus=null;current=page;const url=new URL(page,base).href;await browser.goto(url);
   // goto stops waiting after 10 s without failing; a capture needs the finished document at this URL, not an error page or a half-loaded one.
   // A context torn down by a late navigation reads as not ready yet.
   for(let waited=0;!(await browser.evaluate(`document.readyState==='complete'&&location.href===${JSON.stringify(url)}`).catch(()=>false));waited+=POLL_MS){if(waited>=SETTLE_MS)throw new Error('Page did not finish loading: '+url);await sleep(POLL_MS);}
   await browser.evaluate(`Promise.race([document.fonts.ready.then(()=>true),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Fonts did not settle')),${SETTLE_MS}))])`);
   // A loaded lazy image can still be absent from an offscreen paint: visit each one for two frames.
   await browser.evaluate(`(async()=>{const painted=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const images=[...document.images];for(const image of images)image.loading='eager';await Promise.race([Promise.all(images.map(image=>image.decode().catch(()=>null))),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Images did not settle')),${SETTLE_MS}))]);for(const image of images){image.scrollIntoView({block:'center',behavior:'instant'});await painted();}window.scrollTo({top:0,left:0,behavior:'instant'});await painted();})()`);
   const metrics=await browser.evaluate(`({title:document.title,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,height:document.documentElement.scrollHeight,brokenImages:[...document.images].filter(image=>!image.complete||image.naturalWidth===0).map(image=>image.getAttribute('src')),main:!!document.querySelector('.main-content')})`);
   const file=`${viewport.name}-${page===NOT_FOUND?'not-found':page.replace(/\.html$/,'')||'home'}.png`;fs.writeFileSync(path.join(output,file),await browser.screenshot({full:true}));
   const viewportFile=file.replace(/\.png$/,'-viewport.png');fs.writeFileSync(path.join(output,viewportFile),await browser.screenshot({full:false}));
   const statusOk=page===NOT_FOUND?documentStatus===404&&/^Page not found/.test(metrics.title):documentStatus===200;
   results.push({url,file,viewportFile,viewport,commit,browser:version,at:new Date().toISOString(),documentStatus,statusOk,...metrics,errors:[...errors],failedRequests:[...requests]});console.log(file+': '+JSON.stringify({documentStatus,...metrics}));
  }
 }
}finally{clearTimeout(watchdog);process.off('SIGINT',onSignal);process.off('SIGTERM',onSignal);if(!stopping)await browser.close();}
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({scope:'Actual published docs in Chromium',browser:version,results},null,2)+'\n');
const failed=results.filter(row=>!row.statusOk||row.overflow>0||row.brokenImages.length||row.errors.length||row.failedRequests.length||!row.main);
for(const row of failed)console.error('FAIL '+row.file+': '+JSON.stringify({documentStatus:row.documentStatus,overflow:row.overflow,brokenImages:row.brokenImages,errors:row.errors,failedRequests:row.failedRequests}));
if(failed.length)process.exitCode=1;else console.log(`DOCS SHOTS: ${results.length} captures clean`);
