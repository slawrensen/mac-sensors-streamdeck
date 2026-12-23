// One suite:full step with a limit of its own: a hung step is named and ended before the CI job limit discards every log.
import {spawn} from 'node:child_process';
// The slowest ten-step suite seen on a hosted Intel runner took 11.5 minutes in all, so no single step comes near this.
export const JOB_LIMIT_MS=15*60_000;
const KILL_GRACE_MS=5000;
/** Ends only the child it started; the suite's process sweep reports anything that child left behind. */
export async function runJob(job,{limitMs=JOB_LIMIT_MS,env=process.env,onStart=()=>{},log=console.log}={}) {
	const at=Date.now();log(`suite: ${new Date(at).toISOString()} ${job.mode} started`);
	const child=spawn(process.execPath,job.args,{stdio:'inherit',env});onStart();
	let timedOut=false,force;
	const limit=setTimeout(()=>{timedOut=true;child.kill('SIGTERM');force=setTimeout(()=>child.kill('SIGKILL'),KILL_GRACE_MS);},limitMs);
	try {
		const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
		const result={mode:job.mode,passed:status===0&&!timedOut,elapsedMs:Date.now()-at,...(timedOut?{timedOut}:{})};
		log(`suite: ${new Date().toISOString()} ${job.mode} ${timedOut?`ended after its ${limitMs/1000} s limit`:result.passed?'passed':'failed'} (${(result.elapsedMs/1000).toFixed(1)} s)`);
		return result;
	}finally{clearTimeout(limit);clearTimeout(force);}
}
