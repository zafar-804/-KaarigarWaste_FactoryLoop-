import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Package,
  Plus,
  Search,
  ShieldAlert,
  UserCircle2,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import {
  KARACHI_ZONES,
  SCRAP_CATEGORIES,
  type KarachiZone,
  type ScrapCategory,
  formatCountdown,
  formatKg,
  formatPkr,
  roleLabel,
  statusLabel,
} from './lib/domain.ts';
import type {
  ActiveTab,
  EnrichedReceipt,
  MarketLot,
  MarketUser,
  MarketplacePayload,
} from './types/marketplace.ts';
import { PostLotModal } from './components/PostLotModal.tsx';
import { LotDetailDrawer } from './components/LotDetailDrawer.tsx';
import { ReceiptModal } from './components/ReceiptModal.tsx';
import { EsgCharts } from './components/EsgCharts.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';

const HERO_IMAGE = '/src/assets/images/hero_karachi_warehouse_1798143378094.jpg';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('marketplace');
  const [data, setData] = useState<MarketplacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<MarketUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [selectedZone, setSelectedZone] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('open');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<EnrichedReceipt | null>(null);
  const [showPostModal, setShowPostModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cardImgFailures, setCardImgFailures] = useState<Record<number, boolean>>({});

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  const loadMarketplace = useCallback(async () => {
    try {
      setFetchError('');
      const res = await fetch('/api/marketplace');
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || 'Could not load marketplace listings.');
      }
      setData(body as MarketplacePayload);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Network error loading marketplace.');
    } finally {
      setLoading(false);
    }
  }, []);

  const syncAccount = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const body = await res.json();
        setCurrentUser(body.user as MarketUser);
      }
    } catch {
      // Ignore silent sync error when unauthenticated
    }
  }, []);

  useEffect(() => {
    void loadMarketplace();
  }, [loadMarketplace]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        await syncAccount();
      } else {
        setCurrentUser(null);
      }
    });
    return () => unsub();
  }, [syncAccount]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      await syncAccount();
      await loadMarketplace();
      showToast('ok', 'Signed in successfully.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      showToast('err', msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setCurrentUser(null);
    showToast('ok', 'Signed out.');
  };

  const parseJsonError = async (res: Response, fallback: string) => {
    try {
      const body = await res.json();
      return body.error || fallback;
    } catch {
      return fallback;
    }
  };

  const handleCreateLot = async (payload: {
    title: string;
    category: ScrapCategory;
    subGrade: string;
    estimatedKg: number;
    zone: KarachiZone;
    pickupWindow: string;
    reserveRatePkr: number;
    bidDurationHours: number;
    notes: string;
  }) => {
    const res = await authFetch('/api/lots', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not publish lot.'));
    await loadMarketplace();
    showToast('ok', 'Scrap lot published to Karachi exchange.');
  };

  const handlePlaceBid = async (
    lotId: number,
    payload: { ratePerKg: number; pickupEta: string; depositPledgedPkr: number; notes: string },
  ) => {
    const res = await authFetch(`/api/lots/${lotId}/bids`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not place bid.'));
    await loadMarketplace();
    showToast('ok', 'Competitive bid recorded.');
  };

  const handleAwardBid = async (lotId: number, bidId: number) => {
    const res = await authFetch(`/api/lots/${lotId}/award`, {
      method: 'POST',
      body: JSON.stringify({ bidId }),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not award bid.'));
    await loadMarketplace();
    showToast('ok', 'Bid awarded. Competing bids rejected and pickup scheduled.');
  };

  const handleDispatch = async (
    pickupId: number,
    payload: { vehicleNo: string; driverName: string; status: 'dispatched' | 'at_weighbridge' },
  ) => {
    const res = await authFetch(`/api/pickups/${pickupId}/dispatch`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not update dispatch.'));
    await loadMarketplace();
    showToast('ok', 'Truck dispatch updated and moved to weighbridge queue.');
  };

  const handleWeigh = async (
    pickupId: number,
    payload: { grossKg: number; tareKg: number; disputeNote?: string },
  ) => {
    const res = await authFetch(`/api/pickups/${pickupId}/weigh`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not issue receipt.'));
    const body = await res.json();
    await loadMarketplace();
    const flag = body.receipt?.varianceFlag;
    showToast(
      flag === 'dispute_flag' ? 'err' : 'ok',
      flag === 'dispute_flag'
        ? 'Receipt flagged: weight variance exceeds ±5% tolerance. Routed to Auditor.'
        : 'Digital weighbridge receipt issued and ESG diversion logged.',
    );
  };

  const handleApproveReceipt = async (receiptId: number, resolutionNote: string) => {
    const res = await authFetch(`/api/receipts/${receiptId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ resolutionNote }),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not approve receipt.'));
    await loadMarketplace();
    setActiveReceipt(null);
    showToast('ok', 'Dispute approved and ESG diversion log released.');
  };

  const handleVerifyPartner = async (userId: number, verifiedStatus: 'verified' | 'pending' | 'suspended') => {
    const res = await authFetch(`/api/admin/users/${userId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verifiedStatus }),
    });
    if (!res.ok) {
      showToast('err', await parseJsonError(res, 'Could not update verification status.'));
      return;
    }
    await loadMarketplace();
    showToast('ok', `Partner verification updated to ${statusLabel(verifiedStatus)}.`);
  };

  const handleSaveProfile = async (payload: {
    companyName: string;
    ntnOrLicense: string;
    zone: string;
    phone: string;
    role?: 'generator' | 'recycler';
    depositTokenPkr?: number;
  }) => {
    const res = await authFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await parseJsonError(res, 'Could not save profile.'));
    const body = await res.json();
    setCurrentUser(body.user as MarketUser);
    await loadMarketplace();
    showToast('ok', 'Partner profile saved.');
  };

  const handleExportEsgCsv = () => {
    if (!data) return;
    const headers = ['Period', 'Seller', 'Category', 'Landfill_Diverted_kg', 'CO2e_Saved_kg', 'Receipt_ID'];
    const rows = data.esgLogs.map((row) => [
      row.period,
      `"${row.sellerName.replaceAll('"', '""')}"`,
      `"${row.category.replaceAll('"', '""')}"`,
      row.landfillDivertedKg,
      row.co2SavedEst,
      row.receiptId,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kaarigarwaste-esg-diversion-log.csv';
    link.click();
    URL.revokeObjectURL(url);
    showToast('ok', 'ESG diversion CSV downloaded.');
  };

  const filteredLots = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.lots.filter((lot) => {
      if (selectedZone !== 'All' && lot.zone !== selectedZone) return false;
      if (selectedCategory !== 'All' && lot.category !== selectedCategory) return false;
      if (selectedStatus !== 'All' && lot.status !== selectedStatus) return false;
      if (q) {
        const hay = `${lot.lotCode} ${lot.title} ${lot.category} ${lot.subGrade} ${lot.zone} ${lot.sellerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, selectedZone, selectedCategory, selectedStatus, searchQuery]);

  const selectedLot: MarketLot | null = useMemo(() => {
    if (!data || selectedLotId === null) return null;
    return data.lots.find((l) => l.id === selectedLotId) ?? null;
  }, [data, selectedLotId]);

  const receiptForSelectedLot: EnrichedReceipt | null = useMemo(() => {
    if (!data || !selectedLot?.pickup?.receipt) return null;
    const rid = selectedLot.pickup.receipt.id;
    return data.receipts.find((r) => r.id === rid) ?? null;
  }, [data, selectedLot]);

  const openPostLotFlow = () => {
    if (!currentUser) {
      void handleSignIn();
      return;
    }
    setShowPostModal(true);
  };

  const weighQueueLots = useMemo(
    () => (data?.lots ?? []).filter((l) => l.status === 'awarded' || l.status === 'in_transit'),
    [data],
  );

  const recyclerPartners = useMemo(
    () => (data?.users ?? []).filter((u) => u.role === 'recycler'),
    [data],
  );

  const flaggedReceipts = useMemo(
    () => (data?.receipts ?? []).filter((r) => r.varianceFlag === 'dispute_flag'),
    [data],
  );

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'marketplace', label: 'Marketplace' },
    { id: 'generator', label: 'Generator' },
    { id: 'recycler', label: 'Recycler' },
    { id: 'weighbridge', label: 'Weighbridge' },
    { id: 'audit', label: 'Audit' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-line">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('marketplace');
            }}
            className="text-xl font-semibold tracking-tight text-ink font-display whitespace-nowrap shrink-0"
          >
            KaarigarWaste
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-ink-muted">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-ink border-accent'
                    : 'text-ink-muted border-transparent hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            {currentUser && fbUser ? (
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
              >
                <UserCircle2 className="w-4 h-4" />
                <span className="max-w-[130px] truncate">{currentUser.companyName}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {authBusy ? 'Signing In...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Tab Row */}
      <div className="md:hidden border-b border-line bg-surface overflow-x-auto">
        <div className="flex items-center gap-1 px-4 py-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Toast */}
      {toast ? (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 text-xs font-medium rounded-md shadow-lg border ${
            toast.kind === 'ok'
              ? 'bg-ink text-white border-ink'
              : 'bg-danger text-white border-danger'
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      <main id="top" className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        {fetchError ? (
          <div className="px-4 py-3 text-sm text-danger bg-danger-soft border border-danger/20 rounded-md flex items-center justify-between gap-4">
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => void loadMarketplace()}
              className="text-xs font-medium underline whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* MARKETPLACE VIEW */}
        {activeTab === 'marketplace' ? (
          <>
            {/* Hero Exchange Banner */}
            <section className="relative rounded-lg overflow-hidden border border-line bg-ink min-h-[280px] lg:min-h-[310px] flex items-end">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Organized industrial recycling warehouse and weighbridge yard"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/25" />
              <div className="relative z-10 w-full p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="max-w-2xl space-y-2.5">
                  <p className="text-xs font-medium text-white/80">
                    FactoryLoop Exchange · SITE · Korangi · Landhi · Saddar · Zainab Market
                  </p>
                  <h1 className="text-3xl sm:text-4xl lg:text-[2.6rem] leading-[1.1] font-semibold text-white">
                    Direct B2B scrap trading with verified weighbridge receipts
                  </h1>
                  <p className="text-sm sm:text-[15px] text-white/85 max-w-xl leading-relaxed">
                    Connect Karachi factories and wholesale markets directly to licensed recycling plants through competitive bidding, ±5% variance checks, and audit-ready ESG logs.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={openPostLotFlow}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-ink bg-white rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Post Scrap Lot
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('weighbridge')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white border border-white/40 rounded-md hover:bg-white/10 transition-colors whitespace-nowrap"
                  >
                    Weighbridge Queue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Full-Width 4-Column Tabular KPI Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 border border-line rounded-lg bg-surface divide-y lg:divide-y-0 lg:divide-x divide-line">
              <div className="p-5">
                <span className="text-xs text-ink-soft block">Open Supply Volume</span>
                <span className="text-2xl font-mono font-semibold text-ink tabular-nums mt-1 block">
                  {loading ? '—' : formatKg(data?.stats.openVolumeKg ?? 0)}
                </span>
                <span className="text-xs text-ink-muted mt-0.5 block">
                  {data?.stats.openLotCount ?? 0} active lots in bidding
                </span>
              </div>
              <div className="p-5">
                <span className="text-xs text-ink-soft block">Settled Trade Value</span>
                <span className="text-2xl font-mono font-semibold text-ink tabular-nums mt-1 block">
                  {loading ? '—' : formatPkr(data?.stats.totalSettledPkr ?? 0)}
                </span>
                <span className="text-xs text-ink-muted mt-0.5 block">
                  Direct factory-to-plant payout
                </span>
              </div>
              <div className="p-5">
                <span className="text-xs text-ink-soft block">Landfill Diverted</span>
                <span className="text-2xl font-mono font-semibold text-accent tabular-nums mt-1 block">
                  {loading ? '—' : formatKg(data?.stats.totalDivertedKg ?? 0)}
                </span>
                <span className="text-xs text-ink-muted mt-0.5 block font-mono tabular-nums">
                  {formatKg(data?.stats.totalCo2SavedKg ?? 0)} CO2e avoided
                </span>
              </div>
              <div className="p-5">
                <span className="text-xs text-ink-soft block">Verified Buyers & Disputes</span>
                <span className="text-2xl font-mono font-semibold text-ink tabular-nums mt-1 block">
                  {loading ? '—' : `${data?.stats.verifiedRecyclers ?? 0} Plants`}
                </span>
                <span className="text-xs text-ink-muted mt-0.5 block">
                  {data?.stats.disputeCount ?? 0} weighbridge variance flagged
                </span>
              </div>
            </section>

            {/* Filter Toolbar */}
            <section className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-line pb-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['open', 'awarded', 'in_transit', 'disputed', 'completed', 'All'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSelectedStatus(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        selectedStatus === st
                          ? 'bg-ink text-white'
                          : 'bg-surface border border-line text-ink-muted hover:text-ink'
                      }`}
                    >
                      {st === 'All' ? 'All Lots' : statusLabel(st)}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-3.5 h-3.5 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search lot, grade, mill..."
                      aria-label="Search scrap lots"
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface border border-line rounded-md text-ink placeholder:text-ink-soft"
                    />
                  </div>
                  <select
                    value={selectedZone}
                    onChange={(e) => setSelectedZone(e.target.value)}
                    aria-label="Filter by Karachi zone"
                    className="px-3 py-1.5 text-xs bg-surface border border-line rounded-md text-ink"
                  >
                    <option value="All">All Zones</option>
                    {KARACHI_ZONES.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    aria-label="Filter by scrap category"
                    className="px-3 py-1.5 text-xs bg-surface border border-line rounded-md text-ink"
                  >
                    <option value="All">All Categories</option>
                    {SCRAP_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Scrap Lot Grid */}
              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="h-80 rounded-lg border border-line bg-surface animate-pulse" />
                  ))}
                </div>
              ) : filteredLots.length === 0 ? (
                <div className="py-16 px-6 text-center bg-surface border border-line rounded-lg space-y-3">
                  <p className="text-base font-semibold text-ink">No matching scrap lots</p>
                  <p className="text-xs text-ink-soft max-w-md mx-auto">
                    Adjust your zone, category, or status filters, or post a new bulk scrap lot from your facility.
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedZone('All');
                        setSelectedCategory('All');
                        setSelectedStatus('All');
                        setSearchQuery('');
                      }}
                      className="px-4 py-2 text-xs font-medium text-ink bg-surface-muted border border-line rounded-md hover:bg-line/50"
                    >
                      Reset Filters
                    </button>
                    <button
                      type="button"
                      onClick={openPostLotFlow}
                      className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover"
                    >
                      Post First Lot
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredLots.map((lot) => {
                    const cd = formatCountdown(lot.bidDeadline, nowMs);
                    const imgFailed = cardImgFailures[lot.id];
                    return (
                      <article
                        key={lot.id}
                        onClick={() => setSelectedLotId(lot.id)}
                        className="group bg-surface border border-line rounded-lg overflow-hidden flex flex-col hover:border-line-strong transition-colors cursor-pointer"
                      >
                        <div className="aspect-[16/10] bg-surface-muted overflow-hidden relative">
                          {lot.imageUrl && !imgFailed ? (
                            <img
                              src={lot.imageUrl}
                              alt={lot.title}
                              referrerPolicy="no-referrer"
                              onError={() => setCardImgFailures((prev) => ({ ...prev, [lot.id]: true }))}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-ink-soft">
                              <Package className="w-7 h-7 mb-1.5" />
                              <span className="text-xs font-medium">{lot.category}</span>
                            </div>
                          )}
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div className="space-y-1.5">
                            <p className="text-xs text-ink-soft font-mono tabular-nums">
                              {lot.zone} · {lot.category} · {formatKg(lot.estimatedKg)}
                            </p>
                            <h3 className="text-base font-semibold text-ink leading-snug group-hover:text-accent transition-colors">
                              {lot.title}
                            </h3>
                            <p className="text-xs text-ink-muted">
                              {lot.subGrade} · {lot.sellerName}
                            </p>
                          </div>

                          <div className="pt-3.5 border-t border-line flex items-end justify-between gap-3">
                            <div>
                              <span className="text-[11px] text-ink-soft block">
                                {lot.bestBid ? 'Leading Rate' : 'Reserve Floor'}
                              </span>
                              <span className="text-lg font-mono font-semibold text-ink tabular-nums">
                                PKR {lot.bestBid ? lot.bestBid.ratePerKg : lot.reserveRatePkr}/kg
                              </span>
                            </div>
                            <div className="text-right">
                              <span
                                className={`text-xs font-mono font-medium tabular-nums block ${
                                  lot.status === 'disputed'
                                    ? 'text-warning'
                                    : lot.status === 'open' && cd.urgent
                                      ? 'text-warning'
                                      : lot.status === 'completed'
                                        ? 'text-accent'
                                        : 'text-ink-muted'
                                }`}
                              >
                                {lot.status === 'open' ? cd.label : statusLabel(lot.status)}
                              </span>
                              <span className="text-[11px] text-ink-soft block">
                                {lot.bidCount} {lot.bidCount === 1 ? 'bid' : 'bids'} ·{' '}
                                {lot.lotCode.replace('LOT-KHI-', '#')}
                              </span>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : null}

        {/* GENERATOR (SELLER) WORKSPACE */}
        {activeTab === 'generator' ? (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-line">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold text-ink">
                  Generator Dispatch & Seller Ledger
                </h1>
                <p className="text-sm text-ink-muted mt-1">
                  Post bulk scrap lots, compare competing factory bids, award winners with one click, and download ESG certificates.
                </p>
              </div>
              <button
                type="button"
                onClick={openPostLotFlow}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-accent rounded-md hover:bg-accent-hover whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Post New Scrap Lot
              </button>
            </div>

            <div className="bg-surface border border-line rounded-lg overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-muted/70 border-b border-line text-xs text-ink-soft">
                  <tr>
                    <th className="py-3 px-4 font-medium">Lot & Seller</th>
                    <th className="py-3 px-4 font-medium">Category</th>
                    <th className="py-3 px-4 font-medium">Zone</th>
                    <th className="py-3 px-4 font-medium text-right">Weight (kg)</th>
                    <th className="py-3 px-4 font-medium text-right">Best Rate</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {(data?.lots ?? []).map((lot) => (
                    <tr key={lot.id} className="hover:bg-canvas/70">
                      <td className="py-3 px-4">
                        <span className="font-medium text-ink block">{lot.title}</span>
                        <span className="text-ink-soft font-mono">
                          {lot.lotCode} · {lot.sellerName}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-ink-muted">
                        {lot.category}
                        <span className="block text-[11px] text-ink-soft">{lot.subGrade}</span>
                      </td>
                      <td className="py-3 px-4 text-ink-muted">{lot.zone}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-ink">
                        {lot.estimatedKg.toLocaleString('en-PK')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {lot.bestBid ? (
                          <span className="font-semibold text-accent">
                            PKR {lot.bestBid.ratePerKg}/kg
                          </span>
                        ) : (
                          <span className="text-ink-soft">Floor {lot.reserveRatePkr}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-ink-muted">{statusLabel(lot.status)}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLotId(lot.id)}
                          className="text-xs font-medium text-accent hover:underline whitespace-nowrap"
                        >
                          {lot.status === 'open' ? `Review Bids (${lot.bidCount})` : 'Manage'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* RECYCLER BIDDING CONSOLE */}
        {activeTab === 'recycler' ? (
          <section className="space-y-6">
            <div className="pb-5 border-b border-line flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold text-ink">
                  Verified Recycler Bidding Feed
                </h1>
                <p className="text-sm text-ink-muted mt-1">
                  Quote PKR/kg rates directly against open factory lots with refundable token deposits.
                </p>
              </div>
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="text-xs font-medium text-accent hover:underline whitespace-nowrap"
                >
                  {roleLabel(currentUser.role)} · Deposit {formatPkr(currentUser.depositTokenPkr)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover whitespace-nowrap"
                >
                  Sign In to Place Bids
                </button>
              )}
            </div>

            <div className="bg-surface border border-line rounded-lg overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-muted/70 border-b border-line text-xs text-ink-soft">
                  <tr>
                    <th className="py-3 px-4 font-medium">Open Lot</th>
                    <th className="py-3 px-4 font-medium">Zone</th>
                    <th className="py-3 px-4 font-medium text-right">Volume</th>
                    <th className="py-3 px-4 font-medium text-right">Reserve</th>
                    <th className="py-3 px-4 font-medium text-right">Bid to Beat</th>
                    <th className="py-3 px-4 font-medium">Closes In</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {(data?.lots ?? [])
                    .filter((l) => l.status === 'open')
                    .map((lot) => {
                      const cd = formatCountdown(lot.bidDeadline, nowMs);
                      return (
                        <tr key={lot.id} className="hover:bg-canvas/70">
                          <td className="py-3 px-4">
                            <span className="font-medium text-ink block">{lot.title}</span>
                            <span className="text-ink-soft">
                              {lot.category} · {lot.subGrade}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-ink-muted">{lot.zone}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-ink">
                            {formatKg(lot.estimatedKg)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-ink-muted">
                            {lot.reserveRatePkr}/kg
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-ink">
                            {lot.bestBid ? `PKR ${lot.bestBid.ratePerKg}/kg` : 'Open'}
                          </td>
                          <td className={`py-3 px-4 font-mono tabular-nums ${cd.urgent ? 'text-warning font-semibold' : 'text-ink-muted'}`}>
                            {cd.label}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedLotId(lot.id)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-accent rounded hover:bg-accent-hover whitespace-nowrap"
                            >
                              Place Bid
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">Registered Karachi Recycling Plants</h2>
              <div className="bg-surface border border-line rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/70 border-b border-line text-ink-soft">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Company</th>
                      <th className="py-2.5 px-4 font-medium">EPA / NTN</th>
                      <th className="py-2.5 px-4 font-medium">Zone</th>
                      <th className="py-2.5 px-4 font-medium text-right">Token Deposit</th>
                      <th className="py-2.5 px-4 font-medium">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {recyclerPartners.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-medium text-ink">{r.companyName}</td>
                        <td className="py-2.5 px-4 font-mono text-ink-muted">{r.ntnOrLicense || '—'}</td>
                        <td className="py-2.5 px-4 text-ink-muted">{r.zone}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-ink">
                          {formatPkr(r.depositTokenPkr)}
                        </td>
                        <td className="py-2.5 px-4 font-medium">
                          <span className={r.verifiedStatus === 'verified' ? 'text-accent' : 'text-warning'}>
                            {statusLabel(r.verifiedStatus)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {/* WEIGHBRIDGE & DIGITAL RECEIPTS */}
        {activeTab === 'weighbridge' ? (
          <section className="space-y-8">
            <div className="pb-5 border-b border-line">
              <h1 className="text-2xl sm:text-3xl font-semibold text-ink">
                Weighbridge Queue & QR Receipts
              </h1>
              <p className="text-sm text-ink-muted mt-1">
                Log gross and tare weights for dispatched trucks. Variances within ±5% auto-clear into ESG logs; higher mismatches flag for Auditor review.
              </p>
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">
                Active Pickup & Weighbridge Queue ({weighQueueLots.length})
              </h2>
              {weighQueueLots.length === 0 ? (
                <p className="text-sm text-ink-soft bg-surface border border-line rounded-lg p-6 text-center">
                  No trucks currently waiting for weighbridge logging. Award an open bid to schedule dispatch.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {weighQueueLots.map((lot) => (
                    <div key={lot.id} className="bg-surface border border-line rounded-lg p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-mono text-ink-soft">
                            {lot.lotCode} · {lot.zone} · {statusLabel(lot.status)}
                          </p>
                          <h3 className="text-base font-semibold text-ink mt-0.5">{lot.title}</h3>
                        </div>
                        <span className="text-xs font-mono font-semibold text-accent tabular-nums">
                          {lot.winningBid ? `PKR ${lot.winningBid.ratePerKg}/kg` : ''}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-line">
                        <div>
                          <span className="text-ink-soft block">Estimated</span>
                          <span className="font-mono font-medium text-ink tabular-nums">
                            {formatKg(lot.estimatedKg)}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-soft block">Vehicle</span>
                          <span className="font-mono font-medium text-ink">
                            {lot.pickup?.vehicleNo ?? 'Pending'}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-soft block">Winner</span>
                          <span className="font-medium text-ink truncate block">
                            {lot.winningBid?.recyclerName ?? '—'}
                          </span>
                        </div>
                      </div>
                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setSelectedLotId(lot.id)}
                          className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover"
                        >
                          Enter Weighbridge Slip
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">
                Issued Digital Weighbridge Receipts ({data?.receipts.length ?? 0})
              </h2>
              <div className="bg-surface border border-line rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/70 border-b border-line text-ink-soft">
                    <tr>
                      <th className="py-3 px-4 font-medium">Receipt</th>
                      <th className="py-3 px-4 font-medium">Lot & Seller</th>
                      <th className="py-3 px-4 font-medium text-right">Net Weight</th>
                      <th className="py-3 px-4 font-medium text-right">Variance</th>
                      <th className="py-3 px-4 font-medium text-right">Settlement</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Slip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(data?.receipts ?? []).map((r) => (
                      <tr key={r.id} className="hover:bg-canvas/70">
                        <td className="py-3 px-4 font-mono font-medium text-ink">{r.receiptCode}</td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-ink block">{r.lotTitle}</span>
                          <span className="text-ink-soft">{r.sellerName}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-ink">
                          {formatKg(r.netKg)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                            r.varianceFlag === 'dispute_flag' ? 'text-warning' : 'text-accent'
                          }`}
                        >
                          {r.variancePct > 0 ? `+${r.variancePct}%` : `${r.variancePct}%`}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-ink">
                          {formatPkr(r.finalAmount)}
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {r.varianceFlag === 'dispute_flag' ? (
                            <span className="inline-flex items-center gap-1 text-warning">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              {statusLabel(r.varianceFlag)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-accent">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {statusLabel(r.varianceFlag)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(r)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            QR Slip
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {/* AUDIT & ESG REPORTING WORKSPACE */}
        {activeTab === 'audit' ? (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-line">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold text-ink">
                  Audit Oversight & ESG Sustainability Log
                </h1>
                <p className="text-sm text-ink-muted mt-1">
                  Verify recycler NTN/EPA licenses, resolve weighbridge mismatches exceeding ±5%, and export landfill diversion reports.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportEsgCsv}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-md hover:bg-surface-muted whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export ESG CSV
              </button>
            </div>

            {data ? (
              <EsgCharts
                categoryDiversion={data.charts.categoryDiversion}
                zoneSupply={data.charts.zoneSupply}
              />
            ) : null}

            {/* Dispute Resolution Queue */}
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">
                Flagged Weight Mismatches ({flaggedReceipts.length})
              </h2>
              {flaggedReceipts.length === 0 ? (
                <p className="text-xs text-ink-soft bg-surface border border-line rounded-lg p-5">
                  All issued weighbridge receipts are cleared within tolerance or signed off by an auditor.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {flaggedReceipts.map((r) => (
                    <div key={r.id} className="bg-warning-soft border border-warning/30 rounded-lg p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="text-xs font-mono font-medium text-warning">
                            {r.receiptCode} · Variance {r.variancePct > 0 ? `+${r.variancePct}%` : `${r.variancePct}%`}
                          </span>
                          <h3 className="text-base font-semibold text-ink mt-0.5">{r.lotTitle}</h3>
                          <p className="text-xs text-ink-muted mt-0.5">
                            Est. {formatKg(r.estimatedKgSnapshot)} vs Net {formatKg(r.netKg)}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-ink-muted">{r.disputeNote}</p>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(r)}
                          className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover"
                        >
                          Inspect & Approve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recycler Verification Console */}
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">Partner Verification Queue</h2>
              <div className="bg-surface border border-line rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/70 border-b border-line text-ink-soft">
                    <tr>
                      <th className="py-3 px-4 font-medium">Partner</th>
                      <th className="py-3 px-4 font-medium">Role</th>
                      <th className="py-3 px-4 font-medium">NTN / License</th>
                      <th className="py-3 px-4 font-medium">Zone</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Auditor Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {recyclerPartners.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4 font-medium text-ink">{u.companyName}</td>
                        <td className="py-3 px-4 text-ink-muted">{roleLabel(u.role)}</td>
                        <td className="py-3 px-4 font-mono text-ink-muted">{u.ntnOrLicense || '—'}</td>
                        <td className="py-3 px-4 text-ink-muted">{u.zone}</td>
                        <td className="py-3 px-4 font-medium">
                          <span className={u.verifiedStatus === 'verified' ? 'text-accent' : 'text-warning'}>
                            {statusLabel(u.verifiedStatus)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {currentUser?.role === 'admin' ? (
                            u.verifiedStatus !== 'verified' ? (
                              <button
                                type="button"
                                onClick={() => void handleVerifyPartner(u.id, 'verified')}
                                className="px-3 py-1 text-xs font-medium text-white bg-accent rounded hover:bg-accent-hover"
                              >
                                Verify
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleVerifyPartner(u.id, 'pending')}
                                className="px-3 py-1 text-xs font-medium text-ink bg-surface-muted border border-line rounded hover:bg-line/50"
                              >
                                Hold
                              </button>
                            )
                          ) : (
                            <span className="text-ink-soft">Auditor only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <footer className="border-t border-line bg-surface mt-12">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-ink-soft">
          <span>KaarigarWaste · FactoryLoop Industrial Exchange, Karachi</span>
          <span>Serving SITE · Korangi · Landhi · Saddar · Zainab Market · North Karachi</span>
        </div>
      </footer>

      {showPostModal ? (
        <PostLotModal
          defaultZone={currentUser?.zone}
          onClose={() => setShowPostModal(false)}
          onSubmit={handleCreateLot}
        />
      ) : null}

      {selectedLot ? (
        <LotDetailDrawer
          lot={selectedLot}
          currentUser={currentUser}
          receiptForLot={receiptForSelectedLot}
          nowMs={nowMs}
          onClose={() => setSelectedLotId(null)}
          onRequireSignIn={() => void handleSignIn()}
          onPlaceBid={handlePlaceBid}
          onAwardBid={handleAwardBid}
          onDispatch={handleDispatch}
          onWeigh={handleWeigh}
          onViewReceipt={(rcp) => setActiveReceipt(rcp)}
        />
      ) : null}

      {activeReceipt ? (
        <ReceiptModal
          receipt={activeReceipt}
          currentUser={currentUser}
          onClose={() => setActiveReceipt(null)}
          onApprove={handleApproveReceipt}
        />
      ) : null}

      {showProfileModal && currentUser ? (
        <ProfileModal
          user={currentUser}
          onClose={() => setShowProfileModal(false)}
          onSave={handleSaveProfile}
          onSignOut={handleSignOut}
        />
      ) : null}
    </div>
  );
}
