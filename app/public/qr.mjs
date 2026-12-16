// Turns an address into a code to scan.
import qrcode from './vendor/qr.js';

export const qr = url => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ scalable: true, margin: 2 }); };
