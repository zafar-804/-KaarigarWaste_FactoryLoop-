import { useState, type FormEvent } from 'react';
import { CheckCircle2, FileText, Package, Scale, ShieldAlert, Truck, X } from 'lucide-react';
import type { EnrichedReceipt, MarketLot, MarketUser } from '../types/marketplace.ts';
import {
  calculateVariancePct,
  classifyVariance,
  formatCountdown,
  formatKg,
  formatPkr,
  statusLabel,
} from '../lib/domain.ts';

interface LotDetailDrawerProps {
  lot: MarketLot;
  currentUser: MarketUser | null;
  receiptForLot: EnrichedReceipt | null;
  nowMs: number;
  onClose: () => void;
  onRequireSignIn: () => void;
  onPlaceBid: (lotId: number, payload: { ratePerKg: number; pickupEta: string; depositPledgedPkr: number; notes: string }) => Promise<void>;
  onAwardBid: (lotId: number, bidId: number) => Promise<void>;
  onDispatch: (pickupId: number, payload: { vehicleNo: string; driverName: string; status: 'dispatched' | 'at_weighbridge' }) => Promise<void>;
  onWeigh: (pickupId: number, payload: { grossKg: number; tareKg: number; disputeNote?: string }) => Promise<void>;
  onViewReceipt: (receipt: EnrichedReceipt) => void;
}

