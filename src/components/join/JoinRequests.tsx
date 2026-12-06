/**
 * Customers who scanned the shop's QR / NFC. The owner checks the name, types the amount and taps once:
 * the customer is added to the khata (with the consent they gave on the form) and the udhaar is written.
 */
import React, { useState } from 'react';
import { X, UserPlus, Trash2, Mail, Phone, QrCode } from 'lucide-react';
import type { Customer } from '../../types';
import type { NewCustomer, NewTransaction } from '../../hooks/useLedger';
import type { JoinRequest } from '../../hooks/useJoins';
import { formatRelativeDate } from '../../utils/formatters';
import { useL } from '../../lib/i18n';

export const JoinRequests: React.FC<{
  joins: JoinRequest[];
  customers: Customer[];
  onAddCustomer: (c: NewCustomer) => Customer;
  onAddTransaction: (t: NewTransaction) => unknown;
  onDone: (ids: string[]) => void;
  onOpenQr: () => void;
  onClose: () => void;
}> = ({ joins, customers, onAddCustomer, onAddTransaction, onDone, onOpenQr, onClose }) => {
  const L = useL();
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(joins.map((j) => [j.id, j.amount_paise ? String(j.amount_paise / 100) : ''])),
  );
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const accept = (j: JoinRequest) => {
    const rupees = Number((amounts[j.id] ?? '').replace(/[^\d.]/g, ''));
    const existing = customers.find((c) => c.phone && c.phone === j.phone);
    const customer =
      existing ??
      onAddCustomer({
        name: j.name,
        phone: j.phone,
        note: j.note,
        consent_given_at: j.created_at,
        email: j.email || undefined,
        source: 'qr',
        marketing_opt_in: j.marketing_opt_in,
        receipts_opt_in: true,
      });
    if (rupees > 0) {
      onAddTransaction({
        customer_id: customer.id,
        type: 'credit',
        amount_paise: Math.round(rupees * 100),
        note: j.note || L('QR se khata', 'Joined by QR', 'QR से खाता'),
        source: 'manual',
      });
    }
    onDone([j.id]);
    setDoneMsg(
      rupees > 0
        ? L(`${customer.name}: ₹${rupees} udhaar likha`, `${customer.name}: ₹${rupees} credit added`, `${customer.name}: ₹${rupees} उधार लिखा`)
        : L(`${customer.name} ka khata khul gaya`, `${customer.name} added to the ledger`, `${customer.name} का खाता खुल गया`),
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-3" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#0B3D2E] flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#1F7A5C]" /> {L('Naye grahak (QR se)', 'New customers (QR)', 'नए ग्राहक (QR से)')}
          </h3>
          <button onClick={onClose} aria-label="Close" className="text-gray-400">
            <X className="w-5 h-5" />
          </button>
        </div>
        {doneMsg && <p className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">✅ {doneMsg}</p>}

        {joins.length === 0 ? (
          <div className="text-center py-8 space-y-3">
            <p className="text-[#5F7A6E]">{L('Abhi koi nayi request nahi.', 'No new requests.', 'अभी कोई नई रिक्वेस्ट नहीं।')}</p>
            <button onClick={onOpenQr} className="px-4 py-2.5 rounded-xl bg-[#0B3D2E] text-white font-bold inline-flex items-center gap-1.5">
              <QrCode className="w-4 h-4" /> {L('Dukaan ka QR dekho', 'Show shop QR', 'दुकान का QR')}
            </button>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {joins.map((j) => {
              const existing = customers.find((c) => c.phone && c.phone === j.phone);
              return (
                <li key={j.id} className="p-3 rounded-2xl border border-emerald-200 bg-[#F7FBF9] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#123D31]">{j.name}</p>
                      <p className="text-gray-500 flex flex-wrap gap-x-3">
                        <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {j.phone}</span>
                        {j.email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3" /> {j.email}</span>}
                      </p>
                      {j.note && <p className="text-gray-600 italic">“{j.note}”</p>}
                    </div>
                    <span className="text-[10px] text-gray-400 shrink-0">{formatRelativeDate(j.created_at)}</span>
                  </div>
                  {existing && (
                    <p className="text-[11px] font-bold text-amber-800 bg-amber-50 rounded-lg px-2 py-1">
                      {L(`Yeh number pehle se "${existing.name}" ke khate mein hai — rashi usi mein judegi.`, `This number already belongs to "${existing.name}" — the amount goes there.`, `यह नंबर पहले से "${existing.name}" के खाते में है।`)}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-black text-gray-500">₹</span>
                      <input
                        inputMode="decimal"
                        value={amounts[j.id] ?? ''}
                        onChange={(e) => setAmounts((a) => ({ ...a, [j.id]: e.target.value }))}
                        placeholder={L('Udhaar rashi', 'Credit amount', 'उधार राशि')}
                        aria-label={L('Udhaar rashi', 'Credit amount', 'उधार राशि')}
                        className="w-full pl-7 pr-2 py-2.5 rounded-xl border border-emerald-300 text-sm font-bold"
                      />
                    </div>
                    <button onClick={() => accept(j)} className="px-4 rounded-xl bg-[#0B3D2E] text-white font-black whitespace-nowrap">
                      {Number(amounts[j.id]) > 0 ? L('Khata + udhaar', 'Add + credit', 'खाता + उधार') : L('Khata kholo', 'Add', 'खाता खोलो')}
                    </button>
                    <button onClick={() => onDone([j.id])} className="px-2.5 rounded-xl bg-rose-50 text-rose-600" aria-label={L('Hatao', 'Dismiss', 'हटाएँ')}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[10px] text-gray-500">
                    {L('Grahak ne number dene ki sehmati di', 'Customer gave consent for their number', 'ग्राहक ने सहमति दी')}
                    {j.marketing_opt_in ? L(' • offers ke liye haan', ' • agreed to offers', ' • ऑफ़र के लिए हाँ') : ''}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
