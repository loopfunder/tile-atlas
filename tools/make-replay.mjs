// Optional media export, separate from the site, registry and checks.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function renderFrames(page, output) {
  const scrub = page.locator('#scrub');
  await page.waitForFunction(() => document.querySelector('#replay-panel')?.dataset.ready === 'true');
  const total = Number(await scrub.getAttribute('max'));
  const fps = 16;
  const frames = Math.max(1,Math.min(fps*40,total*fps/4));
  const plate = page.locator('.plate');
  await mkdir(output,{recursive:true});
  const temp = await mkdtemp(join(output,'.atlas-'));
  const encoder = spawn('ffmpeg',['-hide_banner','-loglevel','error','-f','image2pipe',
    '-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2',
    '-c:v','libvpx-vp9','-pix_fmt','yuv420p',join(temp,'replay.webm')],{stdio:['pipe','ignore','inherit']});
  const finished = once(encoder,'close');
  finished.catch(()=>{});
  encoder.stdin.on('error',()=>{});
  const write = bytes => new Promise((done,fail)=>encoder.stdin.write(bytes,error=>error?fail(error):done()));
  try {
    let prior = -1, shot;
    for (let i=0;i<=frames;i++) {
      const step = Math.floor(total*i/frames);
      if (prior !== step) {
        await scrub.evaluate((input,value)=>{
          input.value = value;
          input.dispatchEvent(new Event('input',{bubbles:true}));
        },step);
        shot = await plate.screenshot({type:'jpeg',quality:90});
        prior = step;
      }
      await write(shot);
    }
    for (let i=0;i<fps;i++) await write(shot);
    encoder.stdin.end();
    if ((await finished)[0] !== 0) throw Error('Replay encoding failed');
    await plate.screenshot({path:join(temp,'replay.jpg'),quality:90});
    for (const name of ['replay.jpg','replay.webm']) await rename(join(temp,name),join(output,name));
  } finally {
    encoder.stdin.destroy();
    if (encoder.exitCode === null) encoder.kill();
    await rm(temp,{recursive:true,force:true});
  }
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('node tools/make-replay.mjs [served atlas URL] [output directory]');
    return;
  }
  const { chromium } = createRequire(import.meta.url)(process.env.REPLAY_PLAYWRIGHT || 'playwright-core');
  const url = new URL(process.argv[2] || 'http://127.0.0.1:8080/');
  url.searchParams.set('replay','1');
  const browser = await chromium.launch({headless:true,
    args:process.env.REPLAY_SINGLE_PROCESS === '1' ? ['--single-process','--disable-gpu'] : []});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await renderFrames(page,resolve(process.argv[3] || 'shots'));
  } finally { await browser.close(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
