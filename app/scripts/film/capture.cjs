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
 const work=fs.mkdtempSync(path.join(directory,'capture-')),browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:work,size:{width:1440,height:900}}}),page=await context.newPage(),errors=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/studio.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.film);await page.waitForTimeout(8000);
  await page.screenshot({path:path.join(work,'course.png')});const result=await page.evaluate(()=>window.film.play());await page.screenshot({path:path.join(work,'golfer.png')});const raw=await page.video().path();fs.writeFileSync(path.join(work,'metrics.json'),JSON.stringify({...result,raw}));await context.close();
  if(errors.length)throw Error(errors.join('\n'));
  const tr=result.transition,duration=result.duration-(tr.end-tr.start)*(1-1/tr.rate),total=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',raw]).toString()),start=Math.max(0,total-result.duration-.35),out=path.resolve(__dirname,'../../public/film/course-to-golfer.mp4'),encoded=path.join(work,'course-to-golfer.mp4');
  const filter=`[0:v]split=3[x][y][z];[x]trim=end=${tr.start},setpts=PTS-STARTPTS[a];[y]trim=start=${tr.start}:end=${tr.end},setpts=(PTS-STARTPTS)/${tr.rate}[b];[z]trim=start=${tr.end}:end=${result.duration},setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,fps=25,fade=t=in:st=0:d=0.35:color=0xf6f5f0,fade=t=out:st=${duration-.65}:d=0.65:color=0xf6f5f0[film]`;
  execFileSync('ffmpeg',['-y','-ss',String(start),'-i',raw,'-t',String(duration),'-filter_complex',filter,'-map','[film]','-c:v','libx264','-crf','19','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart','-an',encoded],{stdio:['ignore','ignore','pipe']});
  execFileSync('ffmpeg',['-y','-ss','1','-i',encoded,'-frames:v','1','-q:v','82',encoded.replace('.mp4','.webp')],{stdio:['ignore','ignore','pipe']});
  fs.copyFileSync(encoded,out);fs.copyFileSync(encoded.replace('.mp4','.webp'),out.replace('.mp4','.webp'));
  console.log({out,duration,hole:result.hole,reviewFrames:work});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
