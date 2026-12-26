// Record the real browser Watch component. Requires Playwright/Chromium and ffmpeg.
// Serve a fresh static site first. WATCH_PREVIEW_URL defaults to localhost:3019/watch/.
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const {mkdirSync,writeFileSync}=require('node:fs');const {join,resolve}=require('node:path');const {execFileSync}=require('node:child_process');
(async()=>{
 const out=resolve(__dirname,'../public/media'),work=process.env.WATCH_RECORD_DIR||resolve(__dirname,'../../work/watch-recording');mkdirSync(out,{recursive:true});mkdirSync(work,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,recordVideo:{dir:work,size:{width:1440,height:900}}}),p=await context.newPage(),errors=[];
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(`${process.env.WATCH_PREVIEW_URL||'http://localhost:3019/watch/'}?watch-film=1`);const w=p.getByRole('group',{name:'Recorded Apple Watch preview'});await w.locator('.w-distance b').waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(2200);
  await p.screenshot({path:join(work,'poster.png')});
  // A visible tap marker makes the recorded selection easy to follow.
  await p.addStyleTag({content:'.w-film-tap{position:fixed;z-index:100;width:28px;height:28px;border:2px solid var(--paper);background:var(--forest);opacity:0;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)}.w-film-tap.on{animation:film-tap .5s ease-out}@keyframes film-tap{0%{opacity:.7;scale:.7}100%{opacity:0;scale:1.8}}'});
  await p.evaluate(()=>{const d=document.createElement('div');d.className='w-film-tap';document.body.append(d);});
  const hold=ms=>p.waitForTimeout(ms),scene=name=>p.evaluate(name=>dispatchEvent(new CustomEvent('ff-watch-film',{detail:name})),name);
  const tap=async name=>{const b=w.getByRole('button',{name,exact:true});await b.scrollIntoViewIfNeeded();const box=await b.boundingBox();await p.evaluate(({x,y})=>{const d=document.querySelector('.w-film-tap');d.style.left=x+'px';d.style.top=y+'px';d.className='w-film-tap';void d.offsetWidth;d.classList.add('on');},{x:box.x+box.width/2,y:box.y+box.height/2});await b.click();};
  await hold(2200);await tap('Open hole overview');await hold(2200);await tap('Play');
  await scene('fairway');await hold(5000);
  await scene('green');await tap('Pace');await hold(4000);await tap('Play');await hold(1800);
  await scene('scoring');await tap('Score');await hold(2700);
  await tap('3');await hold(2700);await tap('Hit fairway');await hold(2700);await tap('Yes, on in regulation');await hold(2700);await tap('0 · None');await hold(2700);await tap('1 putt');await hold(2200);
  await w.locator('.w-body').evaluate(el=>el.scrollTo({top:el.scrollHeight,behavior:'smooth'}));await hold(1800);
  await scene('birdie');await tap('Save hole');await hold(3400);await hold(2000);
  await tap('More');await tap('Your card');await hold(3600);
  if(errors.length)throw Error(errors.join('\n'));
  await context.close();const raw=await p.video().path();
  execFileSync('ffmpeg',['-y','-ss','2','-i',raw,'-an','-vf','fps=30,scale=in_range=full:out_range=tv,format=yuv420p','-c:v','libx264','-preset','slow','-crf','18','-movflags','+faststart',join(out,'watch-hole-demo.mp4')],{stdio:'ignore'});
  execFileSync('ffmpeg',['-y','-i',join(work,'poster.png'),'-frames:v','1','-quality','88',join(out,'watch-hole-poster.webp')],{stdio:'ignore'});
  console.log(`Recorded ${join(out,'watch-hole-demo.mp4')}`);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
