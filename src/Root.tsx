/**
 * Decides what to show: the login screen, the shop app (logged in or demo) or the admin dashboard (/admin).
 * For a logged-in shop the khata is loaded from the server into the browser cache before the app starts,
 * and the app then saves changes back (see useShopSync in App.tsx).
 */
import React, { useCallback, useEffect, useState } from 'react';
import App from './App';
import { AdminApp } from './admin/AdminApp';
import { LoginScreen } from './components/auth/LoginScreen';
import { StatementPage } from './components/statement/StatementPage';
import { BillPage } from './components/bills/BillPage';
import { PayPage } from './components/statement/PayPage';
import { JoinPage } from './components/join/JoinPage';
import { LegalPage } from './components/legal/LegalPage';
import { account, ApiError, Me, PublicShop } from './services/account';
import { clearLocalData, hasUnsynced, LAST_SHOP_KEY, localOwner, readLocalData, setLocalOwner, writeLocalData } from './lib/storage';
import { initialProducts, initialShopProfile } from './utils/seedData';
import { isBusinessType, preloginLang, SIGNUP_BUSINESS_KEY, starterCatalog } from './lib/business';
import { pick } from './lib/i18n';
import { computeAccess } from './lib/access';
import { PremiumScreen } from './components/premium/PremiumScreen';

/** Business type picked during signup on this phone (read once for the new account's first load). */
function takeSignupBusiness() {
  try {
    const v = localStorage.getItem(SIGNUP_BUSINESS_KEY);
    localStorage.removeItem(SIGNUP_BUSINESS_KEY);
    return isBusinessType(v) ? v : 'kirana';
  } catch {
    return 'kirana';
  }
}

type View =
  | { kind: 'loading' }
  | { kind: 'login'; signupAllowed: boolean; apiError: string | null }
  | { kind: 'demo' }
  | { kind: 'shop'; shop: PublicShop }
  | { kind: 'locked'; shop: PublicShop }
  | { kind: 'admin' };

const DEMO_FLAG = 'ds_demo';
const isAdminPath = () => window.location.pathname.startsWith('/admin');

/** Empty khata for a brand-new shop account (the catalog starts with common items, status unknown). */
function freshShopData(shop: PublicShop) {
  const businessType = takeSignupBusiness();
  const lang = preloginLang();
  return {
    profile: {
      ...initialShopProfile,
      id: shop.id,
      name: shop.name,
      owner: shop.owner,
      owner_phone: shop.phone,
      upi_id: shop.upi_id,
      created_at: shop.created_at,
      consent_accepted: false,
      address: '',
      business_type: businessType,
      language: lang,
      reminder_settings: { ...initialShopProfile.reminder_settings, language: lang },
    },
    customers: [],
    transactions: [],
    reminders: [],
    catalog: starterCatalog(businessType, shop.id, initialProducts),
    scans: [],
    reorder: [],
  };
}

/** Put the shop's server copy into the browser cache. Returns false if loading failed. */
async function hydrateShop(shop: PublicShop): Promise<void> {
  // Offline queue: changes made without signal on this phone win; the app uploads them on start.
  if (localOwner() === shop.id && hasUnsynced() && readLocalData()) {
    rememberShop(shop);
    return;
  }
  const { data } = await account.loadData();
  if (data) {
    writeLocalData(data);
  } else if (!(localOwner() === shop.id && readLocalData())) {
    clearLocalData();
    writeLocalData(freshShopData(shop));
  }
  setLocalOwner(shop.id);
  rememberShop(shop);
}

function rememberShop(shop: PublicShop) {
  try {
    localStorage.setItem(LAST_SHOP_KEY, JSON.stringify(shop));
  } catch {
    // ignore
  }
}

/** The shop this phone was last logged in as, if its khata is cached here (for opening without signal). */
function cachedShop(): PublicShop | null {
  try {
    const shop = JSON.parse(localStorage.getItem(LAST_SHOP_KEY) ?? 'null') as PublicShop | null;
    return shop && localOwner() === shop.id && readLocalData() ? shop : null;
  } catch {
    return null;
  }
}

/**
 * The app itself is never locked any more: after the trial a shop moves to the free plan (khata, reminders,
 * bills). Only premium features ask for premium. Kept for reference by older cached sessions.
 */
