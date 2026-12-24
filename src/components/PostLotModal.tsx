import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  CATEGORY_SUBGRADES,
  KARACHI_ZONES,
  SCRAP_CATEGORIES,
  type KarachiZone,
  type ScrapCategory,
  estimateMarketRate,
  formatKg,
  formatPkr,
} from '../lib/domain.ts';

interface PostLotModalProps {
  defaultZone?: string;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    category: ScrapCategory;
    subGrade: string;
    estimatedKg: number;
    zone: KarachiZone;
    pickupWindow: string;
    reserveRatePkr: number;
    bidDurationHours: number;
    notes: string;
  }) => Promise<void>;
}

export function PostLotModal({ defaultZone, onClose, onSubmit }: PostLotModalProps) {
  const initialZone = KARACHI_ZONES.includes(defaultZone as KarachiZone)
    ? (defaultZone as KarachiZone)
    : 'SITE';

  const [category, setCategory] = useState<ScrapCategory>('Cardboard');
  const [subGrade, setSubGrade] = useState<string>(CATEGORY_SUBGRADES.Cardboard[0]);
  const [zone, setZone] = useState<KarachiZone>(initialZone);
  const [estimatedKg, setEstimatedKg] = useState<number>(800);
  const [title, setTitle] = useState('');
  const [pickupWindow, setPickupWindow] = useState('Tomorrow, 09:00–14:00');
  const [bidDurationHours, setBidDurationHours] = useState(24);
  const [notes, setNotes] = useState('');

  const estimate = estimateMarketRate(category, subGrade, estimatedKg || 0, zone);
  const [reserveRatePkr, setReserveRatePkr] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const activeReserve = reserveRatePkr === '' ? estimate.minRate : Number(reserveRatePkr);

  const handleCategoryChange = (next: ScrapCategory) => {
    setCategory(next);
    setSubGrade(CATEGORY_SUBGRADES[next][0]);
    setReserveRatePkr('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || title.trim().length < 4) {
      setError('Enter a descriptive lot title (at least 4 characters).');
      return;
    }
    if (!estimatedKg || estimatedKg <= 0) {
      setError('Enter a valid estimated weight in kg.');
      return;
    }
    if (!activeReserve || activeReserve <= 0) {
      setError('Enter a valid reserve floor rate (PKR/kg).');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        category,
        subGrade,
        estimatedKg: Number(estimatedKg),
        zone,
        pickupWindow: pickupWindow.trim() || 'Flexible daytime window',
        reserveRatePkr: Number(activeReserve),
        bidDurationHours: Number(bidDurationHours),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post lot.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-lot-title"
    >
      <div className="w-full max-w-xl bg-surface border border-line rounded-lg shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div>
            <h2 id="post-lot-title" className="text-lg font-semibold text-ink">
              Post Bulk Scrap Lot
            </h2>
            <p className="text-xs text-ink-soft mt-0.5">
              Verified recyclers compete directly with sealed-deposit bids.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-ink-muted hover:text-ink rounded-md hover:bg-surface-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-title-input">
              Lot Title & Gate Location
            </label>
            <input
              id="lot-title-input"
              type="text"
              required
              placeholder="e.g., Baled OCC Corrugated Cartons — Gate 2"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink placeholder:text-ink-soft focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-category">
                Category
              </label>
              <select
                id="lot-category"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as ScrapCategory)}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink focus:border-accent"
              >
                {SCRAP_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-grade">
                Sub-Grade
              </label>
              <select
                id="lot-grade"
                value={subGrade}
                onChange={(e) => {
                  setSubGrade(e.target.value);
                  setReserveRatePkr('');
                }}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink focus:border-accent"
              >
                {CATEGORY_SUBGRADES[category].map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-weight">
                Estimated Weight (kg)
              </label>
              <input
                id="lot-weight"
                type="number"
                min={20}
                max={150000}
                required
                value={estimatedKg}
                onChange={(e) => setEstimatedKg(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-zone">
                Karachi Zone
              </label>
              <select
                id="lot-zone"
                value={zone}
                onChange={(e) => setZone(e.target.value as KarachiZone)}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink focus:border-accent"
              >
                {KARACHI_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-duration">
                Bidding Window
              </label>
              <select
                id="lot-duration"
                value={bidDurationHours}
                onChange={(e) => setBidDurationHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink focus:border-accent"
              >
                <option value={6}>6 hours</option>
                <option value={12}>12 hours</option>
                <option value={24}>24 hours</option>
                <option value={48}>48 hours</option>
                <option value={72}>72 hours</option>
              </select>
            </div>
          </div>

          <div className="bg-accent-soft border border-accent/20 rounded-md p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-accent">Karachi Market Rate Estimator</span>
              <span className="text-xs font-mono text-ink-muted tabular-nums">
                Est. CO2e saved: {formatKg(estimate.co2Kg)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-3 text-xs">
              <div>
                <span className="text-ink-soft block">Floor Range</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  PKR {estimate.minRate}–{estimate.maxRate}/kg
                </span>
              </div>
              <div>
                <span className="text-ink-soft block">Suggested Rate</span>
                <span className="font-mono font-semibold text-accent tabular-nums">
                  PKR {estimate.suggestedRate}/kg
                </span>
              </div>
              <div>
                <span className="text-ink-soft block">Est. Lot Payout</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {formatPkr(estimate.estTotalPkr)}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-reserve">
                Minimum Reserve Rate (PKR/kg)
              </label>
              <input
                id="lot-reserve"
                type="number"
                step="0.5"
                min={1}
                required
                value={activeReserve}
                onChange={(e) => setReserveRatePkr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-window">
                Pickup Window
              </label>
              <input
                id="lot-window"
                type="text"
                required
                value={pickupWindow}
                onChange={(e) => setPickupWindow(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1.5" htmlFor="lot-notes">
              Loading Notes (Forklift, Moisture, Gate Access)
            </label>
            <textarea
              id="lot-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Dry palletized stock, forklift loading available at Gate 3."
              className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink placeholder:text-ink-soft focus:border-accent"
            />
          </div>

          {error ? <p className="text-xs text-danger">{error}</p> : null}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Publishing...' : 'Publish Scrap Lot'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
