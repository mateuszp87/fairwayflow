// The captured product film loads only near the viewport. User pause always wins.
export function startProductFilm(video){
 const button=video.parentElement.querySelector('[data-product-play]'),preference=matchMedia('(prefers-reduced-motion: reduce)');let visible=false,manualPause=false,requested=false;
 const label=()=>{const playing=!video.paused;button.textContent=playing?'Pause film':'Play film';button.setAttribute('aria-label',playing?'Pause the product film':'Play the product film');};
 const load=()=>{if(!video.getAttribute('src')){const source=new URL('film/course-to-golfer.mp4',import.meta.url);source.search=new URL(import.meta.url).search;video.src=source.href;}};
 const play=()=>{load();video.play().catch(()=>{requested=false;label();});};
 button.addEventListener('click',()=>{if(video.paused){manualPause=false;requested=true;play();}else{manualPause=true;requested=false;video.pause();}});
 video.addEventListener('play',label);video.addEventListener('pause',label);video.addEventListener('error',()=>{button.textContent='Retry film';button.setAttribute('aria-label','Retry the product film');video.removeAttribute('src');});
 const full=video.closest('.product-story').querySelector('[data-product-fullscreen]');full.disabled=true;video.addEventListener('loadedmetadata',()=>{full.disabled=false;});full.addEventListener('click',()=>{try{if(video.webkitEnterFullscreen)video.webkitEnterFullscreen();else video.requestFullscreen?.().catch(()=>{});}catch{/* Keep inline playback available when native fullscreen is unavailable. */}});
 const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(!visible)video.pause();else if(!manualPause&&(requested||(!preference.matches&&!navigator.connection?.saveData)))play();},{threshold:.25,rootMargin:'0px'});observer.observe(video);
 const calm=()=>{if(preference.matches){requested=false;video.pause();}else if(visible&&!manualPause&&!navigator.connection?.saveData)play();};preference.addEventListener('change',calm);
 addEventListener('pagehide',()=>video.pause());document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause();else if(visible&&!manualPause&&(requested||(!preference.matches&&!navigator.connection?.saveData)))play();});label();
}
