import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Copy, Printer, ShieldAlert, X } from 'lucide-react';
import type { EnrichedReceipt, MarketUser } from '../types/marketplace.ts';
import { formatKg, formatPkr, statusLabel } from '../lib/domain.ts';

interface ReceiptModalProps {
  receipt: EnrichedReceipt;
  currentUser: MarketUser | null;
  onClose: () => void;
  onApprove: (receiptId: number, note: string) => Promise<void>;
}

export function ReceiptModal({ receipt, currentUser, onClose, onApprove }: ReceiptModalProps) {
  const [resolutionNote, setResolutionNote] = useState(
    receipt.disputeNote || 'Verified against physical gate weighbridge slip and driver copy.',
  );
  const [approving, setApproving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const qrPayload = JSON.stringify({
    ref: receipt.receiptCode,
    lot: receipt.lotCode,
    netKg: receipt.netKg,
    rate: receipt.ratePerKgSnapshot,
    amountPkr: receipt.finalAmount,
    varPct: receipt.variancePct,
    status: receipt.varianceFlag,
    sha256: receipt.receiptHash.slice(0, 16),
  });

  const handleCopyHash = async () => {
    try {
      await navigator.clipboard.writeText(receipt.receiptHash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    setError('');
    try {
      await onApprove(receipt.id, resolutionNote);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve receipt.');
    } finally {
      setApproving(false);
    }
  };

  const isFlagged = receipt.varianceFlag === 'dispute_flag';
  const canAudit = currentUser?.role === 'admin' && isFlagged;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
    >
      <div
        id="printable-weigh-receipt"
        className="w-full max-w-2xl bg-surface border border-line rounded-lg shadow-xl overflow-hidden my-8"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-line bg-surface-muted/60">
          <div>
            <p className="text-xs font-medium text-ink-soft">
              KaarigarWaste · Digital Weighbridge Receipt
            </p>
            <h2 id="receipt-title" className="text-xl font-semibold text-ink mt-1 font-mono tabular-nums">
              {receipt.receiptCode}
            </h2>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-ink bg-surface border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Gate Slip
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-2 text-ink-muted hover:text-ink rounded-md hover:bg-surface transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-6 border-b border-line">
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2 text-xs text-ink-soft">
                <span>{receipt.lotCode}</span>
                <span aria-hidden="true">·</span>
                <span>{receipt.zone}</span>
                <span aria-hidden="true">·</span>
                <span>{receipt.category}</span>
              </div>
              <p className="text-base font-semibold text-ink">{receipt.lotTitle}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 pt-2 text-xs text-ink-muted">
                <div>
                  <span className="text-ink-soft block">Generator (Seller)</span>
                  <span className="font-medium text-ink">{receipt.sellerName}</span>
                  {receipt.sellerNtn ? <span className="block font-mono">{receipt.sellerNtn}</span> : null}
                </div>
                <div>
                  <span className="text-ink-soft block">Verified Recycler</span>
                  <span className="font-medium text-ink">{receipt.recyclerName}</span>
                  {receipt.recyclerNtn ? <span className="block font-mono">{receipt.recyclerNtn}</span> : null}
                </div>
                <div>
                  <span className="text-ink-soft block">Vehicle & Driver</span>
                  <span className="font-mono font-medium text-ink">{receipt.vehicleNo}</span>
                  {receipt.driverName ? <span className="block">{receipt.driverName}</span> : null}
                </div>
                <div>
                  <span className="text-ink-soft block">Issued At</span>
                  <span className="font-mono text-ink">
                    {new Date(receipt.issuedAt).toLocaleString('en-PK', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center shrink-0 p-3 border border-line rounded-md bg-surface">
              <QRCodeSVG value={qrPayload} size={108} level="M" includeMargin={false} />
              <span className="text-[11px] font-mono text-ink-soft mt-2">Offline Gate Ref</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-line">
            <div>
              <span className="text-xs text-ink-soft block">Gross Weight</span>
              <span className="text-base font-mono font-semibold text-ink tabular-nums">
                {formatKg(receipt.grossKg)}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-soft block">Tare Weight</span>
              <span className="text-base font-mono font-semibold text-ink tabular-nums">
                {formatKg(receipt.tareKg)}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-soft block">Net Weight</span>
              <span className="text-base font-mono font-semibold text-accent tabular-nums">
                {formatKg(receipt.netKg)}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-soft block">Est. Variance</span>
              <span
                className={`text-base font-mono font-semibold tabular-nums ${
                  isFlagged ? 'text-warning' : 'text-accent'
                }`}
              >
                {receipt.variancePct > 0 ? `+${receipt.variancePct}%` : `${receipt.variancePct}%`}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-line">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium">
                {isFlagged ? (
                  <span className="inline-flex items-center gap-1.5 text-warning">
                    <ShieldAlert className="w-4 h-4" />
                    {statusLabel(receipt.varianceFlag)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-accent">
                    <CheckCircle2 className="w-4 h-4" />
                    {statusLabel(receipt.varianceFlag)}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted">
                Estimated lot weight was{' '}
                <span className="font-mono tabular-nums">{formatKg(receipt.estimatedKgSnapshot)}</span> at{' '}
                <span className="font-mono tabular-nums">PKR {receipt.ratePerKgSnapshot}/kg</span>.
              </p>
              {receipt.disputeNote ? (
                <p className="text-xs text-ink-muted pt-1">{receipt.disputeNote}</p>
              ) : null}
              {receipt.approverName ? (
                <p className="text-xs text-accent pt-1">Signed off by {receipt.approverName}</p>
              ) : null}
            </div>
            <div className="sm:text-right">
              <span className="text-xs text-ink-soft block">Final Settlement Amount</span>
              <span className="text-2xl font-mono font-semibold text-ink tabular-nums">
                {formatPkr(receipt.finalAmount)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 bg-canvas border border-line rounded-md px-3 py-2.5">
            <div className="min-w-0">
              <span className="text-[11px] text-ink-soft block">SHA-256 Audit Digest</span>
              <span className="text-xs font-mono text-ink-muted block truncate">{receipt.receiptHash}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyHash}
              className="no-print inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line rounded hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Copied' : 'Copy Hash'}
            </button>
          </div>

          {canAudit ? (
            <div className="no-print pt-2 border-t border-line space-y-3">
              <label className="block text-xs font-medium text-ink">
                Auditor Dispute Resolution Note
                <textarea
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  rows={2}
                  className="mt-1.5 w-full px-3 py-2 text-sm text-ink bg-surface border border-line rounded-md focus:border-accent"
                />
              </label>
              {error ? <p className="text-xs text-danger">{error}</p> : null}
              <button
                type="button"
                onClick={handleApprove}
                disabled={approving}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-accent rounded-md hover:bg-accent-hover disabled:opacity-60 transition-colors"
              >
                {approving ? 'Approving...' : 'Approve Variance & Release ESG Log'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
