// First open, once: play straight away or sign in, then the two things the phone will ask for, each with its reason first.
// A golfer who came from the sign at a course never sees this: they go straight to their tee time and are asked there.
import { html, useState } from './vendor/preact.js';
import { icon } from './icons.mjs';
const Icon = ({ name }) => html`<span class="ic" dangerouslySetInnerHTML=${{ __html: icon(name) }}/>`;
import { saved } from './ui.mjs';
import { SignIn, useAccount, canSignIn } from './friends.mjs';
import * as R from './round.mjs';

const KEY = 'ff-start';
export const chosen = () => !!R.read(KEY, null);
const native = () => !!globalThis.FF_NATIVE;
// Alerts can be asked for in the app, and in browsers that have them. Safari on iPhone does not, outside the app.
const canAlert = () => native() || ('Notification' in globalThis && Notification.permission === 'default');
const photo = new URL('photos/real/golden.webp', import.meta.url).href, logo = new URL('logo.png', import.meta.url).href;

export function Welcome() {
  const s = useAccount(), [step, setStep] = useState(chosen() ? null : 'hello'), [busy, setBusy] = useState(false);
  if (!step) return null;
  const done = how => { R.write(KEY, how || R.read(KEY, null) || 'guest'); setStep(null); dispatchEvent(new Event('ff-welcomed')); };
  const after = how => { R.write(KEY, how); if (saved.get('ff-location') !== 'on') setStep('where'); else if (canAlert()) setStep('alerts'); else done(how); };
  const locate = () => { setBusy(true); const next = () => { setBusy(false); if (canAlert()) setStep('alerts'); else done(); }; if (!navigator.geolocation) return next(); navigator.geolocation.getCurrentPosition(() => { saved.set('ff-location', 'on'); next(); }, () => { saved.set('ff-location', 'off'); next(); }, { timeout: 15000, maximumAge: 600000 }); };
  const alerts = async () => { setBusy(true); try { if (native()) await globalThis.FF_NATIVE.pushToken?.(); else await Notification.requestPermission(); } catch { /* they can turn alerts on later in Settings */ } setBusy(false); done(); };
  if (step === 'hello') return html`<div class="ob ob-hello" role="dialog" aria-modal="true" aria-label="Welcome to Fairway Flow">
    <div class="ob-photo" style=${`background-image:url(${photo})`}></div>
    <div class="ob-sheet"><img class="ob-logo" src=${logo} alt="Fairway Flow" width="96" height="56"/>
      <h1>Yardages, your score, and when you’ll finish</h1>
      <p>At courses that use Fairway Flow you also see the wait ahead and get the course’s alerts.</p>
      <button class="main a-big" onClick=${() => after('guest')}>Just play today</button>
      ${canSignIn(s.cfg) && !s.session ? html`<button class="quiet a-big" onClick=${() => setStep('signin')}>Sign in</button>` : ''}
      <p class="ob-small">No account needed. Sign in any time to keep your rounds on any phone.</p></div></div>`;
  if (step === 'signin') return html`<div class="ob ob-hello"><div class="ob-photo" style=${`background-image:url(${photo})`}></div><${SignIn} onClose=${ok => (ok ? after('account') : setStep('hello'))}/></div>`;
  const ask = (pic, tone, title, body, yes, onYes) => html`<div class="ob ob-ask" role="dialog" aria-modal="true" aria-label=${title}>
    <div class="ob-ask-in"><i class=${`ob-tile ${tone}`}><${Icon} name=${pic}/></i><h1>${title}</h1>${body}
      <div class="ob-do"><button class="main a-big" disabled=${busy} onClick=${onYes}>${busy ? 'One moment…' : yes}</button><button class="plain" onClick=${() => (step === 'where' && canAlert() ? setStep('alerts') : done())}>Not now</button></div></div></div>`;
  if (step === 'where') return ask('map-pin', 'sage', 'Turn on location', html`<ul class="ob-why"><li><b>Yardages</b>From exactly where you stand to the green.</li><li><b>Your wait</b>At courses that use Fairway Flow, your group shows on the course map by its tee time.</li><li><b>It stops by itself</b>When you finish or leave the course. Your phone will ask next: choose Allow While Using App.</li></ul>`, 'Turn on location', locate);
  if (step === 'alerts') return ask('bell', 'sky', 'Get the course’s alerts', html`<ul class="ob-why"><li><b>Weather and safety</b>Lightning warnings from the course, even with your phone in your pocket.</li><li><b>Only what matters</b>Your tee time, food that’s ready, the odd note from staff. You can mute everything but weather.</li></ul>`, 'Turn on alerts', alerts);
  return null;
}

// After a round, for golfers without an account: the moment signing in is worth it.
export function KeepRound() {
  const s = useAccount(), [signing, setSigning] = useState(false), [done, setDone] = useState(false);
  if (s.session || done || !canSignIn(s.cfg)) return null;
  return html`<div class="wl-keep"><span><b>Keep this round</b>It's saved on this phone. Sign in to back it up and see it on any phone.</span><button class="quiet" onClick=${() => setSigning(true)}>Sign in</button>${signing && html`<${SignIn} onClose=${ok => { setSigning(false); if (ok) { R.write(KEY, 'account'); setDone(true); } }}/>`}</div>`;
}
