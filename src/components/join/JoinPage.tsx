/**
 * Public page (/j/<token>) a customer reaches by scanning the shop's QR or tapping its NFC sticker.
 * They type their name and number, agree to the khata terms, and the shop gets the request.
 * Bilingual (Hinglish + English) because the customer has not chosen a language.
 */
import React, { useEffect, useState } from 'react';
import { Store, CheckCircle2, AlertTriangle } from 'lucide-react';

export const JoinPage: React.FC<{ token: string }> = ({ token }) => {
  const [shop, setShop] = useState<{ name: string; address: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', amount: '', note: '', consent: false, marketing: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ already?: boolean } | null>(null);

  useEffect(() => {
    fetch(`/api/join/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Link galat hai');
        setShop(j.shop);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Link galat hai'));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.consent) return setError('Khata ke liye sehmati par tick karein / Please tick the consent box');
    setBusy(true);
    try {
      const r = await fetch(`/api/join/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, amount: Number(form.amount) || 0 }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Nahi bhej paye');
      setDone({ already: j.already });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nahi bhej paye');
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div className="min-h-screen bg-[#F2F8F5] flex items-center justify-center p-4 text-[#123D31]">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border border-emerald-100 overflow-hidden">
        <div className="bg-[#0B3D2E] text-white p-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#25D366] text-[#0B3D2E] mx-auto flex items-center justify-center mb-2">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="font-extrabold text-lg">{shop?.name ?? 'Dukaan Saathi'}</h1>
          {shop?.address && <p className="text-xs text-emerald-100/80">{shop.address}</p>}
          <p className="text-sm font-bold text-[#9BE7C0] mt-1">📒 Apna khata kholein · Open your account</p>
        </div>

        {done ? (
          <div className="p-6 text-center space-y-3">
            <CheckCircle2 className="w-14 h-14 text-[#25D366] mx-auto" />
            <p className="text-lg font-black">{done.already ? 'Request pehle hi pahunch gayi hai' : 'Ho gaya! 🙏'}</p>
            <p className="text-sm text-[#5F7A6E]">
              Dukaan wale ko aapka naam mil gaya. Woh rashi likh denge aur WhatsApp par aapko hisaab bhej sakte hain.
            </p>
            <p className="text-xs text-gray-400">Done — the shop has your details and will add the amount.</p>
          </div>
        ) : !shop && error ? (
          <p className="m-5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold flex gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" /> {error}
          </p>
        ) : !shop ? (
          <div className="p-10 text-center text-sm text-gray-400">Khul raha hai...</div>
        ) : (
          <form onSubmit={submit} className="p-5 space-y-3 text-sm">
            <label className="block">
              <span className="text-xs font-bold">Naam · Name *</span>
              <input required minLength={2} maxLength={60} value={form.name} onChange={set('name')} autoComplete="name" className="mt-1 w-full p-3 rounded-xl border border-emerald-200" placeholder="Ramesh Kumar" />
            </label>
            <label className="block">
              <span className="text-xs font-bold">Mobile number *</span>
              <div className="mt-1 flex rounded-xl border border-emerald-200 overflow-hidden">
                <span className="px-3 flex items-center bg-gray-50 text-gray-500 font-bold">+91</span>
                <input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))} autoComplete="tel-national" className="flex-1 p-3 outline-none" placeholder="98XXXXXXXX" />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-bold">Email <span className="font-normal text-gray-400">(zaroori nahi · optional)</span></span>
              <input type="email" maxLength={120} value={form.email} onChange={set('email')} autoComplete="email" className="mt-1 w-full p-3 rounded-xl border border-emerald-200" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-bold">Aaj ka udhaar ₹ <span className="font-normal text-gray-400">(optional)</span></span>
                <input inputMode="decimal" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') }))} className="mt-1 w-full p-3 rounded-xl border border-emerald-200" placeholder="0" />
              </label>
              <label className="block">
                <span className="text-xs font-bold">Note</span>
                <input maxLength={120} value={form.note} onChange={set('note')} className="mt-1 w-full p-3 rounded-xl border border-emerald-200" placeholder="Flat 12 / Gali 3" />
              </label>
            </div>
            <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
              <input type="checkbox" checked={form.consent} onChange={set('consent')} className="mt-0.5 w-4 h-4 accent-[#1F7A5C]" />
              <span>
                Main {shop.name} ko mera naam aur number udhaar khata aur hisaab/reminder ke WhatsApp message ke liye rakhne ki anumati deta/deti hoon. *
                <span className="block text-gray-500 mt-0.5">I allow this shop to keep my name and number for my credit account and payment messages.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs">
              <input type="checkbox" checked={form.marketing} onChange={set('marketing')} className="mt-0.5 w-4 h-4 accent-[#1F7A5C]" />
              <span>
                Offers aur naye stock ke message bhi bhejein (kabhi bhi STOP likh kar band).
                <span className="block text-gray-500 mt-0.5">Also send me offers (reply STOP anytime).</span>
              </span>
            </label>
            {error && <p className="text-rose-600 text-xs font-bold">{error}</p>}
            <button disabled={busy} className="w-full py-3.5 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black disabled:opacity-60">
              {busy ? 'Bhej rahe hain...' : 'Khata kholo · Submit'}
            </button>
            <p className="text-[10px] text-gray-400 text-center">
              Aapka number sirf is dukaan ke paas rahega. <a href="/privacy" className="underline">Privacy</a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
