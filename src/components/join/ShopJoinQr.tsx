/**
 * The shop's "khata kholo" QR code and NFC tag. A customer scans it (or taps the NFC sticker), fills
 * their name and number, and the request lands with the shop. The owner only types the amount.
 */
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Printer, Download, RefreshCw, Nfc, Copy, Share2, Bell } from 'lucide-react';
import type { ShopProfile } from '../../types';
import { makeStatementToken, newStatementKey } from '../../lib/statement';
import { useL } from '../../lib/i18n';
import { askNotificationPermission } from '../../hooks/useJoins';
import { createWhatsAppShareUrl } from '../../lib/reminders';

export function joinUrl(origin: string, shopId: string, key: string) {
  return `${origin.replace(/\/$/, '')}/j/${makeStatementToken(shopId, 'join', key)}`;
}

type NdefWriter = { write: (msg: { records: Array<{ recordType: string; data: string }> }) => Promise<void> };

export const ShopJoinQr: React.FC<{
  profile: ShopProfile;
  mode: 'shop' | 'demo';
  onUpdateProfile: (p: ShopProfile) => void;
  onClose: () => void;
}> = ({ profile, mode, onUpdateProfile, onClose }) => {
  const L = useL();
  const [qr, setQr] = useState('');
  const [nfcMsg, setNfcMsg] = useState<string | null>(null);
  const [notif, setNotif] = useState<string>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const key = profile.join_key;
  const url = key ? joinUrl(window.location.origin, profile.id, key) : '';
  const nfcOk = typeof window !== 'undefined' && 'NDEFReader' in window;

  useEffect(() => {
    if (mode === 'shop' && !key) onUpdateProfile({ ...profile, join_key: newStatementKey() });
  }, [mode, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!url) return setQr('');
    QRCode.toDataURL(url, { width: 520, margin: 2, color: { dark: '#0B3D2E', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(''));
  }, [url]);

  const renew = () => {
    if (!confirm(L('Naya QR banayein? Purane chhape hue QR aur NFC band ho jayenge.', 'Make a new QR? Old printed QR codes and NFC tags will stop working.', 'नया QR बनाएँ? पुराने QR बंद हो जाएँगे।'))) return;
    onUpdateProfile({ ...profile, join_key: newStatementKey() });
  };

  const writeNfc = async () => {
    setNfcMsg(L('NFC sticker ko phone ke peeche lagayein...', 'Hold the NFC sticker to the back of the phone...', 'NFC स्टिकर फ़ोन के पीछे लगाएँ...'));
    try {
      const Reader = (window as unknown as { NDEFReader: new () => NdefWriter }).NDEFReader;
      await new Reader().write({ records: [{ recordType: 'url', data: url }] });
      setNfcMsg(L('✅ NFC tag likh diya. Ab grahak phone chhuakar khata khol sakte hain.', '✅ NFC tag written. Customers can now tap their phone to join.', '✅ NFC टैग लिख दिया।'));
    } catch (e) {
      setNfcMsg(L('NFC nahi likh paye: ', 'Could not write NFC: ', 'NFC नहीं लिख पाए: ') + (e instanceof Error ? e.message : ''));
    }
  };

  const print = () => {
    const w = window.open('', '_blank', 'width=600,height=800');
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(profile.name)} QR</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;color:#0B3D2E;padding:24px}h1{margin:0 0 4px;font-size:30px}
.box{border:6px solid #0B3D2E;border-radius:28px;padding:24px;max-width:420px;margin:0 auto}img{width:320px;height:320px}
p{margin:6px 0;font-size:18px}.big{font-size:24px;font-weight:800}.small{font-size:13px;color:#5F7A6E}</style></head>
<body><div class="box"><h1>${esc(profile.name)}</h1><p class="big">📒 Apna khata kholein</p>
<img src="${qr}" alt="QR"/><p>Phone ke camera se scan karein</p><p>Naam aur number bharein — bas!</p>
<p class="small">Scan to open your account with this shop</p></div><script>onload=()=>setTimeout(()=>print(),300)</script></body></html>`);
    w.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-3xl p-5 space-y-4 max-h-[92vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#0B3D2E]">{L('Khata kholo QR / NFC', 'Self-join QR / NFC', 'खाता खोलो QR / NFC')}</h3>
          <button onClick={onClose} aria-label="Close" className="text-gray-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode !== 'shop' ? (
          <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
            {L('Yeh demo hai. QR se khata kholna login wali dukaan mein chalta hai, kyunki grahak ki details server par aati hain.', 'This is the demo. Self-join works in a logged-in shop, because customer details come through the server.', 'यह डेमो है। QR से खाता लॉगिन वाली दुकान में चलता है।')}
          </p>
        ) : (
          <>
            <ol className="grid grid-cols-3 gap-2 text-center text-[11px] font-bold text-[#123D31]">
              {[
                ['📷', L('Grahak scan kare', 'Customer scans', 'ग्राहक स्कैन करे')],
                ['✍️', L('Naam, number bhare', 'Fills name, number', 'नाम, नंबर भरे')],
                ['🔔', L('Aap bas rashi likhein', 'You add the amount', 'आप बस राशि लिखें')],
              ].map(([i, t]) => (
                <li key={t} className="p-2 rounded-2xl bg-[#F2F8F5] border border-emerald-100">
                  <div className="text-xl">{i}</div>
                  {t}
                </li>
              ))}
            </ol>

            <div className="rounded-3xl border-4 border-[#0B3D2E] p-4 text-center">
              <p className="font-black text-[#0B3D2E] text-lg">{profile.name}</p>
              <p className="text-[#5F7A6E] font-bold">📒 {L('Apna khata kholein', 'Open your account', 'अपना खाता खोलें')}</p>
              {qr ? <img src={qr} alt="Join QR" className="w-56 h-56 mx-auto my-2" /> : <div className="w-56 h-56 mx-auto my-2 bg-gray-100 rounded-xl animate-pulse" />}
              <p className="text-[10px] text-gray-400 break-all">{url}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button onClick={print} disabled={!qr} className="py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> {L('Poster print', 'Print poster', 'पोस्टर प्रिंट')}
              </button>
              <a href={qr} download={`${profile.name.replace(/\W+/g, '-')}-khata-qr.png`} className="py-2.5 rounded-xl border border-emerald-300 text-[#0B3D2E] font-bold flex items-center justify-center gap-1.5">
                <Download className="w-4 h-4" /> {L('QR download', 'Download QR', 'QR डाउनलोड')}
              </a>
              <button
                onClick={() => window.open(createWhatsAppShareUrl(`${profile.name} mein apna khata kholne ke liye yeh link kholein aur naam-number bharein:\n${url}`), '_blank', 'noopener')}
                className="py-2.5 rounded-xl border border-emerald-300 text-[#0B3D2E] font-bold flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4" /> {L('WhatsApp par link', 'Share link', 'लिंक शेयर')}
              </button>
              <button onClick={() => navigator.clipboard?.writeText(url)} className="py-2.5 rounded-xl border border-emerald-300 text-[#0B3D2E] font-bold flex items-center justify-center gap-1.5">
                <Copy className="w-4 h-4" /> {L('Link copy', 'Copy link', 'लिंक कॉपी')}
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 space-y-2">
              <p className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                <Nfc className="w-4 h-4" /> {L('NFC sticker (chhoo kar khata)', 'NFC sticker (tap to join)', 'NFC स्टिकर')}
              </p>
              <p className="text-[11px] text-indigo-900">
                {L('NTAG213/215 sticker (₹15-30) counter par lagayein. Grahak phone chhuayega to yahi page khulega. iPhone aur Android dono padh lete hain.', 'Stick an NTAG213/215 sticker (₹15-30) on the counter. A customer taps their phone and this page opens. Both iPhone and Android can read it.', 'NTAG213 स्टिकर काउंटर पर लगाएँ।')}
              </p>
              {nfcOk ? (
                <button onClick={writeNfc} className="w-full py-2 rounded-xl bg-indigo-600 text-white font-bold">
                  {L('Is phone se NFC sticker likho', 'Write the NFC sticker with this phone', 'इस फ़ोन से NFC लिखें')}
                </button>
              ) : (
                <p className="text-[11px] text-indigo-900/80">
                  {L('Likhne ke liye Android Chrome chahiye, ya "NFC Tools" app mein upar wala link URL ki tarah likhein.', 'Writing needs Android Chrome, or use the "NFC Tools" app and write the link above as a URL.', 'लिखने के लिए Android Chrome चाहिए।')}
                </p>
              )}
              {nfcMsg && <p className="font-bold text-indigo-950">{nfcMsg}</p>}
            </div>

            {notif !== 'granted' && notif !== 'unsupported' && (
              <button
                onClick={async () => setNotif(await askNotificationPermission())}
                className="w-full py-2.5 rounded-xl bg-amber-100 text-amber-900 font-bold flex items-center justify-center gap-1.5"
              >
                <Bell className="w-4 h-4" /> {L('Naye grahak par notification chalu karein', 'Turn on notifications for new customers', 'नए ग्राहक पर नोटिफ़िकेशन चालू करें')}
              </button>
            )}

            <button onClick={renew} className="w-full py-2 text-[11px] font-bold text-rose-600 flex items-center justify-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> {L('Naya QR banao (purane band)', 'Make a new QR (old ones stop)', 'नया QR (पुराने बंद)')}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
