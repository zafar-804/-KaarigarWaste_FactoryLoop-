import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { KARACHI_ZONES, roleLabel, statusLabel } from '../lib/domain.ts';
import type { MarketUser } from '../types/marketplace.ts';

interface ProfileModalProps {
  user: MarketUser;
  onClose: () => void;
  onSave: (payload: {
    companyName: string;
    ntnOrLicense: string;
    zone: string;
    phone: string;
    role?: 'generator' | 'recycler';
    depositTokenPkr?: number;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileModal({ user, onClose, onSave, onSignOut }: ProfileModalProps) {
  const [companyName, setCompanyName] = useState(user.companyName);
  const [ntnOrLicense, setNtnOrLicense] = useState(user.ntnOrLicense);
  const [zone, setZone] = useState(user.zone || 'SITE');
  const [phone, setPhone] = useState(user.phone);
  const [role, setRole] = useState<'generator' | 'recycler'>(
    user.role === 'recycler' ? 'recycler' : 'generator',
  );
  const [depositTokenPkr, setDepositTokenPkr] = useState(user.depositTokenPkr || 50000);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({
        companyName: companyName.trim(),
        ntnOrLicense: ntnOrLicense.trim(),
        zone,
        phone: phone.trim(),
        ...(user.role !== 'admin' ? { role } : {}),
        depositTokenPkr: Number(depositTokenPkr),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-md bg-surface border border-line rounded-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div>
            <h2 id="profile-modal-title" className="text-lg font-semibold text-ink">
              Partner Account
            </h2>
            <p className="text-xs text-ink-soft mt-0.5">
              {roleLabel(user.role)} · {statusLabel(user.verifiedStatus)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="p-2 text-ink-muted hover:text-ink rounded-md hover:bg-surface-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Company / Plant Name</label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">NTN / EPA License</label>
              <input
                type="text"
                value={ntnOrLicense}
                onChange={(e) => setNtnOrLicense(e.target.value)}
                placeholder="NTN-1234567-8"
                className="w-full px-3 py-2 text-sm font-mono bg-surface border border-line rounded-md text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Primary Zone</label>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink"
              >
                {KARACHI_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Contact Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92 300 0000000"
                className="w-full px-3 py-2 text-sm font-mono bg-surface border border-line rounded-md text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Deposit Token (PKR)</label>
              <input
                type="number"
                min={0}
                step={5000}
                value={depositTokenPkr}
                onChange={(e) => setDepositTokenPkr(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-surface border border-line rounded-md text-ink"
              />
            </div>
          </div>

          {user.role !== 'admin' ? (
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Account Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'generator' | 'recycler')}
                className="w-full px-3 py-2 text-sm bg-surface border border-line rounded-md text-ink"
              >
                <option value="generator">Generator (Factory / Market Seller)</option>
                <option value="recycler">Recycler (Bidding Buyer)</option>
              </select>
            </div>
          ) : (
            <p className="text-xs text-ink-muted bg-surface-muted px-3 py-2 rounded-md">
              Signed in as Platform Auditor. You can test posting lots, bidding, awarding, weighbridge entry, and dispute approvals.
            </p>
          )}

          {error ? <p className="text-xs text-danger">{error}</p> : null}

          <div className="flex items-center justify-between pt-3 border-t border-line">
            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
              className="text-xs font-medium text-danger hover:underline"
            >
              Sign Out
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-xs font-medium text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
