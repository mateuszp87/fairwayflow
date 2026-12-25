// First open: play straight away with nothing to set up, or sign in to keep rounds on any phone.
// Asked once. A golfer who came from the sign at a course never sees it: they go straight to their tee time.
import { html, useState } from './vendor/preact.js';
import { Sheet } from './ui.mjs';
import { SignIn, useAccount, canSignIn } from './friends.mjs';
import * as R from './round.mjs';

const KEY = 'ff-start';
export const chosen = () => !!R.read(KEY, null);

export function Welcome() {
  const s = useAccount(), [gone, setGone] = useState(chosen()), [signing, setSigning] = useState(false);
  if (gone || s.session || !canSignIn(s.cfg)) return null;
  const pick = how => { R.write(KEY, how); setGone(true); };
  if (signing) return html`<${SignIn} onClose=${ok => { setSigning(false); if (ok) pick('account'); }}/>`;
  return html`<${Sheet} title="Playing golf today?" onClose=${() => pick('guest')}><div class="wl">
    <p class="wl-lead">Yardages and your score anywhere. At courses that use Fairway Flow, your wait and when you'll finish too.</p>
    <button class="main a-big" onClick=${() => pick('guest')}>Just play today</button>
    <button class="quiet a-big" onClick=${() => setSigning(true)}>Sign in</button>
    <p class="wl-small">No account needed. You can sign in after your round to keep it.</p>
  </div></${Sheet}>`;
}

// After a round, for golfers without an account: the moment signing in is worth it.
export function KeepRound() {
  const s = useAccount(), [signing, setSigning] = useState(false), [done, setDone] = useState(false);
  if (s.session || done || !canSignIn(s.cfg)) return null;
  return html`<div class="wl-keep"><span><b>Keep this round</b>It's saved on this phone. Sign in to back it up and see it on any phone.</span><button class="quiet" onClick=${() => setSigning(true)}>Sign in</button>${signing && html`<${SignIn} onClose=${ok => { setSigning(false); if (ok) { R.write(KEY, 'account'); setDone(true); } }}/>`}</div>`;
}
