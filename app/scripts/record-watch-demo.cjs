// Record the actual paired phone/watch components. Serve a fresh static build first.
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const {mkdirSync,writeFileSync}=require('node:fs');const {join,resolve}=require('node:path');const {execFileSync}=require('node:child_process');const assert=require('node:assert/strict');
(async()=>{
 const out=resolve(__dirname,'../public/media'),work=process.env.WATCH_RECORD_DIR||resolve(__dirname,'../../work/watch-recording');mkdirSync(out,{recursive:true});mkdirSync(work,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,recordVideo:{dir:work,size:{width:1440,height:900}}}),recordedAt=Date.now(),p=await context.newPage(),errors=[],cues=[];
  p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(`${process.env.WATCH_PREVIEW_URL||'http://localhost:3019/watch/'}?watch-film=1`,{waitUntil:'domcontentloaded'});const w=p.getByRole('group',{name:'Recorded Apple Watch preview'}),phone=p.locator('.w-film-phone');await w.locator('.w-distance b').waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(2600);
  const trimStart=(Date.now()-recordedAt)/1000;
  const cue=text=>cues.push({at:Math.max(0,(Date.now()-recordedAt)/1000-trimStart),text});
  const sync=async()=>{await p.waitForFunction(()=>{const q=s=>document.querySelector(s)?.textContent;return q('.w-film-phone .y-fmb .m b')&&q('.w-film-phone .y-fmb .m b')===q('.w-distance b')&&q('.w-film-phone .y-fmb .fb b')===q('.w-number-edges div b');});const data=await p.evaluate(()=>({phone:document.querySelector('.w-film-phone .y-fmb .m b')?.textContent,watch:document.querySelector('.w-distance b')?.textContent,front:document.querySelector('.w-film-phone .y-fmb .fb b')?.textContent,watchFront:document.querySelector('.w-number-edges div b')?.textContent}));assert.ok(data.phone);assert.equal(data.phone,data.watch);assert.equal(data.front,data.watchFront);console.log('Matched phone/watch',data);};
  await sync();await p.screenshot({path:join(work,'poster.png')});
  await p.addStyleTag({content:'.w-film-tap{position:fixed;z-index:100;width:26px;height:26px;border:2px solid var(--paper);background:var(--forest);opacity:0;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)}.w-film-tap.on{animation:film-tap .5s ease-out}@keyframes film-tap{0%{opacity:.7;scale:.7}100%{opacity:0;scale:1.8}}'});
  await p.evaluate(()=>{const d=document.createElement('div');d.className='w-film-tap';document.body.append(d);});
  const hold=ms=>p.waitForTimeout(ms),scene=name=>p.evaluate(name=>dispatchEvent(new CustomEvent('ff-watch-film',{detail:name})),name);
  const tap=async name=>{const button=w.getByRole('button',{name,exact:true});await button.scrollIntoViewIfNeeded();const box=await button.boundingBox();await p.evaluate(({x,y})=>{const d=document.querySelector('.w-film-tap');d.style.left=x+'px';d.style.top=y+'px';d.className='w-film-tap';void d.offsetWidth;d.classList.add('on');},{x:box.x+box.width/2,y:box.y+box.height/2});await button.click();};
  cue('One round on your iPhone and Apple Watch. Both show the same hole and yardages.');await hold(4400);
  cue('Plan your shot on the phone. The watch stays on the pin distance.');const pinDistance=await w.locator('.w-distance b').textContent();await scene('target');await phone.getByRole('button',{name:'Aim',exact:true}).click();const side=phone.locator('.hside');await side.waitFor();await hold(600);const box=await side.boundingBox();
  const dragTarget=async(a,b)=>{await p.mouse.move(box.x+box.width*a,box.y+box.height*.55);await p.mouse.down();for(let i=1;i<=14;i++){await p.mouse.move(box.x+box.width*(a+(b-a)*i/14),box.y+box.height*.55);await hold(60);}await p.mouse.up();await hold(600);const data=await p.evaluate(()=>({phone:document.querySelector('.w-film-phone .y-panel .y-big .on dd')?.textContent,watch:document.querySelector('.w-distance b')?.textContent}));assert.equal(data.watch,pinDistance);assert.notEqual(data.phone,data.watch);console.log('Phone target changes; Watch stays on pin',data);};
  await dragTarget(.34,.5);await hold(900);await dragTarget(.5,.68);await hold(1500);await phone.getByRole('button',{name:'Close details',exact:true}).click();await phone.getByRole('button',{name:'Tools',exact:true}).click();await hold(400);await phone.locator('.tl-go').filter({hasText:'Reset the target'}).click();await hold(500);await sync();
  cue('Move into the fairway. The phone and watch yardages update together.');await scene('fairway');await hold(4300);await sync();
  cue('Pace shows the estimated time left and the clock times you should finish between, with AM and PM.');await scene('green');await hold(1800);await sync();await tap('Pace');await hold(4800);await tap('Play');await hold(1500);
  cue('Finish the hole. Choose your score on the watch.');await scene('scoring');await tap('Score');await hold(2400);
  await tap('3');cue('Tap the side you missed. This tee shot finished left.');await hold(2400);await tap('Missed fairway left');cue('Record whether you hit the green in regulation.');await hold(2400);await tap('Yes, on in regulation');cue('Record your chips. This hole needed none.');await hold(2400);await tap('0 · None');cue('Record your putts. This hole finished with one putt.');await hold(2400);await tap('1 putt');cue('Review your score and hole details before saving.');await hold(2000);
  await w.locator('.w-body').evaluate(el=>el.scrollTo({top:el.scrollHeight,behavior:'smooth'}));await hold(1500);
  await scene('birdie');cue('Birdie! Your saved score also appears on the phone.');await tap('Save hole');await p.waitForFunction(()=>document.querySelector('.w-film-phone .y-do .main b')?.textContent==='3');await phone.getByRole('button',{name:'Card',exact:true}).click();await hold(3400);await tap('More');await tap('Your card');cue('The phone and watch card keep the same score, putts, chips, fairway and green result.');await hold(3300);
  // End on the same settled state as the opening, so the autoplay loop joins cleanly.
  cue('Ready for another round.');await scene('reset');await hold(3500);await sync();
  if(errors.length)throw Error(errors.join('\n'));
  await context.close();const raw=await p.video().path(),movie=join(out,'watch-round-tools.mp4');
  const loopAt=cues.at(-1).at, fade=0.8;
  // Dissolve directly from the saved card to the exact settled opening frame.
  const filter=`[0:v]fps=30,scale=in_range=full:out_range=tv,format=yuv420p,settb=AVTB[v];[1:v]fps=30,scale=1440:900:in_range=full:out_range=tv,format=yuv420p,settb=AVTB[p];[v][p]xfade=transition=fade:duration=${fade}:offset=${loopAt-fade},format=yuv420p[out]`;
  execFileSync('ffmpeg',['-y','-ss',String(trimStart),'-t',String(loopAt),'-i',raw,'-loop','1','-t','1.2','-i',join(work,'poster.png'),'-filter_complex',filter,'-map','[out]','-t',String(loopAt+0.4),'-an','-c:v','libx264','-preset','slow','-crf','18','-movflags','+faststart',movie],{stdio:'ignore'});
  cues.at(-1).at=loopAt-fade;
  execFileSync('ffmpeg',['-y','-i',join(work,'poster.png'),'-frames:v','1','-quality','88',join(out,'watch-round-tools-poster.webp')],{stdio:'ignore'});
  const duration=+execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',movie],{encoding:'utf8'}).trim();
  const stamp=s=>{const ms=Math.round(s*1000);return `${String(Math.floor(ms/60000)).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;};
  cues[0].at=0;writeFileSync(join(out,'watch-round-tools.vtt'),'WEBVTT\n\n'+cues.map((c,i)=>`${stamp(c.at)} --> ${stamp(Math.min(duration,cues[i+1]?.at??duration))}\n${c.text}\n`).join('\n'));
  console.log(`Recorded ${movie} (${duration}s)`);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