export function LotDetailDrawer({
  lot,
  currentUser,
  receiptForLot,
  nowMs,
  onClose,
  onRequireSignIn,
  onPlaceBid,
  onAwardBid,
  onDispatch,
  onWeigh,
  onViewReceipt,
}: LotDetailDrawerProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const suggestedNextRate = lot.bestBid
    ? Math.round((lot.bestBid.ratePerKg + 2) * 2) / 2
    : Math.round(lot.reserveRatePkr * 1.04);

  const [bidRate, setBidRate] = useState<string>(String(suggestedNextRate));
  const [pickupEta, setPickupEta] = useState('Tomorrow, 10:00–13:00');
  const [depositPledged, setDepositPledged] = useState(25000);
  const [bidNotes, setBidNotes] = useState('');

  const [vehicleNo, setVehicleNo] = useState(
    lot.pickup && lot.pickup.vehicleNo !== 'PENDING-ASSIGN' ? lot.pickup.vehicleNo : 'KHI-TRK-9021',
  );
  const [driverName, setDriverName] = useState(lot.pickup?.driverName || '');

  const [tareKg, setTareKg] = useState<number>(3200);
  const [grossKg, setGrossKg] = useState<number>(Math.round(3200 + lot.estimatedKg));
  const [disputeNote, setDisputeNote] = useState('');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState('');

  const countdown = formatCountdown(lot.bidDeadline, nowMs);
  const isOwnerOrAdmin =
    Boolean(currentUser) && (currentUser!.role === 'admin' || currentUser!.id === lot.sellerId);
  const canBid =
    lot.status === 'open' &&
    !countdown.expired &&
    (!currentUser || currentUser.role === 'admin' || (currentUser.id !== lot.sellerId && currentUser.verifiedStatus === 'verified'));

  const previewNet = Math.max(0, Math.round((grossKg - tareKg) * 10) / 10);
  const previewVarPct = calculateVariancePct(lot.estimatedKg, previewNet);
  const previewFlag = classifyVariance(previewVarPct);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setError('');
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBidSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    await runAction('bid', async () => {
      await onPlaceBid(lot.id, {
        ratePerKg: Number(bidRate),
        pickupEta: pickupEta.trim(),
        depositPledgedPkr: Number(depositPledged),
        notes: bidNotes.trim(),
      });
      setBidNotes('');
    });
  };

  const handleDispatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (!lot.pickup) return;
    await runAction('dispatch', async () => {
      await onDispatch(lot.pickup!.id, {
        vehicleNo: vehicleNo.trim(),
        driverName: driverName.trim(),
        status: 'at_weighbridge',
      });
    });
  };

  const handleWeighSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (!lot.pickup) return;
    await runAction('weigh', async () => {
      await onWeigh(lot.pickup!.id, {
        grossKg: Number(grossKg),
        tareKg: Number(tareKg),
        disputeNote: disputeNote.trim() || undefined,
      });
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lot-drawer-title"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl h-full bg-surface border-l border-line flex flex-col shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-line bg-surface shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft font-mono tabular-nums">
              <span>{lot.lotCode}</span>
              <span aria-hidden="true">·</span>
              <span>{lot.zone}</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-ink-muted font-medium">{statusLabel(lot.status)}</span>
            </div>
            <h2 id="lot-drawer-title" className="text-xl font-semibold text-ink mt-1 truncate">
              {lot.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lot details"
            className="p-2 text-ink-muted hover:text-ink rounded-md hover:bg-surface-muted transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-5 pb-6 border-b border-line">
            <div className="sm:col-span-2 aspect-[4/3] rounded-md overflow-hidden border border-line bg-surface-muted">
              {lot.imageUrl && !imgFailed ? (
                <img
                  src={lot.imageUrl}
                  alt={lot.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-ink-soft p-4 text-center">
                  <Package className="w-7 h-7 mb-2" />
                  <span className="text-xs font-medium">{lot.category}</span>
                </div>
              )}
            </div>

            <div className="sm:col-span-3 flex flex-col justify-between gap-4">
              <div className="space-y-1.5 text-sm">
                <p className="text-xs text-ink-soft">
                  {lot.category} · {lot.subGrade} · Pickup: {lot.pickupWindow}
                </p>
                <p className="text-ink-muted text-sm leading-relaxed">
                  {lot.notes || 'Standard industrial loading conditions. Direct factory weighbridge check.'}
                </p>
                <p className="text-xs text-ink-muted pt-1">
                  Seller: <span className="font-medium text-ink">{lot.sellerName}</span>
                  {lot.sellerNtn ? <span className="font-mono text-ink-soft"> · {lot.sellerNtn}</span> : null}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-line">
                <div>
                  <span className="text-[11px] text-ink-soft block">Estimated Weight</span>
                  <span className="text-sm font-mono font-semibold text-ink tabular-nums">
                    {formatKg(lot.estimatedKg)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-ink-soft block">Reserve Floor</span>
                  <span className="text-sm font-mono font-semibold text-ink tabular-nums">
                    PKR {lot.reserveRatePkr}/kg
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-ink-soft block">Bid Window</span>
                  <span
                    className={`text-sm font-mono font-semibold tabular-nums ${
                      countdown.urgent ? 'text-warning' : 'text-ink'
                    }`}
                  >
                    {lot.status === 'open' ? countdown.label : 'Locked'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {error ? (
            <div className="px-4 py-3 text-xs text-danger bg-danger-soft border border-danger/20 rounded-md">
              {error}
            </div>
          ) : null}

          {/* Workflow step: Receipt available */}
          {receiptForLot ? (
            <div className="bg-surface-muted/70 border border-line rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium">
                  {receiptForLot.varianceFlag === 'dispute_flag' ? (
                    <span className="inline-flex items-center gap-1.5 text-warning">
                      <ShieldAlert className="w-4 h-4" />
                      {statusLabel(receiptForLot.varianceFlag)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-accent">
                      <CheckCircle2 className="w-4 h-4" />
                      {statusLabel(receiptForLot.varianceFlag)}
                    </span>
                  )}
                </div>
                <p className="text-sm font-mono font-semibold text-ink mt-1 tabular-nums">
                  {receiptForLot.receiptCode} · Net {formatKg(receiptForLot.netKg)} ·{' '}
                  {formatPkr(receiptForLot.finalAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onViewReceipt(receiptForLot)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                Open QR Receipt
              </button>
            </div>
          ) : null}

          {/* Competitive Bid Board */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-base font-semibold text-ink">
                Competitive Bids ({lot.bids.length})
              </h3>
              {lot.bestBid ? (
                <span className="text-xs font-mono text-accent font-medium tabular-nums">
                  Best Rate: PKR {lot.bestBid.ratePerKg}/kg ({formatPkr(lot.bestBid.totalAmount)})
                </span>
              ) : (
                <span className="text-xs text-ink-soft">No bids submitted yet</span>
              )}
            </div>

            {lot.bids.length > 0 ? (
              <div className="border border-line rounded-md overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/70 border-b border-line text-ink-soft">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Recycler</th>
                      <th className="py-2.5 px-3 font-medium text-right">Rate (PKR/kg)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Est. Total</th>
                      <th className="py-2.5 px-3 font-medium">ETA</th>
                      <th className="py-2.5 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {lot.bids.map((bid, idx) => {
                      const isBest = lot.bestBid?.id === bid.id;
                      return (
                        <tr key={bid.id} className={isBest ? 'bg-accent-soft/50' : ''}>
                          <td className="py-2.5 px-3">
                            <span className="font-medium text-ink block">{bid.recyclerName}</span>
                            <span className="text-[11px] text-ink-soft font-mono tabular-nums">
                              Deposit {formatPkr(bid.depositPledgedPkr)} · {statusLabel(bid.status)}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-ink">
                            {bid.ratePerKg.toFixed(1)}
                            {idx === 0 && lot.status === 'open' ? (
                              <span className="block text-[10px] font-sans font-medium text-accent">
                                Leading
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-muted">
                            {formatPkr(bid.totalAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-ink-muted">{bid.pickupEta}</td>
                          <td className="py-2.5 px-3 text-right">
                            {lot.status === 'open' && isOwnerOrAdmin && bid.status === 'active' ? (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => runAction(`award-${bid.id}`, () => onAwardBid(lot.id, bid.id))}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-accent rounded hover:bg-accent-hover disabled:opacity-60 whitespace-nowrap"
                              >
                                {busyAction === `award-${bid.id}` ? 'Locking...' : 'Award Bid'}
                              </button>
                            ) : (
                              <span className="text-ink-soft">{statusLabel(bid.status)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-soft border border-dashed border-line rounded-md py-5 text-center">
                Be the first verified recycler to quote a rate above PKR {lot.reserveRatePkr}/kg.
              </p>
            )}
          </section>

          {/* Place Bid Form */}
          {canBid ? (
            <form onSubmit={handleBidSubmit} className="border border-line rounded-md p-4 space-y-4 bg-canvas/50">
              <div className="flex items-baseline justify-between">
                <h4 className="text-sm font-semibold text-ink">Submit Competitive Bid</h4>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  Payout: {formatPkr(Math.round((Number(bidRate) || 0) * lot.estimatedKg))}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-ink-muted mb-1">Rate (PKR / kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={lot.reserveRatePkr}
                    required
                    value={bidRate}
                    onChange={(e) => setBidRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs text-ink-muted mb-1">Pickup ETA</label>
                  <input
                    type="text"
                    required
                    value={pickupEta}
                    onChange={(e) => setPickupEta(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs text-ink-muted mb-1">Token Deposit (PKR)</label>
                  <input
                    type="number"
                    step={5000}
                    min={5000}
                    required
                    value={depositPledged}
                    onChange={(e) => setDepositPledged(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={bidNotes}
                  onChange={(e) => setBidNotes(e.target.value)}
                  placeholder="Vehicle type, cash-on-weighbridge note (optional)"
                  className="flex-1 px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink placeholder:text-ink-soft"
                />
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="px-4 py-2 text-sm font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {currentUser
                    ? busyAction === 'bid'
                      ? 'Submitting...'
                      : 'Place Bid'
                    : 'Sign In to Bid'}
                </button>
              </div>
            </form>
          ) : null}

          {/* Truck Dispatch Form (after awarded) */}
          {lot.pickup && !receiptForLot ? (
            <div className="space-y-4">
              <form
                onSubmit={handleDispatchSubmit}
                className="border border-line rounded-md p-4 space-y-3 bg-surface"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Truck className="w-4 h-4 text-ink-muted" />
                  <span>Truck Dispatch</span>
                  <span className="text-xs font-normal text-ink-soft ml-auto">
                    {statusLabel(lot.pickup.status)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Vehicle Registration</label>
                    <input
                      type="text"
                      required
                      value={vehicleNo}
                      onChange={(e) => setVehicleNo(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-surface border border-line rounded-md text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Driver Name</label>
                    <input
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="e.g., Imran Qureshi"
                      className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="px-4 py-2 text-xs font-medium text-ink bg-surface-muted border border-line rounded-md hover:bg-line/60 disabled:opacity-60"
                  >
                    {busyAction === 'dispatch' ? 'Updating...' : 'Update Dispatch & Move to Weighbridge'}
                  </button>
                </div>
              </form>

              {/* Weighbridge Entry Form */}
              <form
                onSubmit={handleWeighSubmit}
                className="border border-line rounded-md p-4 space-y-4 bg-canvas/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <Scale className="w-4 h-4 text-accent" />
                    <span>Weighbridge Entry & QR Receipt</span>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      previewFlag === 'auto_clear' ? 'text-accent' : 'text-warning'
                    }`}
                  >
                    {previewFlag === 'auto_clear' ? 'Auto-Clear (±5%)' : 'Will Flag Dispute (>5%)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Gross Weight (kg)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      required
                      value={grossKg}
                      onChange={(e) => setGrossKg(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Tare Weight (kg)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      required
                      value={tareKg}
                      onChange={(e) => setTareKg(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink"
                    />
                  </div>
                  <div>
                    <span className="block text-xs text-ink-muted mb-1">Net / Variance</span>
                    <div className="px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-surface border border-line rounded-md text-ink">
                      {previewNet} kg ({previewVarPct > 0 ? `+${previewVarPct}%` : `${previewVarPct}%`})
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  value={disputeNote}
                  onChange={(e) => setDisputeNote(e.target.value)}
                  placeholder="Optional weighbridge slip or moisture remark"
                  className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink placeholder:text-ink-soft"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-mono text-ink-muted tabular-nums">
                    Final Payout:{' '}
                    <strong className="text-ink">
                      {formatPkr(Math.round(previewNet * (lot.winningBid?.ratePerKg ?? lot.reserveRatePkr)))}
                    </strong>
                  </span>
                  <button
                    type="submit"
                    disabled={busyAction !== null || grossKg <= tareKg}
                    className="px-4 py-2 text-sm font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60"
                  >
                    {currentUser
                      ? busyAction === 'weigh'
                        ? 'Issuing Receipt...'
                        : 'Issue Weighbridge Receipt'
                      : 'Sign In to Weigh'}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
