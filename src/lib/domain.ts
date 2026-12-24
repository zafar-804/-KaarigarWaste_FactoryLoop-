export const KARACHI_ZONES = [
  'SITE',
  'Korangi',
  'Landhi',
  'Saddar',
  'Zainab Market',
  'North Karachi',
] as const;

export type KarachiZone = (typeof KARACHI_ZONES)[number];

export const SCRAP_CATEGORIES = [
  'Cardboard',
  'Textile Katran',
  'PET',
  'Metal',
  'Plastic Trimmings',
] as const;

export type ScrapCategory = (typeof SCRAP_CATEGORIES)[number];

export type UserRole = 'generator' | 'recycler' | 'admin';

export const CATEGORY_SUBGRADES: Record<ScrapCategory, readonly string[]> = {
  Cardboard: ['OCC 11 Baled', 'Kraft Corrugated', 'Mixed Duplex Cartons', 'Flat Die-Cut Sheets'],
  'Textile Katran': ['100% Cotton White', 'Indigo Denim Clips', 'Combed Knitted Jersey', 'Blended Poly-Cotton'],
  PET: ['Clear Baled Bottles', 'Crushed Amber/Green Flake', 'Post-Industrial Preforms', 'Washed Clear Flake'],
  Metal: ['Aluminum Sheet Offcuts', 'Mild Steel Punching', 'Copper Wire Mill Berry', 'Stainless 304 Turnings'],
  'Plastic Trimmings': ['HDPE Blow-Mold Runners', 'LDPE Shrink Film Clear', 'PP Raffia Loom Trim', 'ABS Injection Sprues'],
};

// Conservative Karachi wholesale benchmark rates (PKR per kg) used by the rule-based estimator
export const BASE_RATE_PKR_PER_KG: Record<ScrapCategory, Record<string, number>> = {
  Cardboard: {
    'OCC 11 Baled': 54,
    'Kraft Corrugated': 62,
    'Mixed Duplex Cartons': 42,
    'Flat Die-Cut Sheets': 58,
  },
  'Textile Katran': {
    '100% Cotton White': 118,
    'Indigo Denim Clips': 74,
    'Combed Knitted Jersey': 96,
    'Blended Poly-Cotton': 52,
  },
  PET: {
    'Clear Baled Bottles': 132,
    'Crushed Amber/Green Flake': 104,
    'Post-Industrial Preforms': 148,
    'Washed Clear Flake': 185,
  },
  Metal: {
    'Aluminum Sheet Offcuts': 540,
    'Mild Steel Punching': 168,
    'Copper Wire Mill Berry': 2450,
    'Stainless 304 Turnings': 490,
  },
  'Plastic Trimmings': {
    'HDPE Blow-Mold Runners': 176,
    'LDPE Shrink Film Clear': 138,
    'PP Raffia Loom Trim': 122,
    'ABS Injection Sprues': 210,
  },
};

// Conservative CO2e avoided (kg CO2e per kg recycled material diverted from landfill)
export const CO2_FACTOR_BY_CATEGORY: Record<ScrapCategory, number> = {
  Cardboard: 0.92,
  'Textile Katran': 2.65,
  PET: 1.72,
  Metal: 4.1,
  'Plastic Trimmings': 1.48,
};

export const CATEGORY_DEFAULT_IMAGE: Record<ScrapCategory, string> = {
  Cardboard: '/src/assets/images/scrap_cardboard_bales_1798143378086.jpg',
  'Textile Katran': '/src/assets/images/scrap_textile_katran_1798143378321.jpg',
  PET: '/src/assets/images/scrap_pet_bottles_1798143378539.jpg',
  Metal: '/src/assets/images/scrap_metal_bundle_1798143379741.jpg',
  'Plastic Trimmings': '/src/assets/images/scrap_pet_bottles_1798143378539.jpg',
};

export const ZONE_HAUL_ADJUSTMENT: Record<KarachiZone, number> = {
  SITE: 1.02,
  Korangi: 1.01,
  Landhi: 1.0,
  'North Karachi': 0.99,
  Saddar: 0.97,
  'Zainab Market': 0.97,
};

export function estimateMarketRate(
  category: ScrapCategory,
  subGrade: string,
  estimatedKg: number,
  zone: KarachiZone,
): { minRate: number; suggestedRate: number; maxRate: number; estTotalPkr: number; co2Kg: number } {
  const catRates = BASE_RATE_PKR_PER_KG[category];
  const base = catRates[subGrade] ?? Object.values(catRates)[0] ?? 60;
  const volumeBonus = estimatedKg >= 2000 ? 1.06 : estimatedKg >= 800 ? 1.03 : estimatedKg >= 300 ? 1.0 : 0.95;
  const zoneAdj = ZONE_HAUL_ADJUSTMENT[zone] ?? 1.0;
  const suggestedRate = Math.round(base * volumeBonus * zoneAdj);
  const minRate = Math.round(suggestedRate * 0.92);
  const maxRate = Math.round(suggestedRate * 1.11);
  const estTotalPkr = Math.round(suggestedRate * Math.max(0, estimatedKg));
  const co2Kg = Math.round(Math.max(0, estimatedKg) * (CO2_FACTOR_BY_CATEGORY[category] ?? 1.0) * 10) / 10;
  return { minRate, suggestedRate, maxRate, estTotalPkr, co2Kg };
}

export function calculateVariancePct(estimatedKg: number, netKg: number): number {
  if (estimatedKg <= 0) return 0;
  return Math.round(((netKg - estimatedKg) / estimatedKg) * 1000) / 10;
}

export function classifyVariance(variancePct: number): 'auto_clear' | 'dispute_flag' {
  return Math.abs(variancePct) <= 5.0 ? 'auto_clear' : 'dispute_flag';
}

export function formatPkr(amount: number): string {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: 'PKR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatKg(weight: number): string {
  return `${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 }).format(weight)} kg`;
}

export function formatCountdown(deadlineIso: string, nowMs: number): { label: string; expired: boolean; urgent: boolean } {
  const diff = new Date(deadlineIso).getTime() - nowMs;
  if (diff <= 0) {
    return { label: 'Closed', expired: true, urgent: false };
  }
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) {
    return { label: `${days}d ${hours}h left`, expired: false, urgent: false };
  }
  if (hours > 0) {
    return { label: `${hours}h ${mins}m left`, expired: false, urgent: hours < 4 };
  }
  const secs = Math.floor((diff % 60000) / 1000);
  return { label: `${mins}m ${String(secs).padStart(2, '0')}s left`, expired: false, urgent: true };
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    open: 'Open for Bids',
    awarded: 'Bid Awarded',
    in_transit: 'Truck Dispatched',
    weighed: 'Weighed',
    disputed: 'Dispute Review',
    completed: 'Settled & Logged',
    cancelled: 'Cancelled',
    active: 'Active Bid',
    won: 'Awarded',
    rejected: 'Outbid / Rejected',
    withdrawn: 'Withdrawn',
    scheduled: 'Scheduled',
    dispatched: 'Dispatched',
    at_weighbridge: 'At Weighbridge',
    auto_clear: 'Auto-Cleared (±5%)',
    dispute_flag: 'Variance Flag (>5%)',
    approved: 'Auditor Approved',
    verified: 'Verified',
    pending: 'Pending Review',
    suspended: 'Suspended',
  };
  return map[status] ?? status;
}

export function roleLabel(role: string): string {
  if (role === 'generator') return 'Generator (Seller)';
  if (role === 'recycler') return 'Verified Recycler';
  if (role === 'admin') return 'Admin / Auditor';
  return role;
}
