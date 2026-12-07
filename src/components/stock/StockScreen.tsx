import React, { useState, useRef } from 'react';
import {
  Camera,
  ShoppingCart,
  Upload,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Package,
  Layers,
  ArrowRight,
  Plus,
  Minus,
  Download,
  Share2,
  Trash2,
  Info,
  ExternalLink,
  History,
  TrendingDown,
  Edit2,
  X,
} from 'lucide-react';
import { PageHeader, Segmented } from '../ui';
import {
  DetectedProduct,
  Language,
  Product,
  PurchaseOrder,
  ReorderItem,
  ShelfScan,
  ShopProfile,
  StockStatus,
} from '../../types';
import { translations } from '../../utils/translations';
import { pick } from '../../lib/i18n';
import { analyzeShelfImage } from '../../services/api';
import { createDistributorOrderText, createWhatsAppUrl } from '../../utils/whatsapp';
import { ProductEditModal } from './ProductEditModal';
import { businessUi } from '../../lib/businessUi';
import { expiryTime } from '../../lib/businessKpi';
import type { ScanChange } from '../../lib/shelf';
import { formatPaise } from '../../lib/money';
import { preparePhoto } from '../../lib/image';
import { marginPct } from '../../lib/margin';
import { mergeDetections, type ShelfDetection } from '../../lib/shelf';

const STATUS_LABEL: Record<StockStatus, string> = { ok: 'OK', low: 'KAM', out: 'KHATAM', unknown: '?' };

interface StockScreenProps {
  profile: ShopProfile;
  language: Language;
  catalog: Product[];
  scans: ShelfScan[];
  reorderList: ReorderItem[];
  latestChanges: ScanChange[];
  compareWithPreviousScan: (scanId: string, prodName: string, sku: string | null) => ScanChange | null;
  onAddScan: (scan: Pick<ShelfScan, 'image_ref' | 'overall_notes' | 'quality_warning' | 'detected_items'> & { section?: string }) => ShelfScan;
  onUpdateProduct: (id: string, partial: Partial<Product>) => void;
  onAddProduct: (prod: Omit<Product, 'id' | 'shop_id'>) => Product;
  onAddToReorder: (item: ReorderItem) => void;
  onUpdateReorderQty: (prodId: string, qty: number) => void;
  onRemoveFromReorder: (prodId: string) => void;
  onClearReorder: () => void;
  onPopulateReorderFromLowStock: () => void;
  onExportReorderCsv: () => string;
  orders: PurchaseOrder[];
  onMarkSupplierOrdered: (supplier: string) => void;
  onMarkSupplierReceived: (supplier: string) => void;
  onRepeatOrder: (orderId: string) => void;
  onSetSupplierPhone: (supplier: string, phone: string) => void;
}

