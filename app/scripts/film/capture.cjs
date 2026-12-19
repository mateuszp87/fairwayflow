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
 const work=fs.mkdtempSync(path.join(directory,'capture-')),browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:work,size:{width:1440,height:900}}}),page=await context.newPage(),errors=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/studio.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!window.film);await page.waitForTimeout(8000);
  await page.screenshot({path:path.join(work,'course.png')});const result=await page.evaluate(()=>window.film.play());await page.screenshot({path:path.join(work,'golfer.png')});const raw=await page.video().path();await context.close();
  if(errors.length)throw Error(errors.join('\n'));
  const duration=Math.min(22,result.duration),total=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',raw]).toString()),start=Math.max(0,total-result.duration-.35),out=path.resolve(__dirname,'../../public/film/course-to-golfer.mp4');
  execFileSync('ffmpeg',['-y','-ss',String(start),'-i',raw,'-t',String(duration),'-vf',`fade=t=in:st=0:d=0.35:color=0xf6f5f0,fade=t=out:st=${duration-.65}:d=.65:color=0xf6f5f0`,'-c:v','libx264','-crf','19','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart','-an',out],{stdio:'ignore'});
  execFileSync('ffmpeg',['-y','-ss','1','-i',out,'-frames:v','1','-q:v','82',out.replace('.mp4','.webp')],{stdio:'ignore'});
  console.log({out,duration,hole:result.hole,reviewFrames:work});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
