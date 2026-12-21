// Usage: node app/scripts/film/capture.cjs <built-site-folder> <local-base-url>
// Requires Playwright, Chromium and ffmpeg/ffprobe. No production credentials.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const directory=path.resolve(process.argv[2]||''),base=process.argv[3];if(!base||!fs.existsSync(path.join(directory,'index.html')))throw Error('Provide a built site folder and its localhost URL.');
 if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))throw Error('Capture uses a localhost server.');
 const version=fs.readFileSync(path.join(directory,'index.html'),'utf8').match(/app\.css\?v=(\w+)/)[1];
 fs.copyFileSync(path.join(__dirname,'studio.html'),path.join(directory,'studio.html'));
 fs.writeFileSync(path.join(directory,'studio.mjs'),fs.readFileSync(path.join(__dirname,'studio.mjs'),'utf8').replace(/from '(\/[^']+)'/g,(_,url)=>`from '${url}?v=${version}'`));
 const mapPath=path.join(directory,'map.mjs');let mapCode=fs.readFileSync(mapPath,'utf8');
 if(!mapCode.includes('CAPTURE_CAMERA_BRIDGE')){
  const bridge='const S = st.current, P = live.current;';
  if(!mapCode.includes(bridge))throw Error('Map renderer capture seam changed');
  mapCode=mapCode.replace(bridge,bridge+` /* CAPTURE_CAMERA_BRIDGE */ if(globalThis.__filmMaps&&box.current){const id=box.current.closest('[data-film-camera]')?.dataset.filmCamera;if(id)globalThis.__filmMaps[id]={state:S,props:P,element:box.current};if(globalThis.__filmMaps.freeze&&id!=='moving')return;}`);
  mapCode=mapCode.replace("state === 'on' && !P.map.making && !P.hole", "state === 'on' && !P.map.making && (!P.hole || (globalThis.__filmMaps?.movingState===S && globalThis.__filmMaps.mask<1))");
  mapCode=mapCode.replace('c.globalAlpha = 0.42;', 'c.globalAlpha = 0.42*(globalThis.__filmMaps?.movingState===S?1-globalThis.__filmMaps.mask:1);');
  mapCode=mapCode.replace("c.globalAlpha = S.sky && state !== 'off' ? 0.66 : 0.62;", "c.globalAlpha = (S.sky && state !== 'off' ? 0.66 : 0.62)*(globalThis.__filmMaps?.movingState===S?globalThis.__filmMaps.mask:1);");
  mapCode=mapCode.replace("    const c = over.current.getContext('2d'), lit", "    if(globalThis.__filmMaps?.movingState===S)return;\n    const c = over.current.getContext('2d'), lit");
  fs.writeFileSync(mapPath,mapCode);
 }
 const work=fs.mkdtempSync(path.join(directory,'capture-')),frames=path.join(work,'frames');fs.mkdirSync(frames);
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2}),page=await context.newPage(),errors=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/studio.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.film);await page.waitForTimeout(8000);
  const cdp=await context.newCDPSession(page),settings=await page.evaluate(()=>window.film.prepare()),count=Math.round(settings.duration*settings.fps);
  for(let i=0;i<count;i++){
   await page.evaluate(t=>window.film.seek(t),i/settings.fps);
   const shot=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,optimizeForSpeed:true});fs.writeFileSync(path.join(frames,String(i).padStart(5,'0')+'.png'),Buffer.from(shot.data,'base64'));
   if(i%60===0)console.log(`Frame ${i}/${count}`);
  }
  const result=await page.evaluate(()=>window.film.finish());fs.writeFileSync(path.join(work,'metrics.json'),JSON.stringify(result));
  fs.copyFileSync(path.join(frames,'00030.png'),path.join(work,'course.png'));fs.copyFileSync(path.join(frames,String(count-1).padStart(5,'0')+'.png'),path.join(work,'golfer.png'));
  await context.close();if(errors.length)throw Error(errors.join('\n'));
  const duration=settings.duration,out=path.resolve(__dirname,'../../public/film/course-to-golfer.mp4'),encoded=path.join(work,'course-to-golfer.mp4');
  // Lossless 2x browser frames go through one high-quality H.264 encode, not a lossy screen recording.
  execFileSync('ffmpeg',['-y','-framerate',String(settings.fps),'-i',path.join(frames,'%05d.png'),'-vf',`scale=2560:1600:flags=lanczos:out_color_matrix=bt709,fade=t=in:st=0:d=0.35:color=0xf6f5f0,fade=t=out:st=${duration-.65}:d=0.65:color=0xf6f5f0`,'-c:v','libx264','-crf','16','-preset','medium','-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart','-an',encoded],{stdio:['ignore','ignore','pipe']});
  execFileSync('ffmpeg',['-y','-ss','1','-i',encoded,'-frames:v','1','-q:v','90',encoded.replace('.mp4','.webp')],{stdio:['ignore','ignore','pipe']});
  fs.copyFileSync(encoded,out);fs.copyFileSync(encoded.replace('.mp4','.webp'),out.replace('.mp4','.webp'));
  if(process.env.FILM_KEEP_FRAMES!=='1')fs.rmSync(frames,{recursive:true});
  console.log({out,duration,hole:result.hole,registrationError:result.registrationError,reviewFrames:work});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