export const StockScreen: React.FC<StockScreenProps> = ({
  profile,
  language,
  catalog,
  scans,
  reorderList,
  latestChanges,
  compareWithPreviousScan,
  onAddScan,
  onUpdateProduct,
  onAddProduct,
  onAddToReorder,
  onUpdateReorderQty,
  onRemoveFromReorder,
  onClearReorder,
  onPopulateReorderFromLowStock,
  onExportReorderCsv,
  orders,
  onMarkSupplierOrdered,
  onMarkSupplierReceived,
  onRepeatOrder,
  onSetSupplierPhone,
}) => {
  const [section, setSection] = useState(scans[0]?.section ?? '');
  const sections = Array.from(new Set(scans.map((x) => x.section).filter(Boolean))) as string[];
  const t = translations[language].stock;
  const L = (h: string, e: string, hi?: string) => pick(language, h, e, hi);

  const [activeTab, setActiveTab] = useState<'scan' | 'reorder' | 'catalog' | 'history'>('scan');
  const [isScanning, setIsScanning] = useState(false);
  const [currentScanImage, setCurrentScanImage] = useState<string | null>(
    scans.length > 0 ? scans[0].image_ref : null
  );
  const [currentScanResults, setCurrentScanResults] = useState<DetectedProduct[]>(
    scans.length > 0 ? scans[0].detected_items : []
  );
  const [scanNotes, setScanNotes] = useState<string>(
    scans.length > 0 ? scans[0].overall_notes : ''
  );
  const [qualityWarning, setQualityWarning] = useState<string | null>(null);

  // Edit SKU modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAddSkuOpen, setIsAddSkuOpen] = useState(false);
  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuCategory, setNewSkuCategory] = useState('Groceries');
  const [currentScanId, setCurrentScanId] = useState<string | null>(scans[0]?.id ?? null);
  const [newSkuMin, setNewSkuMin] = useState(10);
  const [newSkuAliases, setNewSkuAliases] = useState('');
  const [newSkuUnit, setNewSkuUnit] = useState('pkts');
  const [newSkuSupplier, setNewSkuSupplier] = useState('Local Agency');
  const [newSkuPhone, setNewSkuPhone] = useState('');

  const [catQuery, setCatQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'out' | 'low' | 'ok' | 'unknown'>('all');
  const [phoneDraft, setPhoneDraft] = useState<Record<string, string>>({});

  const counts = {
    out: catalog.filter((p) => p.stock_status === 'out').length,
    low: catalog.filter((p) => p.stock_status === 'low').length,
    ok: catalog.filter((p) => p.stock_status === 'ok').length,
    unknown: catalog.filter((p) => p.stock_status === 'unknown').length,
  };
  const inList = new Set(reorderList.map((i) => i.product_id));
  const pendingLow = catalog.filter((p) => (p.stock_status === 'out' || p.stock_status === 'low') && !inList.has(p.id)).length;
  const STATUS_ORDER: Record<StockStatus, number> = { out: 0, low: 1, unknown: 2, ok: 3 };
  const shownCatalog = catalog
    .filter((p) => catFilter === 'all' || p.stock_status === catFilter)
    .filter((p) => {
      const q = catQuery.trim().toLowerCase();
      return !q || [p.name, p.category, p.supplier_name, ...p.aliases].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => STATUS_ORDER[a.stock_status] - STATUS_ORDER[b.stock_status] || a.name.localeCompare(b.name));

  const costOf = (productId: string) => catalog.find((p) => p.id === productId)?.cost_paise;
  const setStatus = (p: Product, status: StockStatus) =>
    onUpdateProduct(p.id, { stock_status: status, status_updated_at: new Date().toISOString() });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [scanError, setScanError] = useState<string | null>(null);

  // Several shelf photos in one go: each is checked by AI, then the results are joined.
  type PhotoItem = {
    id: string;
    preview: string;
    thumbnail: string;
    state: 'waiting' | 'checking' | 'done' | 'error';
    error?: string;
    products: DetectedProduct[];
    notes: string;
  };
  const MAX_PHOTOS = 8;
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [viewPhotoId, setViewPhotoId] = useState<string | null>(null);
  const viewPhoto = photos.find((p) => p.id === viewPhotoId) ?? null;

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setScanError(null);
    const room = MAX_PHOTOS - photos.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setScanError(L(`Ek baar mein ${MAX_PHOTOS} photo tak.`, `Up to ${MAX_PHOTOS} photos at a time.`, `एक बार में ${MAX_PHOTOS} फ़ोटो तक।`));
    const prepared: PhotoItem[] = [];
    for (const f of list) {
      try {
        const ph = await preparePhoto(f);
        prepared.push({ id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, preview: ph.upload, thumbnail: ph.thumbnail, state: 'waiting', products: [], notes: '' });
      } catch {
        setScanError(L('Ek photo khul nahi payi.', 'One photo could not be opened.', 'एक फ़ोटो खुल नहीं पाई।'));
      }
    }
    if (!prepared.length) return;
    setPhotos((prev) => [...prev, ...prepared]);
    setViewPhotoId((v) => v ?? prepared[0].id);
    setCurrentScanImage(prepared[0].preview);
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    if (viewPhotoId === id) setViewPhotoId(null);
  };

  const analysePhotos = async () => {
    const todo = photos.filter((p) => p.state === 'waiting' || p.state === 'error');
    if (!todo.length) return;
    setIsScanning(true);
    setScanError(null);
    setQualityWarning(null);
    setCurrentScanResults([]);
    setScanNotes('');
    setCurrentScanId(null);
    const results = new Map(photos.filter((p) => p.state === 'done').map((p) => [p.id, p]));
    const warnings: string[] = [];
    for (const ph of todo) {
      setPhotos((prev) => prev.map((x) => (x.id === ph.id ? { ...x, state: 'checking', error: undefined } : x)));
      setViewPhotoId(ph.id);
      const analysis = await analyzeShelfImage({
        imageBase64: ph.preview.split(',')[1],
        imageMimeType: 'image/jpeg',
        catalog,
        previousScanSummary: scans[0]?.overall_notes,
      });
      const done: PhotoItem = analysis.error
        ? { ...ph, state: 'error', error: analysis.error }
        : { ...ph, state: 'done', products: analysis.products, notes: analysis.overall_notes };
      if (analysis.image_quality_warning) warnings.push(analysis.image_quality_warning);
      if (done.state === 'done') results.set(ph.id, done);
      setPhotos((prev) => prev.map((x) => (x.id === ph.id ? done : x)));
      if (analysis.error && /login|Server|Internet/i.test(analysis.error)) {
        setScanError(analysis.error);
        break;
      }
    }
    const okPhotos = [...results.values()];
    const merged = mergeDetections(okPhotos.map((p) => p.products as ShelfDetection[]));
    setCurrentScanResults(merged as DetectedProduct[]);
    const notes = okPhotos.map((p) => p.notes).filter(Boolean).join(' ');
    setScanNotes(okPhotos.length > 1 ? `${okPhotos.length} ${L('photo dekhi', 'photos checked', 'फ़ोटो देखीं')}. ${notes}` : notes);
    if (warnings.length) setQualityWarning(warnings[0]);
    if (merged.length > 0) {
      const saved = onAddScan({
        image_ref: okPhotos[0].thumbnail,
        overall_notes: okPhotos.length > 1 ? `${okPhotos.length} photos. ${notes}` : notes,
        quality_warning: warnings[0] ?? null,
        detected_items: merged as DetectedProduct[],
        section: section.trim() || undefined,
      });
      setCurrentScanId(saved.id);
    } else if (okPhotos.length) {
      setScanError(L('Photo mein koi saman pehchana nahi gaya. Shelf ke paas se, achhi roshni mein photo lein.', 'No products were recognised. Take photos closer to the shelf, in good light.', 'फ़ोटो में कोई सामान पहचाना नहीं गया। शेल्फ के पास से, अच्छी रोशनी में फ़ोटो लें।'));
    }
    setIsScanning(false);
  };

  const newProducts = currentScanResults.filter((d) => !d.matched_sku && d.status !== 'unknown' && !catalog.some((c) => c.name.toLowerCase() === d.name.toLowerCase()));
  const addToCatalog = (d: DetectedProduct) =>
    onAddProduct({
      name: d.name,
      category: 'General',
      low_stock_threshold: 10,
      stock_status: d.status,
      status_updated_at: new Date().toISOString(),
      aliases: [],
      unit: 'pcs',
      supplier_name: '',
      supplier_phone: '',
    });

  // Group detected products
  const grouped = {
    out: currentScanResults.filter((p) => p.status === 'out'),
    low: currentScanResults.filter((p) => p.status === 'low'),
    ok: currentScanResults.filter((p) => p.status === 'ok'),
    unknown: currentScanResults.filter((p) => p.status === 'unknown'),
  };

  // Add detected low/out item to reorder list
  const handleAddDetectedToReorder = (item: DetectedProduct) => {
    const matched = catalog.find((c) => c.id === item.matched_sku);
    onAddToReorder(
      matched
        ? {
            product_id: matched.id,
            product_name: matched.name,
            quantity: Math.max(1, matched.low_stock_threshold),
            unit: matched.unit,
            supplier_name: matched.supplier_name || 'Distributor',
            supplier_phone: matched.supplier_phone,
          }
        : {
            product_id: `adhoc-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            product_name: item.name,
            quantity: 1,
            unit: 'pack',
            supplier_name: 'Distributor (set karein)',
            supplier_phone: '',
          },
    );
  };

  // WhatsApp distributor order
  const handleSendWhatsAppOrder = (supplierPhone: string, supplierName: string, items: ReorderItem[]) => {
    const message = createDistributorOrderText(supplierName, profile.name, items);
    const url = createWhatsAppUrl(supplierPhone, message);
    if (url) window.open(url, '_blank', 'noopener');
  };

  // Download CSV
  const handleDownloadCsv = () => {
    const csvContent = onExportReorderCsv();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `Dukaan_Saathi_Order_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSaveNewSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkuName.trim()) return;

    onAddProduct({
      name: newSkuName.trim(),
      category: newSkuCategory,
      low_stock_threshold: Number(newSkuMin) || 5,
      stock_status: 'unknown',
      aliases: newSkuAliases.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean),
      unit: newSkuUnit,
      supplier_name: newSkuSupplier,
      supplier_phone: newSkuPhone,
    });

    setNewSkuName('');
    setNewSkuAliases('');
    setIsAddSkuOpen(false);
  };

  return (
    <div className="space-y-5 ">
      <PageHeader
        icon={Package}
        title={L('Stock aur catalog', 'Stock & catalog', 'स्टॉक और कैटलॉग')}
        subtitle={L(`${catalog.length} saman · shelf photo se AI stock check`, `${catalog.length} products · AI stock check from shelf photos`, `${catalog.length} सामान · शेल्फ़ फ़ोटो से AI स्टॉक चेक`)}
      />
      {/* Stock at a glance */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {([
          ['out', L('Khatam', 'Out of stock', 'ख़त्म'), counts.out, 'text-rose-600'],
          ['low', L('Kam stock', 'Low stock', 'कम स्टॉक'), counts.low, 'text-amber-700'],
          ['ok', L('Stock OK', 'In stock', 'स्टॉक ठीक'), counts.ok, 'text-emerald-700'],
          ['unknown', L('Check nahi hua', 'Not checked', 'चेक नहीं हुआ'), counts.unknown, 'text-gray-700'],
        ] as const).map(([k, label, n, tone]) => (
          <button
            key={k}
            onClick={() => {
              setCatFilter(k);
              setActiveTab('catalog');
            }}
            className={`ds-card p-4 text-left hover:shadow-[var(--shadow-raised)] transition-shadow ${tone}`}
          >
            <span className="text-[13px] font-semibold text-muted block">{label}</span>
            <span className="font-display text-2xl sm:text-[28px] font-extrabold tabular-nums leading-tight">{n}</span>
            <span className="text-xs text-muted block">{L('saman', 'items', 'सामान')}</span>
          </button>
        ))}
      </div>
      {pendingLow > 0 && (
        <div className="p-3 rounded-2xl bg-brand-900 text-white flex items-center justify-between gap-3 text-xs">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-wa shrink-0" />
            <span>
              <b>{pendingLow} item</b> kam/khatam hain aur abhi order list mein nahi.
            </span>
          </span>
          <button
            onClick={() => {
              onPopulateReorderFromLowStock();
              setActiveTab('reorder');
            }}
            className="px-3 py-1.5 rounded-xl bg-wa text-brand-900 font-black shrink-0"
          >
            Order list banao
          </button>
        </div>
      )}

      {/* What changed since the previous photo */}
      {latestChanges.some((c) => c.trend === 'worse' || c.trend === 'better') && (
        <div className="ds-card p-3.5 text-xs">
          <p className="font-extrabold text-brand-900 mb-1.5">{L('Pichli photo se badlav', 'Changes since last photo', 'पिछली फ़ोटो से बदलाव')}</p>
          <ul className="space-y-1">
            {latestChanges
              .filter((c) => c.trend === 'worse' || c.trend === 'better')
              .map((c) => (
                <li key={c.name} className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{c.name}</span>
                  <span className={`font-bold ${c.trend === 'worse' ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {c.previous ? STATUS_LABEL[c.previous] : '?'} → {STATUS_LABEL[c.current]}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Sub-tabs */}
      <Segmented
        value={activeTab}
        onChange={setActiveTab}
        className="w-full sm:w-auto"
        options={[
          { value: 'scan', label: L('Shelf scanner', 'Shelf scanner', 'शेल्फ़ स्कैनर'), icon: Camera },
          { value: 'reorder', label: L(`Reorder list${reorderList.length ? ` (${reorderList.length})` : ''}`, `Reorder list${reorderList.length ? ` (${reorderList.length})` : ''}`, `रीऑर्डर लिस्ट${reorderList.length ? ` (${reorderList.length})` : ''}`), icon: ShoppingCart },
          { value: 'catalog', label: L(`Catalog (${catalog.length})`, `Catalog (${catalog.length})`, `कैटलॉग (${catalog.length})`), icon: Package },
          { value: 'history', label: L(`Scan history (${scans.length})`, `Scan history (${scans.length})`, `स्कैन इतिहास (${scans.length})`), icon: History },
        ]}
      />

      {/* TAB 1: SHELF SCANNER */}
      {activeTab === 'scan' && (
        <div className="space-y-5">
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" /> {t.disclaimer} Jo pata hai woh Catalog mein seedha "Khatam / Kam / OK" daba ke bhi likh sakte hain.
          </p>
          {/* Which rack: photos of the same rack are compared with each other */}
          <div className="bg-white p-3 rounded-2xl border border-line flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <label className="font-bold text-ink shrink-0">{L('Kaunsa rack / section?', 'Which rack / section?', 'कौन सा रैक / सेक्शन?')}</label>
            <input
              list="shelf-sections"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder={L('jaise: Masala rack, Counter ke peeche', 'e.g. Front rack, behind the counter', 'जैसे: मसाला रैक, काउंटर के पीछे')}
              className="flex-1 p-2 rounded-lg border border-line-strong"
            />
            <datalist id="shelf-sections">
              {sections.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            <span className="text-[10px] text-muted">{L('Isi rack ki pichli photo se tulna hogi.', 'Compared with the last photo of this rack.', 'इसी रैक की पिछली फ़ोटो से तुलना होगी।')}</span>
          </div>

          {/* Action Row: Camera / Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => cameraInputRef.current?.click()}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-r from-brand-900 to-brand text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-md active:scale-98 transition-all"
            >
              <Camera className="w-5 h-5 text-wa" />
              <span>{photos.length ? L('Aur photo lein', 'Take another photo', 'और फ़ोटो लें') : t.btnCapture}</span>
            </button>
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files;
                addPhotos(f).finally(() => (e.target.value = ''));
              }}
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="py-3.5 px-4 rounded-2xl bg-white hover:bg-emerald-50 text-brand-900 font-bold text-sm flex items-center justify-center gap-2.5 border border-line-strong shadow-xs active:scale-98 transition-all"
            >
              <Upload className="w-5 h-5 text-brand" />
              <span>{L('Photos chunein (ek se zyada)', 'Choose photos (many)', 'फ़ोटो चुनें (एक से ज़्यादा)')}</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const f = e.target.files;
                addPhotos(f).finally(() => (e.target.value = ''));
              }}
            />
          </div>

          {photos.length > 0 && (
            <div className="bg-white p-3 rounded-2xl border border-line space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-ink">
                  {L(`${photos.length} photo`, `${photos.length} photos`, `${photos.length} फ़ोटो`)} • {L('ek rack ki alag-alag photo bhi chalegi', 'different racks are fine', 'अलग-अलग रैक भी चलेंगे')}
                </p>
                <button onClick={() => { setPhotos([]); setViewPhotoId(null); }} className="text-[11px] font-bold text-rose-600">
                  {L('Sab hatao', 'Clear all', 'सब हटाएँ')}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {photos.map((ph, i) => (
                  <div key={ph.id} className={`relative shrink-0 w-20 h-20 rounded-xl overflow-hidden border-2 ${viewPhotoId === ph.id ? 'border-wa' : 'border-transparent'}`}>
                    <button onClick={() => { setViewPhotoId(ph.id); setCurrentScanImage(ph.preview); }} className="w-full h-full" aria-label={`Photo ${i + 1}`}>
                      <img src={ph.thumbnail} alt="" className="w-full h-full object-cover" />
                    </button>
                    <span className={`absolute bottom-0 inset-x-0 text-[9px] font-black text-center py-0.5 ${ph.state === 'done' ? 'bg-emerald-600 text-white' : ph.state === 'error' ? 'bg-rose-600 text-white' : ph.state === 'checking' ? 'bg-amber-400 text-black' : 'bg-black/60 text-white'}`}>
                      {ph.state === 'done' ? `✓ ${ph.products.length}` : ph.state === 'error' ? L('Fail', 'Failed', 'फ़ेल') : ph.state === 'checking' ? '...' : `#${i + 1}`}
                    </span>
                    {!isScanning && (
                      <button onClick={() => removePhoto(ph.id)} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center" aria-label="Hatao">
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {photos.some((p) => p.state === 'waiting' || p.state === 'error') && (
                <button
                  onClick={analysePhotos}
                  disabled={isScanning}
                  className="w-full py-3 rounded-xl bg-wa text-brand-900 font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  {isScanning
                    ? L(`Check ho raha hai (${photos.filter((p) => p.state === 'done').length + 1}/${photos.length})...`, `Checking (${photos.filter((p) => p.state === 'done').length + 1}/${photos.length})...`, `जाँच हो रही है...`)
                    : L(`AI se check karein (${photos.filter((p) => p.state !== 'done').length} photo)`, `Check with AI (${photos.filter((p) => p.state !== 'done').length} photos)`, `एआई से जाँचें (${photos.filter((p) => p.state !== 'done').length} फ़ोटो)`)}
                </button>
              )}
            </div>
          )}

          {/* Camera Tips card */}
          <div className="p-3 bg-emerald-50/70 border border-line rounded-xl text-xs text-emerald-950 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-wa shrink-0" />
            <p>{t.cameraTips}</p>
          </div>

          {/* Quality Warning if flagged by Gemini */}
          {scanError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <p>{scanError}</p>
            </div>
          )}
          {qualityWarning && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <p>Photo warning: {qualityWarning}. Behtar results ke liye dobara kheenchein.</p>
            </div>
          )}

          {/* Scanner Visual Container */}
          {(viewPhoto?.preview ?? currentScanImage) && (
            <div className="ds-card p-4">
              <div className="relative rounded-2xl overflow-hidden bg-black max-h-[380px] flex items-center justify-center">
                <img
                  src={viewPhoto?.preview ?? currentScanImage ?? ''}
                  alt="Shelf Scan"
                  className="w-full h-auto object-contain max-h-[380px]"
                />

                {/* Scanning active animation line */}
                {isScanning && (
                  <div className="absolute inset-0 bg-brand-900/40 backdrop-blur-xs flex flex-col items-center justify-center text-white">
                    <div className="w-12 h-12 rounded-full border-4 border-wa border-t-transparent animate-spin mb-3" />
                    <p className="text-sm font-bold">{t.scanning}</p>
                    <p className="text-xs text-emerald-200">{L('Khali jagah aur kam stock dhoondh raha hai', 'Detecting shelf gaps & low stock', 'खाली जगह और कम स्टॉक ढूँढ रहा है')}</p>
                  </div>
                )}

                {/* Normalized Bounding Box Overlays */}
                {!isScanning &&
                  (viewPhoto ? viewPhoto.products : currentScanResults).map((item, idx) => {
                    if (!item.box_2d) return null;
                    const [ymin, xmin, ymax, xmax] = item.box_2d;
                    const isOut = item.status === 'out';
                    const isLow = item.status === 'low';

                    return (
                      <div
                        key={idx}
                        className={`absolute border-2 pointer-events-none rounded-lg flex items-start p-1 ${
                          isOut
                            ? 'border-rose-500 bg-rose-500/20'
                            : isLow
                            ? 'border-amber-400 bg-amber-400/20'
                            : 'border-emerald-400 bg-emerald-400/10'
                        }`}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          height: `${(ymax - ymin) / 10}%`,
                          width: `${(xmax - xmin) / 10}%`,
                        }}
                      >
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-black/80 text-white shadow-xs">
                          {item.name.split(' ')[0]} ({item.status.toUpperCase()})
                        </span>
                      </div>
                    );
                  })}
              </div>

              {/* Scan Notes */}
              {scanNotes && (
                <div className="mt-3.5 p-3 rounded-2xl bg-canvas border border-line text-xs">
                  <span className="font-bold text-brand-900 block mb-0.5">{L('AI ki jaanch', 'AI inspection summary', 'AI की जाँच')}:</span>
                  <p className="text-ink font-devanagari">{scanNotes}</p>
                </div>
              )}
            </div>
          )}

          {/* Detected Products Grouped Cards */}
          <div className="space-y-4">
            {/* Out of Stock Group */}
            {grouped.out.length + grouped.low.length > 0 && (
              <button
                onClick={() => {
                  [...grouped.out, ...grouped.low].forEach((it) => handleAddDetectedToReorder(it));
                  setActiveTab('reorder');
                }}
                className="w-full py-2.5 rounded-xl bg-brand-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Sab khatam/kam items ({grouped.out.length + grouped.low.length}) reorder list mein daalein
              </button>
            )}

            {grouped.out.length > 0 && (
              <div className="bg-rose-50/70 p-4 rounded-2xl border border-rose-200">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                    <h4 className="text-xs font-black text-rose-900 uppercase tracking-wider">
                      {t.statusOut} ({grouped.out.length} Items)
                    </h4>
                  </div>
                </div>
                <div className="space-y-2">
                  {grouped.out.map((item, idx) => {
                    const change = currentScanId ? compareWithPreviousScan(currentScanId, item.name, item.matched_sku) : null;
                    const comparison = change && change.previous
                      ? { label: change.trend === 'same' ? `Pichli photo jaisa (${STATUS_LABEL[change.current]})` : `Pehle ${STATUS_LABEL[change.previous]}, ab ${STATUS_LABEL[change.current]}`, changed: change.trend !== 'same' }
                      : null;
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-white border border-rose-200 flex items-center justify-between shadow-2xs text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-ink">{item.name}</span>
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md">
                              {Math.round(item.confidence * 100)}% match
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5">{item.note}</p>
                          {comparison && (
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded mt-1 inline-block">
                              {comparison.label}
                            </span>
                          )}
                        </div>

                        <button
                          onClick={() => handleAddDetectedToReorder(item)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 shadow-xs"
                        >
                          + Reorder
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Low Stock Group */}
            {grouped.low.length > 0 && (
              <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber" />
                    <h4 className="text-xs font-black text-amber-900 uppercase tracking-wider">
                      {t.statusLow} ({grouped.low.length} Items)
                    </h4>
                  </div>
                </div>
                <div className="space-y-2">
                  {grouped.low.map((item, idx) => {
                    const change = currentScanId ? compareWithPreviousScan(currentScanId, item.name, item.matched_sku) : null;
                    const comparison = change && change.previous
                      ? { label: change.trend === 'same' ? `Pichli photo jaisa (${STATUS_LABEL[change.current]})` : `Pehle ${STATUS_LABEL[change.previous]}, ab ${STATUS_LABEL[change.current]}`, changed: change.trend !== 'same' }
                      : null;
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-white border border-amber-200 flex items-center justify-between shadow-2xs text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-ink">{item.name}</span>
                            <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                              {Math.round(item.confidence * 100)}% match
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5">{item.note}</p>
                          {comparison && (
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded mt-1 inline-block">
                              {comparison.label}
                            </span>
                          )}
                        </div>

                        <button
                          onClick={() => handleAddDetectedToReorder(item)}
                          className="px-3 py-1.5 rounded-xl bg-amber hover:bg-amber-dark text-brand-900 font-bold text-xs shrink-0 shadow-xs"
                        >
                          + Reorder
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {newProducts.length > 0 && (
              <div className="bg-sky-50/70 p-4 rounded-2xl border border-sky-200">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h4 className="text-xs font-black text-sky-900 uppercase tracking-wider">
                    {L(`Naye saman mile (${newProducts.length}) — catalog mein nahi`, `New products found (${newProducts.length}) — not in catalog`, `नए सामान मिले (${newProducts.length}) — कैटलॉग में नहीं`)}
                  </h4>
                  <button onClick={() => newProducts.forEach(addToCatalog)} className="px-3 py-1.5 rounded-xl bg-sky-700 text-white text-[11px] font-black shrink-0">
                    {L('Sab jodein', 'Add all', 'सब जोड़ें')}
                  </button>
                </div>
                <ul className="divide-y divide-sky-100 bg-white rounded-xl border border-sky-100">
                  {newProducts.map((d) => (
                    <li key={d.name} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0">
                        <b className="text-ink">{d.name}</b>
                        <span className={`ml-2 text-[10px] font-black ${d.status === 'out' ? 'text-rose-600' : d.status === 'low' ? 'text-amber-700' : 'text-emerald-700'}`}>{STATUS_LABEL[d.status]}</span>
                      </span>
                      <button onClick={() => addToCatalog(d)} className="px-2.5 py-1 rounded-lg border border-sky-200 text-sky-800 font-bold shrink-0">
                        + {L('Catalog', 'Catalog', 'कैटलॉग')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* OK Stock Group */}
            {grouped.ok.length > 0 && (
              <div className="bg-emerald-50/50 p-4 rounded-2xl border border-line">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle2 className="w-4 h-4 text-brand" />
                  <h4 className="text-xs font-black text-emerald-950 uppercase tracking-wider">
                    {t.statusOk} ({grouped.ok.length} Items)
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {grouped.ok.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-white border border-line text-xs flex justify-between items-center"
                    >
                      <span className="font-bold text-ink truncate">{item.name}</span>
                      <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                        Full Stock
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REORDER LIST BUILDER */}
      {activeTab === 'reorder' && (
        <div className="ds-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-brand-900">{t.reorderList}</h3>
              <p className="text-xs text-muted">
                Supplier-wise order: WhatsApp par bhejo → saman aane par "Saman aa gaya" dabao
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onPopulateReorderFromLowStock}
                className="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-900 text-xs font-bold transition-all"
              >
                + Sab kam/khatam items jodo
              </button>
              {reorderList.length > 0 && (
                <button
                  onClick={handleDownloadCsv}
                  className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold"
                  title={L('CSV download', 'Download CSV', 'CSV डाउनलोड')}
                >
                  <Download className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Grouped by Supplier */}
          {reorderList.length > 0 ? (
            <div className="space-y-4">
              {/* Unique suppliers */}
              {Array.from(new Set(reorderList.map((i) => i.supplier_name))).map((supplier) => {
                const supplierItems = reorderList.filter((i) => i.supplier_name === supplier);
                const supplierPhone = supplierItems[0]?.supplier_phone || '';

                return (
                  <div
                    key={supplier}
                    className="p-4 rounded-2xl bg-canvas border border-line space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-extrabold text-brand-900">{supplier}</h4>
                        {supplierPhone ? (
                          <p className="text-[11px] text-muted">Mobile: +91 {supplierPhone}</p>
                        ) : (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="tel"
                              inputMode="numeric"
                              value={phoneDraft[supplier] ?? ''}
                              onChange={(e) => setPhoneDraft((d) => ({ ...d, [supplier]: e.target.value }))}
                              placeholder={L('Supplier ka WhatsApp no.', 'Supplier WhatsApp no.', 'सप्लायर का व्हाट्सऐप नंबर')}
                              aria-label={`${supplier} ka number`}
                              className="w-40 px-2 py-1 rounded-lg border border-line-strong text-[11px]"
                            />
                            <button
                              onClick={() => {
                                const d = (phoneDraft[supplier] ?? '').replace(/\D/g, '').slice(-10);
                                if (!/^[6-9]\d{9}$/.test(d)) return alert(L('10 ank ka mobile number daaliye', 'Enter a 10-digit mobile number', '10 अंक का मोबाइल नंबर डालिए'));
                                onSetSupplierPhone(supplier, d);
                              }}
                              className="px-2 py-1 rounded-lg bg-brand-900 text-white text-[11px] font-bold"
                            >
                              Save
                            </button>
                          </div>
                        )}
                        {(() => {
                          const known = supplierItems.filter((i) => costOf(i.product_id));
                          if (!known.length) return null;
                          const total = known.reduce((s, i) => s + (costOf(i.product_id) ?? 0) * i.quantity, 0);
                          return (
                            <p className="text-[11px] font-bold text-brand-900 mt-0.5">
                              Andaazan kharcha: {formatPaise(total)}
                              {known.length < supplierItems.length ? ` (${known.length}/${supplierItems.length} item ka rate pata)` : ''}
                            </p>
                          );
                        })()}
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        {supplierItems.some((i) => i.status === 'ordered') && (
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                            Order bheja •{' '}
                            {new Date(supplierItems.find((i) => i.ordered_at)?.ordered_at ?? Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </span>
                        )}
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => {
                              handleSendWhatsAppOrder(supplierPhone, supplier, supplierItems);
                              onMarkSupplierOrdered(supplier);
                            }}
                            disabled={!supplierPhone}
                            title={supplierPhone ? '' : 'Catalog mein supplier ka number daaliye'}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-wa hover:bg-wa-dark text-brand-900 font-bold text-xs shadow-xs disabled:opacity-40"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>{supplierItems.some((i) => i.status === 'ordered') ? 'Phir bhejo' : 'WhatsApp order'}</span>
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`${supplier} ka saman aa gaya? Yeh items "Stock OK" ho jayenge aur order history mein chale jayenge.`)) onMarkSupplierReceived(supplier);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-brand-900 font-bold text-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Saman aa gaya
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {supplierItems.map((item) => (
                        <div
                          key={item.product_id}
                          className="p-2.5 rounded-xl bg-white border border-line flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-ink truncate max-w-[200px]">
                            {item.product_name}
                          </span>

                          <div className="flex items-center gap-3">
                            {/* Quantity Stepper */}
                            <div className="flex items-center border border-line-strong rounded-lg overflow-hidden bg-gray-50">
                              <button
                                onClick={() =>
                                  onUpdateReorderQty(item.product_id, item.quantity - 1)
                                }
                                className="p-1 hover:bg-emerald-100 text-gray-700"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2.5 text-xs font-bold text-brand-900">
                                {item.quantity} {item.unit}
                              </span>
                              <button
                                onClick={() =>
                                  onUpdateReorderQty(item.product_id, item.quantity + 1)
                                }
                                className="p-1 hover:bg-emerald-100 text-gray-700"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <button
                              onClick={() => onRemoveFromReorder(item.product_id)}
                              className="text-gray-400 hover:text-rose-600 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-end pt-2">
                <button
                  onClick={onClearReorder}
                  className="text-xs text-rose-600 font-bold hover:underline"
                >
                  Clear All Orders
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 text-center bg-gray-50 rounded-2xl border border-gray-100 space-y-2">
              <Package className="w-8 h-8 text-gray-400 mx-auto" />
              <p className="text-sm font-bold text-ink">{L('Reorder list khali hai', 'Reorder list is empty', 'रीऑर्डर सूची खाली है')}</p>
              <p className="text-xs text-muted">
                {L('Scanner se ya catalog se low stock items add karein.', 'Add low-stock items from the scanner or catalog.', 'स्कैनर या कैटलॉग से कम स्टॉक वाले आइटम जोड़ें।')}
              </p>
            </div>
          )}

          {/* Past orders */}
          {orders.length > 0 && (
            <div className="pt-3 border-t border-line">
              <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2">Pichle orders ({orders.length})</h4>
              <div className="space-y-2">
                {orders.slice(0, 15).map((o) => (
                  <div key={o.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{o.supplier_name}</p>
                      <p className="text-[10px] text-gray-500 truncate">
                        {o.items.length} item • {o.items.slice(0, 3).map((i) => i.product_name.split(' (')[0]).join(', ')}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        Bheja {new Date(o.ordered_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        {o.received_at ? ` • Aaya ${new Date(o.received_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}
                      </p>
                    </div>
                    <button onClick={() => onRepeatOrder(o.id)} className="px-3 py-1.5 rounded-lg bg-white border border-line-strong font-bold text-brand shrink-0">
                      Dobara order
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRODUCT CATALOG (25 SKUs) */}
      {activeTab === 'catalog' && (
        <div className="ds-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-brand-900">{t.catalogTab}</h3>
              <p className="text-xs text-muted">
                {L('Status photo se ya aapke button dabane se. "Order" = kitna mangwana, ginti nahi.', 'Status comes from photos or your taps. "Order" = how much to buy, not a count.', 'स्थिति फ़ोटो से या आपके बटन से। "ऑर्डर" = कितना मँगाना, गिनती नहीं।')}
              </p>
            </div>

            <button
              onClick={() => setIsAddSkuOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-900 text-white font-bold text-xs"
            >
              <Plus className="w-4 h-4" />
              <span>{L('Naya item', 'New item', 'नया आइटम')}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder={L('Item, category ya supplier dhoondhein', 'Search item, category or supplier', 'आइटम, कैटेगरी या सप्लायर खोजें')}
              className="flex-1 px-3 py-2 rounded-xl border border-line-strong text-xs"
            />
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar text-[11px] font-bold">
              {([
                ['all', `${L('Sab', 'All', 'सभी')} (${catalog.length})`],
                ['out', `${L('Khatam', 'Out', 'खत्म')} (${counts.out})`],
                ['low', `${L('Kam', 'Low', 'कम')} (${counts.low})`],
                ['ok', `OK (${counts.ok})`],
                ['unknown', `${L('Check nahi', 'Not checked', 'जाँचा नहीं')} (${counts.unknown})`],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setCatFilter(k)}
                  className={`px-3 py-1.5 rounded-xl whitespace-nowrap ${catFilter === k ? 'bg-brand-900 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {shownCatalog.length === 0 && <p className="text-xs text-gray-400 italic text-center py-6">{L('Is filter mein koi item nahi.', 'No items in this filter.', 'इस फ़िल्टर में कोई आइटम नहीं।')}</p>}

          {shownCatalog.length > 0 && (
            <ul className="rounded-2xl border border-line divide-y divide-line overflow-hidden">
              {shownCatalog.map((prod) => {
                const m = marginPct(prod);
                const rate = prod.price_paise ?? prod.mrp_paise;
                return (
                  <li key={prod.id} className="grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_auto_minmax(0,1.3fr)_auto] gap-x-4 gap-y-2 items-center px-4 py-3 hover:bg-surface-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-ink truncate">{prod.name}</p>
                      <p className="text-[11px] text-muted truncate">
                        {prod.category}
                        {prod.status_updated_at
                          ? ` • ${L('check', 'checked', 'जाँचा')} ${new Date(prod.status_updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                          : ` • ${L('abhi check nahi hua', 'not checked yet', 'अभी जाँचा नहीं')}`}
                      </p>
                    </div>
                    <div className="flex gap-1" role="group" aria-label={`${prod.name} stock`}>
                      {([
                        ['out', L('Khatam', 'Out', 'खत्म'), 'bg-rose-600 text-white', 'text-rose-700 border-rose-200'],
                        ['low', L('Kam', 'Low', 'कम'), 'bg-amber-500 text-white', 'text-amber-800 border-amber-200'],
                        ['ok', 'OK', 'bg-emerald-600 text-white', 'text-emerald-800 border-line-strong'],
                      ] as const).map(([st, label, on, off]) => (
                        <button
                          key={st}
                          onClick={() => setStatus(prod, st)}
                          aria-pressed={prod.stock_status === st}
                          className={`w-16 py-1.5 rounded-lg text-[11px] font-black border ${prod.stock_status === st ? `${on} border-transparent` : `bg-white ${off}`}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-gray-600 min-w-0">
                      <p className="truncate">
                        {rate ? `${L('Rate', 'Rate', 'रेट')} ${formatPaise(rate)}` : L('Rate nahi', 'No rate', 'रेट नहीं')}
                        {prod.mrp_paise && prod.price_paise && prod.price_paise !== prod.mrp_paise ? ` • MRP ${formatPaise(prod.mrp_paise)}` : ''}
                        {m !== null && <b className={m < 5 ? 'text-rose-600' : 'text-emerald-700'}> • {L('Munafa', 'Margin', 'मुनाफ़ा')} {m}%</b>}
                      </p>
                      <p className="truncate text-gray-400">
                        {prod.supplier_name || L('Supplier nahi', 'No supplier', 'सप्लायर नहीं')} • {L('Order', 'Order', 'ऑर्डर')} {prod.low_stock_threshold} {prod.unit}
                        {prod.expiry_date && (() => {
                          const t = expiryTime(prod.expiry_date);
                          if (t === null) return null;
                          const days = Math.floor((t - Date.now()) / 86_400_000);
                          return (
                            <b className={days < 0 ? 'text-red-600' : days <= 60 ? 'text-amber-700' : 'text-gray-500'}>
                              {' • '}
                              {days < 0 ? L('Expire ho gaya', 'Expired', 'एक्सपायर') : `${L('Exp', 'Exp', 'एक्स.')} ${prod.expiry_date}`}
                            </b>
                          );
                        })()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 md:justify-end">
                      <button
                        onClick={() =>
                          onAddToReorder({
                            product_id: prod.id,
                            product_name: prod.name,
                            quantity: Math.max(1, prod.low_stock_threshold),
                            unit: prod.unit,
                            supplier_name: prod.supplier_name,
                            supplier_phone: prod.supplier_phone,
                          })
                        }
                        disabled={inList.has(prod.id)}
                        className="px-3 py-1.5 rounded-lg bg-brand-50 text-brand-900 text-[11px] font-black disabled:bg-gray-100 disabled:text-gray-400"
                      >
                        {inList.has(prod.id) ? `✓ ${L('List mein', 'In list', 'लिस्ट में')}` : `+ ${L('Order', 'Order', 'ऑर्डर')}`}
                      </button>
                      <button onClick={() => setEditingProduct(prod)} className="px-3 py-1.5 rounded-lg border border-line-strong text-[11px] font-bold text-brand flex items-center gap-1">
                        <Edit2 className="w-3 h-3" /> {L('Badlo', 'Edit', 'बदलें')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {editingProduct && (
        <ProductEditModal
          product={editingProduct}
          showExpiry={businessUi(profile.business_type).expiry}
          onClose={() => setEditingProduct(null)}
          onSave={(patch) => {
            onUpdateProduct(editingProduct.id, patch);
            setEditingProduct(null);
          }}
        />
      )}

      {/* TAB 4: SCAN HISTORY */}
      {activeTab === 'history' && (
        <div className="ds-card p-5 space-y-4">
          <h3 className="text-base font-extrabold text-brand-900">{t.historyTab}</h3>

          <div className="space-y-3">
            {scans.map((scan) => (
              <div
                key={scan.id}
                className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={scan.image_ref}
                    alt="Scan thumbnail"
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-gray-200"
                  />
                  <div>
                    <span className="text-xs font-extrabold text-ink block">
                      Scan: {new Date(scan.created_at).toLocaleString()}
                    </span>
                    <p className="text-[11px] text-muted mt-0.5 line-clamp-2">
                      {scan.overall_notes}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xs font-bold text-brand-900 block">
                    {scan.section ? <span className="font-bold text-brand">{scan.section} • </span> : null}
                    {scan.detected_items.length} items check kiye •{' '}
                    {scan.detected_items.filter((d) => d.status === 'out' || d.status === 'low').length} khatam/kam
                  </span>
                  <button
                    onClick={() => {
                      setCurrentScanImage(scan.image_ref);
                      setCurrentScanResults(scan.detected_items);
                      setCurrentScanId(scan.id);
                      setScanNotes(scan.overall_notes);
                      setActiveTab('scan');
                    }}
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    View Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add SKU Modal */}
      {isAddSkuOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveNewSku}
            className="bg-white w-full max-w-sm rounded-3xl shadow-xl overflow-hidden border border-line p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-brand-900">{L('Naya item jodein', 'Add new item', 'नया आइटम जोड़ें')}</h3>
              <button
                type="button"
                onClick={() => setIsAddSkuOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Item ka naam', 'Item name', 'आइटम का नाम')}</label>
              <input
                type="text"
                required
                value={newSkuName}
                onChange={(e) => setNewSkuName(e.target.value)}
                placeholder={L('jaise Haldiram Bhujia 1kg', 'e.g. Haldiram Bhujia 1kg', 'जैसे हल्दीराम भुजिया 1kg')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Dusre naam (comma se)', 'Other names (comma separated)', 'दूसरे नाम (कॉमा से)')}</label>
              <input
                type="text"
                value={newSkuAliases}
                onChange={(e) => setNewSkuAliases(e.target.value)}
                placeholder={L('jaise bhujia, namkeen', 'e.g. bhujia, namkeen', 'जैसे भुजिया, नमकीन')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">{L('Kitna mangana', 'Reorder qty', 'कितना मँगाना')}</label>
                <input
                  type="number"
                  value={newSkuMin}
                  onChange={(e) => setNewSkuMin(Number(e.target.value) || 5)}
                  className="w-full p-2.5 rounded-xl border border-line-strong text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">{L('Unit', 'Unit', 'इकाई')}</label>
                <input
                  type="text"
                  value={newSkuUnit}
                  onChange={(e) => setNewSkuUnit(e.target.value)}
                  placeholder="pkts / kg / pouches"
                  className="w-full p-2.5 rounded-xl border border-line-strong text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">{L('Supplier / Distributor', 'Supplier / distributor', 'सप्लायर / डिस्ट्रीब्यूटर')}</label>
              <input
                type="text"
                value={newSkuSupplier}
                onChange={(e) => setNewSkuSupplier(e.target.value)}
                placeholder={L('Supplier ka naam', 'Supplier name', 'सप्लायर का नाम')}
                className="w-full p-2.5 rounded-xl border border-line-strong text-xs"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-brand-900 text-white font-bold text-xs"
              >
                {L('Item save karein', 'Save item', 'आइटम सेव करें')}
              </button>
              <button
                type="button"
                onClick={() => setIsAddSkuOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-600 font-bold text-xs"
              >
                {L('Cancel', 'Cancel', 'रद्द करें')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
