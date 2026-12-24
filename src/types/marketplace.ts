export interface MarketUser {
  id: number;
  uid?: string;
  email?: string;
  role: 'generator' | 'recycler' | 'admin' | string;
  companyName: string;
  ntnOrLicense: string;
  zone: string;
  phone: string;
  depositTokenPkr: number;
  verifiedStatus: 'verified' | 'pending' | 'suspended' | string;
  createdAt: string;
}

export interface MarketBid {
  id: number;
  lotId: number;
  recyclerId: number;
  ratePerKg: number;
  totalAmount: number;
  pickupEta: string;
  depositPledgedPkr: number;
  notes: string;
  status: 'active' | 'won' | 'rejected' | 'withdrawn' | string;
  createdAt: string;
  recyclerName: string;
  recyclerVerified: string;
  recyclerZone: string;
  recyclerNtn: string;
}

export interface MarketReceiptRaw {
  id: number;
  pickupId: number;
  receiptCode: string;
  grossKg: number;
  tareKg: number;
  netKg: number;
  estimatedKgSnapshot: number;
  variancePct: number;
  ratePerKgSnapshot: number;
  finalAmount: number;
  varianceFlag: 'auto_clear' | 'dispute_flag' | 'approved' | string;
  receiptHash: string;
  approvedById: number | null;
  disputeNote: string;
  issuedAt: string;
}

export interface MarketPickup {
  id: number;
  lotId: number;
  winningBidId: number;
  vehicleNo: string;
  driverName: string;
  scheduledAt: string;
  status: 'scheduled' | 'dispatched' | 'at_weighbridge' | 'completed' | string;
  createdAt: string;
  receipt: MarketReceiptRaw | null;
}

export interface MarketLot {
  id: number;
  lotCode: string;
  sellerId: number;
  title: string;
  category: string;
  subGrade: string;
  estimatedKg: number;
  zone: string;
  pickupWindow: string;
  reserveRatePkr: number;
  imageUrl: string;
  notes: string;
  status: string;
  bidDeadline: string;
  createdAt: string;
  sellerName: string;
  sellerNtn: string;
  sellerPhone: string;
  sellerVerified: string;
  bidCount: number;
  bestBid: MarketBid | null;
  winningBid: MarketBid | null;
  bids: MarketBid[];
  pickup: MarketPickup | null;
}

export interface EnrichedReceipt extends MarketReceiptRaw {
  lotCode: string;
  lotTitle: string;
  category: string;
  subGrade: string;
  zone: string;
  sellerName: string;
  sellerNtn: string;
  recyclerName: string;
  recyclerNtn: string;
  vehicleNo: string;
  driverName: string;
  approverName: string;
}

export interface MarketEsgLog {
  id: number;
  sellerId: number;
  receiptId: number;
  category: string;
  co2SavedEst: number;
  landfillDivertedKg: number;
  period: string;
  createdAt: string;
  sellerName: string;
}

export interface MarketplacePayload {
  stats: {
    openLotCount: number;
    openVolumeKg: number;
    totalDivertedKg: number;
    totalCo2SavedKg: number;
    totalSettledPkr: number;
    disputeCount: number;
    verifiedRecyclers: number;
  };
  lots: MarketLot[];
  users: MarketUser[];
  receipts: EnrichedReceipt[];
  esgLogs: MarketEsgLog[];
  charts: {
    categoryDiversion: Array<{ category: string; kg: number; co2Kg: number; lots: number }>;
    zoneSupply: Array<{ zone: string; kg: number; lots: number }>;
  };
}

export type ActiveTab = 'marketplace' | 'generator' | 'recycler' | 'weighbridge' | 'audit';