function isLocked(_shop: PublicShop): boolean {
  return false;
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function premiumOver(shop: PublicShop): boolean {
  const access = shop.access ?? computeAccess({ status: shop.status, created_at: shop.created_at, trial_ends_at: shop.trial_ends_at, premium_until: shop.premium_until });
  if (!shop.access) return !access.allowed;
  // A cached copy can be stale: re-check its dates against today's clock.
  return !shop.access.allowed || !computeAccess({ status: shop.status, created_at: shop.created_at, trial_ends_at: shop.access.trial_ends_at, premium_until: shop.access.premium_until }).allowed;
}

export default function Root() {
  // Customer statement links (/s/<token>) open without any login.
  const statementMatch = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)\/?$/);
  if (statementMatch) return <StatementPage token={statementMatch[1]} />;
  const billMatch = window.location.pathname.match(/^\/b\/([A-Za-z0-9_-]+)\/?$/);
  if (billMatch) return <BillPage token={billMatch[1]} />;
  const payMatch = window.location.pathname.match(/^\/p\/([A-Za-z0-9_-]+)\/?$/);
  if (payMatch) return <PayPage token={payMatch[1]} />;
  const joinMatch = window.location.pathname.match(/^\/j\/([A-Za-z0-9_-]+)\/?$/);
  if (joinMatch) return <JoinPage token={joinMatch[1]} />;
  if (/^\/privacy\/?$/.test(window.location.pathname)) return <LegalPage kind="privacy" />;
  if (/^\/terms\/?$/.test(window.location.pathname)) return <LegalPage kind="terms" />;
  return <ShopRoot />;
}

function ShopRoot() {
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [loadError, setLoadError] = useState<string | null>(null);

  const enterDemo = useCallback(() => {
    if (localOwner() !== 'demo') {
      clearLocalData();
      setLocalOwner('demo');
    }
    try {
      sessionStorage.setItem(DEMO_FLAG, '1');
    } catch {
      // ignore
    }
    setView({ kind: 'demo' });
  }, []);

  const handleMe = useCallback(
    async (me: Me) => {
      if (me.role === 'admin') {
        if (!isAdminPath()) window.history.replaceState(null, '', '/admin');
        setView({ kind: 'admin' });
        return;
      }
      if (me.role === 'shop') {
        if (isAdminPath()) window.history.replaceState(null, '', '/');
        try {
          setView({ kind: 'loading' });
          await hydrateShop(me.shop);
          try {
            sessionStorage.removeItem(DEMO_FLAG);
          } catch {
            // ignore
          }
          setView({ kind: isLocked(me.shop) ? 'locked' : 'shop', shop: me.shop });
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : pick(preloginLang(), 'Data load nahi hua', 'Could not load your data', 'डेटा लोड नहीं हुआ'));
          setView({ kind: 'login', signupAllowed: true, apiError: null });
        }
        return;
      }
      let demo = false;
      try {
        demo = sessionStorage.getItem(DEMO_FLAG) === '1';
      } catch {
        // ignore
      }
      if (demo && !isAdminPath()) return enterDemo();
      setView({ kind: 'login', signupAllowed: me.signupAllowed !== false, apiError: null });
    },
    [enterDemo],
  );

  useEffect(() => {
    account
      .me()
      .then(handleMe)
      .catch((err) => {
        // No signal but this phone has the shop's khata: open it offline; changes upload later.
        const offlineShop = err instanceof ApiError && err.status === 0 ? cachedShop() : null;
        if (offlineShop && !isAdminPath()) {
          setView({ kind: isLocked(offlineShop) ? 'locked' : 'shop', shop: offlineShop });
          return;
        }
        const msg =
          err instanceof ApiError && err.status !== 401
            ? pick(
                preloginLang(),
                'Server se connect nahi ho paya, isliye login abhi kaam nahi karega. Thodi der baad koshish karein.',
                'Could not reach the server, so login will not work right now. Please try again in a while.',
                'सर्वर से कनेक्ट नहीं हो पाया, इसलिए लॉगिन अभी काम नहीं करेगा। थोड़ी देर बाद कोशिश करें।',
              )
            : null;
        setView({ kind: 'login', signupAllowed: true, apiError: msg });
      });
  }, [handleMe]);

  const logout = useCallback(async () => {
    try {
      await account.logout();
    } catch {
      // ignore: the cookie may already be gone
    }
    clearLocalData();
    try {
      sessionStorage.removeItem(DEMO_FLAG);
    } catch {
      // ignore
    }
    window.location.href = isAdminPath() ? '/admin' : '/';
  }, []);

  if (view.kind === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-sm font-bold text-brand">
        {pick(preloginLang(), 'Dukaan Saathi khul raha hai...', 'Opening Dukaan Saathi...', 'दुकान साथी खुल रहा है...')}
      </div>
    );
  }
  if (view.kind === 'admin') return <AdminApp onLogout={logout} />;
  if (view.kind === 'login') {
    return (
      <LoginScreen
        variant={isAdminPath() ? 'admin' : 'shop'}
        signupAllowed={view.signupAllowed}
        apiError={view.apiError ?? loadError}
        onLoggedIn={handleMe}
      />
    );
  }
  if (view.kind === 'demo') return <App mode="demo" onLogout={logout} />;
  if (view.kind === 'locked') return <PremiumScreen shop={view.shop} lang={readLocalData()?.profile?.language ?? preloginLang()} onLogout={logout} />;
  return <App key={view.shop.id} mode="shop" shop={view.shop} onLogout={logout} />;
}
