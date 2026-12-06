import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingDown,
  AlertTriangle,
  Mic,
  Camera,
  BellRing,
  Share2,
  ChevronRight,
  ShoppingCart,
  ReceiptText,
  BookOpen,
  QrCode,
  Sparkles,
  Users,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';
import { Bill, Customer, Language, Product, ReminderLog, ShelfScan, ShopProfile, Transaction } from '../../types';
import { formatPaise } from '../../lib/money';
import { createWhatsAppShareUrl } from '../../lib/reminders';
import { addDays, isBusiness, RangeSummary, startOfDay, summarizeRange } from '../../lib/ledger';
import { oldestUnpaidDays } from '../../lib/bharosa';
import { upcomingFestivals } from '../../lib/festivals';
import { localeOf, pick } from '../../lib/i18n';

type Period = 'today' | '7d' | '30d';

interface HomeDashboardProps {
  profile: ShopProfile;
  language: Language;
  totalUdhaar: number; // paise
  todaySummary: RangeSummary;
  lowStockProducts: Product[];
  outOfStockProducts: Product[];
  overdueCustomers: Customer[];
  topDebtors: (Customer & { balance: number })[];
  topCustomersThisWeek: Array<{ customer_id: string; credit_paise: number }>;
  customers: Customer[];
  transactions: Transaction[];
  reminders: ReminderLog[];
  bills: Bill[];
  catalog: Product[];
  cashFlow7Days: Array<RangeSummary & { label: string; date: string }>;
  scans: ShelfScan[];
  /** Customers who joined by scanning the shop QR and wait for the owner. */
  joinCount?: number;
  onOpenJoins?: () => void;
  onOpenShopQr?: () => void;
  onNavigate: (tab: any) => void;
  onOpenQuickVoice: () => void;
  onOpenAddCustomer: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  profile,
  language,
  totalUdhaar,
  todaySummary,
  lowStockProducts,
  outOfStockProducts,
  topDebtors,
  transactions,
  bills,
  cashFlow7Days,
  scans,
  joinCount = 0,
  onOpenJoins,
  onOpenShopQr,
  onNavigate,
  onOpenQuickVoice,
}) => {
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);
  const [period, setPeriod] = useState<Period>('today');
  const periodLabel: Record<Period, string> = {
    today: L('Aaj', 'Today', 'आज'),
    '7d': L('7 din', '7 days', '7 दिन'),
    '30d': L('30 din', '30 days', '30 दिन'),
  };

  const { from, to } = useMemo(() => {
    const today = startOfDay(new Date());
    return { from: period === 'today' ? today : addDays(today, period === '7d' ? -6 : -29), to: addDays(today, 1) };
  }, [period]);
  const s = useMemo(() => (period === 'today' ? todaySummary : summarizeRange(transactions, from, to)), [period, todaySummary, transactions, from, to]);

  // Customers whose oldest unpaid udhaar is older than 30 days (same rule as the Khata screen).
  const overdue = useMemo(() => {
    const by = new Map<string, Transaction[]>();
    for (const t of transactions) {
      if (!t.customer_id || !isBusiness(t)) continue;
      const list = by.get(t.customer_id) ?? [];
      list.push(t);
      by.set(t.customer_id, list);
    }
    let count = 0;
    let paise = 0;
    for (const list of by.values()) {
      const days = oldestUnpaidDays(list);
      if (days !== null && days > 30) {
        count++;
        const bal = list.reduce((a, t) => a + (t.type === 'credit' ? t.amount_paise : t.type === 'payment' ? -t.amount_paise : 0), 0);
        paise += Math.max(0, bal);
      }
    }
    return { count, paise };
  }, [transactions]);

  const billsInPeriod = bills.filter((b) => !b.cancelled && new Date(b.date) >= from && new Date(b.date) < to).length;
  const stockAlert = lowStockProducts.length + outOfStockProducts.length;
  const fest = useMemo(() => upcomingFestivals(new Date(), 30).find((f) => !f.running), []);
  const latestScan = scans[0];
  const scanStale = !latestScan || Date.now() - new Date(latestScan.created_at).getTime() > 3 * 86_400_000;

  const shareSummary = () => {
    const text = [
      `*${profile.name} — ${L('aaj ka hisaab', "today's summary", 'आज का हिसाब')}*`,
      '',
      `${L('Bikri', 'Sales', 'बिक्री')}: ${formatPaise(todaySummary.sales_paise)}`,
      `${L('Vasooli', 'Collected', 'वसूली')}: ${formatPaise(todaySummary.recovered_paise)}`,
      `${L('Naya udhaar', 'New credit', 'नया उधार')}: ${formatPaise(todaySummary.credit_given_paise)}`,
      `${L('Kul udhaar baaki', 'Total credit due', 'कुल उधार बाकी')}: ${formatPaise(totalUdhaar)}`,
    ].join('\n');
    window.open(createWhatsAppShareUrl(text), '_blank', 'noopener');
  };

  const kpis: Array<{ key: string; label: string; value: React.ReactNode; sub: string; icon: React.ReactNode; tone: string; go: () => void; wide?: boolean }> = [
    {
      key: 'due',
      label: L('Kul udhaar baaki', 'Total credit due', 'कुल उधार बाकी'),
      value: formatPaise(totalUdhaar),
      sub: overdue.count
        ? L(`${overdue.count} grahak 30+ din se • ${formatPaise(overdue.paise)}`, `${overdue.count} customers 30+ days • ${formatPaise(overdue.paise)}`, `${overdue.count} ग्राहक 30+ दिन से • ${formatPaise(overdue.paise)}`)
        : L('Koi 30+ din purana nahi', 'Nothing older than 30 days', 'कोई 30+ दिन पुराना नहीं'),
      icon: <Wallet className="w-5 h-5" />,
      tone: 'bg-rose-50 text-rose-600',
      go: () => onNavigate('khata'),
      wide: true,
    },
    {
      key: 'sales',
      label: L('Bikri', 'Sales', 'बिक्री'),
      value: formatPaise(s.sales_paise),
      sub: L(`${billsInPeriod} bill`, `${billsInPeriod} bills`, `${billsInPeriod} बिल`),
      icon: <ShoppingCart className="w-5 h-5" />,
      tone: 'bg-indigo-50 text-indigo-600',
      go: () => onNavigate('bills'),
    },
    {
      key: 'rec',
      label: L('Vasooli', 'Collected', 'वसूली'),
      value: formatPaise(s.recovered_paise),
      sub: L('Udhaar wapas aaya', 'Credit paid back', 'उधार वापस आया'),
      icon: <TrendingDown className="w-5 h-5" />,
      tone: 'bg-emerald-50 text-emerald-700',
      go: () => onNavigate('khata'),
    },
    {
      key: 'credit',
      label: L('Naya udhaar', 'New credit', 'नया उधार'),
      value: formatPaise(s.credit_given_paise),
      sub: L(`${s.transaction_count} entry`, `${s.transaction_count} entries`, `${s.transaction_count} एंट्री`),
      icon: <BookOpen className="w-5 h-5" />,
      tone: 'bg-amber-50 text-amber-700',
      go: () => onNavigate('khata'),
    },
    {
      key: 'stock',
      label: L('Stock alert', 'Stock alerts', 'स्टॉक अलर्ट'),
      value: <>{stockAlert} <span className="text-sm font-bold text-gray-400">{L('item', 'items', 'आइटम')}</span></>,
      sub: L(`${outOfStockProducts.length} khatam • ${lowStockProducts.length} kam`, `${outOfStockProducts.length} out • ${lowStockProducts.length} low`, `${outOfStockProducts.length} खत्म • ${lowStockProducts.length} कम`),
      icon: <AlertTriangle className="w-5 h-5" />,
      tone: 'bg-orange-50 text-orange-600',
      go: () => onNavigate('stock'),
    },
  ];

  const todos: Array<{ text: string; sub: string; tone: string; icon: React.ReactNode; go: () => void }> = [];
  if (joinCount > 0 && onOpenJoins)
    todos.push({
      text: L(`${joinCount} naye grahak QR se jude`, `${joinCount} new customers joined by QR`, `${joinCount} नए ग्राहक QR से जुड़े`),
      sub: L('Amount jodkar khata shuru karein', 'Add an amount to start their ledger', 'रकम जोड़कर खाता शुरू करें'),
      tone: 'bg-sky-50 border-sky-100 text-sky-900',
      icon: <QrCode className="w-4 h-4" />,
      go: onOpenJoins,
    });
  if (overdue.count > 0)
    todos.push({
      text: L(`${overdue.count} grahak se ${formatPaise(overdue.paise)} maangna hai`, `Ask ${overdue.count} customers for ${formatPaise(overdue.paise)}`, `${overdue.count} ग्राहकों से ${formatPaise(overdue.paise)} माँगना है`),
      sub: L('30+ din purana udhaar • WhatsApp reminder bhejein', 'Credit older than 30 days • send a WhatsApp reminder', '30+ दिन पुराना उधार • व्हाट्सऐप रिमाइंडर भेजें'),
      tone: 'bg-rose-50 border-rose-100 text-rose-900',
      icon: <BellRing className="w-4 h-4" />,
      go: () => onNavigate('reminders'),
    });
  if (outOfStockProducts.length > 0)
    todos.push({
      text: L(`${outOfStockProducts.length} item khatam: ${outOfStockProducts.slice(0, 3).map((p) => p.name.split(' (')[0]).join(', ')}`, `${outOfStockProducts.length} items out: ${outOfStockProducts.slice(0, 3).map((p) => p.name.split(' (')[0]).join(', ')}`, `${outOfStockProducts.length} आइटम खत्म: ${outOfStockProducts.slice(0, 3).map((p) => p.name.split(' (')[0]).join(', ')}`),
      sub: L('Supplier ko WhatsApp order bhejein', 'Send a WhatsApp order to the supplier', 'सप्लायर को व्हाट्सऐप ऑर्डर भेजें'),
      tone: 'bg-amber-50 border-amber-100 text-amber-900',
      icon: <AlertTriangle className="w-4 h-4" />,
      go: () => onNavigate('stock'),
    });
  if (fest)
    todos.push({
      text: L(`${fest.name} ${fest.daysLeft} din mein — stock ki taiyaari`, `${fest.name} in ${fest.daysLeft} days — plan your stock`, `${fest.name} ${fest.daysLeft} दिन में — स्टॉक की तैयारी`),
      sub: L('Kaunsa saman zyada bikega, Insights mein dekhein', 'See what will sell more in Insights', 'क्या ज़्यादा बिकेगा, इनसाइट्स में देखें'),
      tone: 'bg-violet-50 border-violet-100 text-violet-900',
      icon: <Sparkles className="w-4 h-4" />,
      go: () => onNavigate('insights'),
    });
  if (scanStale)
    todos.push({
      text: latestScan ? L('Shelf photo 3 din se purani hai', 'Shelf photo is older than 3 days', 'शेल्फ फ़ोटो 3 दिन से पुरानी है') : L('Abhi tak koi shelf photo nahi', 'No shelf photo yet', 'अभी तक कोई शेल्फ फ़ोटो नहीं'),
      sub: L('Photo lein, AI kam stock bata dega', 'Take photos and AI will spot low stock', 'फ़ोटो लें, एआई कम स्टॉक बताएगा'),
      tone: 'bg-emerald-50 border-emerald-100 text-emerald-900',
      icon: <Camera className="w-4 h-4" />,
      go: () => onNavigate('stock'),
    });

  const actions = [
    { label: L('Bolkar entry', 'Voice entry', 'बोलकर एंट्री'), icon: <Mic className="w-5 h-5" />, tone: 'bg-gradient-to-tr from-[#0B3D2E] to-[#25D366] text-white', go: onOpenQuickVoice },
    { label: L('Naya bill', 'New bill', 'नया बिल'), icon: <ReceiptText className="w-5 h-5" />, tone: 'bg-indigo-50 text-indigo-600', go: () => onNavigate('bills') },
    { label: L('Reminder', 'Reminders', 'रिमाइंडर'), icon: <BellRing className="w-5 h-5" />, tone: 'bg-rose-50 text-rose-600', go: () => onNavigate('reminders') },
    { label: L('Shelf photo', 'Shelf photo', 'शेल्फ फ़ोटो'), icon: <Camera className="w-5 h-5" />, tone: 'bg-amber-50 text-amber-600', go: () => onNavigate('stock') },
    ...(onOpenShopQr ? [{ label: L('Dukaan QR', 'Shop QR', 'दुकान QR'), icon: <QrCode className="w-5 h-5" />, tone: 'bg-sky-50 text-sky-700', go: onOpenShopQr }] : []),
  ];

  const chartData = cashFlow7Days.map((d) => ({ label: d.label, sales: d.sales_paise / 100, credit: d.credit_given_paise / 100, payment: d.recovered_paise / 100 }));
  const hour = new Date().getHours();
  const hello =
    hour < 12 ? L('Suprabhat', 'Good morning', 'सुप्रभात') : hour < 17 ? L('Namaste', 'Good afternoon', 'नमस्ते') : L('Namaste', 'Good evening', 'नमस्ते');

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-24 lg:pb-12 animate-in fade-in duration-150">
      {/* Greeting + period */}
      <section className="rounded-3xl bg-gradient-to-br from-[#0B3D2E] via-[#124234] to-[#1F7A5C] text-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-emerald-200">
              {new Date().toLocaleDateString(localeOf(language), { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight mt-0.5">
              {hello}, {profile.owner || L('Dukaandar ji', 'there', 'दुकानदार जी')} 🙏
            </h2>
            <p className="text-sm text-emerald-100 mt-1">
              {L('Aaj', 'Today', 'आज')}: {L('bikri', 'sales', 'बिक्री')} <b>{formatPaise(todaySummary.sales_paise)}</b> • {L('vasooli', 'collected', 'वसूली')}{' '}
              <b>{formatPaise(todaySummary.recovered_paise)}</b> • {L('naya udhaar', 'new credit', 'नया उधार')} <b>{formatPaise(todaySummary.credit_given_paise)}</b>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex p-1 rounded-xl bg-white/10 border border-white/15 text-xs font-bold" role="tablist">
              {(Object.keys(periodLabel) as Period[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  aria-pressed={period === p}
                  className={`px-3 py-1.5 rounded-lg ${period === p ? 'bg-white text-[#0B3D2E]' : 'text-emerald-100 hover:text-white'}`}
                >
                  {periodLabel[p]}
                </button>
              ))}
            </div>
            <button onClick={shareSummary} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#25D366] text-[#0B3D2E] font-black text-xs">
              <Share2 className="w-3.5 h-3.5" /> {L('Hisaab share', 'Share', 'हिसाब भेजें')}
            </button>
          </div>
        </div>
      </section>

      {/* 5 main KPIs */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {kpis.map((k) => (
          <button
            key={k.key}
            onClick={k.go}
            className={`text-left bg-white p-4 rounded-2xl border border-emerald-100 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all ${k.wide ? 'col-span-2 md:col-span-1' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#5F7A6E]">
                {k.label}
                {k.key !== 'due' && k.key !== 'stock' && <span className="font-semibold text-gray-400"> • {periodLabel[period]}</span>}
              </span>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${k.tone}`}>{k.icon}</span>
            </div>
            <div className="text-2xl font-black text-[#0B3D2E] tracking-tight mt-1.5">{k.value}</div>
            <p className="text-[11px] text-[#5F7A6E] mt-0.5 truncate">{k.sub}</p>
          </button>
        ))}
      </section>

      {/* Quick actions */}
      <section className={`grid gap-2.5 ${actions.length > 4 ? 'grid-cols-5' : 'grid-cols-4'}`}>
        {actions.map((a) => (
          <button key={a.label} onClick={a.go} className="flex flex-col sm:flex-row items-center gap-2 p-2.5 sm:p-3 rounded-2xl bg-white border border-emerald-100 shadow-xs hover:border-emerald-300">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${a.tone}`}>{a.icon}</span>
            <span className="text-[11px] sm:text-xs font-bold text-[#123D31] text-center sm:text-left leading-tight">{a.label}</span>
          </button>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* To-do */}
        <section className="lg:col-span-2 bg-white p-5 rounded-3xl border border-emerald-100 shadow-xs">
          <h3 className="text-sm font-extrabold text-[#123D31] mb-3">{L('Aaj kya karein', 'To do today', 'आज क्या करें')}</h3>
          {todos.length === 0 ? (
            <p className="text-xs text-gray-400 italic">{L('Sab theek hai. 👍', 'All good. 👍', 'सब ठीक है। 👍')}</p>
          ) : (
            <div className="space-y-2">
              {todos.map((t) => (
                <button key={t.text} onClick={t.go} className={`w-full text-left p-3 rounded-2xl border flex items-center gap-3 ${t.tone}`}>
                  <span className="w-8 h-8 rounded-xl bg-white/70 flex items-center justify-center shrink-0">{t.icon}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-bold">{t.text}</span>
                    <span className="block text-[11px] opacity-80">{t.sub}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-60" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 7-day chart */}
        <section className="lg:col-span-3 bg-white p-5 rounded-3xl border border-emerald-100 shadow-xs">
          <h3 className="text-sm font-extrabold text-[#123D31]">{L('Pichle 7 din', 'Last 7 days', 'पिछले 7 दिन')}</h3>
          <p className="text-[11px] text-[#5F7A6E] mb-3">{L('Bikri, udhaar aur vasooli', 'Sales, credit and collections', 'बिक्री, उधार और वसूली')}</p>
          <div className="h-56 w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" stroke="#5F7A6E" tick={{ fontSize: 10 }} />
                <YAxis stroke="#5F7A6E" tick={{ fontSize: 10 }} />
                <Tooltip
                  formatter={(val: any) => [formatPaise(Math.round(Number(val) * 100)), '']}
                  contentStyle={{ backgroundColor: '#0B3D2E', color: '#fff', borderRadius: '12px', fontSize: '11px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="sales" name={L('Bikri', 'Sales', 'बिक्री')} fill="#4F46E5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="credit" name={L('Udhaar', 'Credit', 'उधार')} fill="#E4572E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="payment" name={L('Vasooli', 'Collected', 'वसूली')} fill="#25D366" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Top dues */}
      {topDebtors.length > 0 && (
        <section className="bg-white p-5 rounded-3xl border border-emerald-100 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#123D31] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-rose-500" /> {L('Sabse zyada baaki', 'Highest dues', 'सबसे ज़्यादा बाकी')}
            </h3>
            <button onClick={() => onNavigate('khata')} className="text-xs font-bold text-[#1F7A5C]">
              {L('Sab dekhein', 'See all', 'सब देखें')} →
            </button>
          </div>
          <div className="divide-y divide-emerald-50">
            {topDebtors.slice(0, 5).map((d, i) => {
              const pct = Math.min(100, Math.round((d.balance * 100) / (topDebtors[0]?.balance || 1)));
              return (
                <div key={d.id} className="py-2.5 flex items-center gap-3 text-xs">
                  <span className="w-6 text-gray-400 font-bold">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-[#123D31] truncate">{d.name}</span>
                    <span className="block h-1.5 rounded-full bg-gray-100 mt-1 overflow-hidden">
                      <span className="block h-full bg-gradient-to-r from-amber-400 to-rose-500" style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="font-black text-rose-600 shrink-0">{formatPaise(d.balance)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
