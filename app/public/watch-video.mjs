// Silent hero playback follows visibility, while a visitor's manual pause stays paused.
export function mountWatchVideo(video, { media = matchMedia('(prefers-reduced-motion: reduce)'), page = document, Observer = globalThis.IntersectionObserver } = {}) {
 let visible = !Observer, userPaused = false, managedPause = false, disposed = false;
 video.muted = video.defaultMuted = video.loop = true;
 const pause = () => { if (!video.paused) { managedPause = true; video.pause(); } };
 const update = () => {
  video.autoplay = !media.matches;
  if (visible && !page.hidden && !media.matches && !userPaused) {
   if (video.paused) video.play().catch(() => {}); // Native controls remain available if autoplay is blocked.
  } else pause();
 };
 const onPause = () => { if (managedPause) managedPause = false; else if (visible && !page.hidden) userPaused = true; };
 const onPlay = () => { userPaused = false; managedPause = false; if (!visible || page.hidden) pause(); };
 const changed = () => { if (!disposed) update(); };
 video.addEventListener('pause',onPause);video.addEventListener('play',onPlay);
 media.addEventListener('change',changed);page.addEventListener('visibilitychange',changed);
 const observer = Observer ? new Observer(entries => { visible = entries[0].isIntersecting; changed(); },{threshold:0.12}) : null;
 observer?.observe(video);update();
 return () => { disposed = true;observer?.disconnect();media.removeEventListener('change',changed);page.removeEventListener('visibilitychange',changed);video.removeEventListener('pause',onPause);video.removeEventListener('play',onPlay);pause(); };
}
