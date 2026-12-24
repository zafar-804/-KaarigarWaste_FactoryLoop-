import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('generator'), // 'generator' | 'recycler' | 'admin'
  companyName: text('company_name').notNull(),
  ntnOrLicense: text('ntn_or_license').notNull().default(''),
  zone: text('zone').notNull().default('SITE'),
  phone: text('phone').notNull().default(''),
  depositTokenPkr: integer('deposit_token_pkr').notNull().default(0),
  verifiedStatus: text('verified_status').notNull().default('pending'), // 'verified' | 'pending' | 'suspended'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scrapLots = pgTable('scrap_lots', {
  id: serial('id').primaryKey(),
  lotCode: text('lot_code').notNull().unique(),
  sellerId: integer('seller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(), // 'Cardboard' | 'Textile Katran' | 'PET' | 'Metal' | 'Plastic Trimmings'
  subGrade: text('sub_grade').notNull(),
  estimatedKg: doublePrecision('estimated_kg').notNull(),
  zone: text('zone').notNull(), // 'SITE' | 'Korangi' | 'Landhi' | 'Saddar' | 'Zainab Market' | 'North Karachi'
  pickupWindow: text('pickup_window').notNull(),
  reserveRatePkr: doublePrecision('reserve_rate_pkr').notNull(),
  imageUrl: text('image_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'awarded' | 'in_transit' | 'weighed' | 'disputed' | 'completed' | 'cancelled'
  bidDeadline: timestamp('bid_deadline').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bids = pgTable('bids', {
  id: serial('id').primaryKey(),
  lotId: integer('lot_id')
    .references(() => scrapLots.id, { onDelete: 'cascade' })
    .notNull(),
  recyclerId: integer('recycler_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  ratePerKg: doublePrecision('rate_per_kg').notNull(),
  totalAmount: doublePrecision('total_amount').notNull(),
  pickupEta: text('pickup_eta').notNull(),
  depositPledgedPkr: integer('deposit_pledged_pkr').notNull().default(25000),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('active'), // 'active' | 'won' | 'rejected' | 'withdrawn'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pickups = pgTable('pickups', {
  id: serial('id').primaryKey(),
  lotId: integer('lot_id')
    .references(() => scrapLots.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  winningBidId: integer('winning_bid_id')
    .references(() => bids.id, { onDelete: 'restrict' })
    .notNull(),
  vehicleNo: text('vehicle_no').notNull(),
  driverName: text('driver_name').notNull().default(''),
  scheduledAt: timestamp('scheduled_at').notNull(),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'dispatched' | 'at_weighbridge' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const weighReceipts = pgTable('weigh_receipts', {
  id: serial('id').primaryKey(),
  pickupId: integer('pickup_id')
    .references(() => pickups.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  receiptCode: text('receipt_code').notNull().unique(),
  grossKg: doublePrecision('gross_kg').notNull(),
  tareKg: doublePrecision('tare_kg').notNull(),
  netKg: doublePrecision('net_kg').notNull(),
  estimatedKgSnapshot: doublePrecision('estimated_kg_snapshot').notNull(),
  variancePct: doublePrecision('variance_pct').notNull(),
  ratePerKgSnapshot: doublePrecision('rate_per_kg_snapshot').notNull(),
  finalAmount: doublePrecision('final_amount').notNull(),
  varianceFlag: text('variance_flag').notNull(), // 'auto_clear' | 'dispute_flag' | 'approved'
  receiptHash: text('receipt_hash').notNull(),
  approvedById: integer('approved_by_id').references(() => users.id, { onDelete: 'set null' }),
  disputeNote: text('dispute_note').notNull().default(''),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
});

export const esgLogs = pgTable('esg_logs', {
  id: serial('id').primaryKey(),
  sellerId: integer('seller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  receiptId: integer('receipt_id')
    .references(() => weighReceipts.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  category: text('category').notNull(),
  co2SavedEst: doublePrecision('co2_saved_est').notNull(),
  landfillDivertedKg: doublePrecision('landfill_diverted_kg').notNull(),
  period: text('period').notNull(), // YYYY-MM
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  lots: many(scrapLots),
  bids: many(bids),
  esgLogs: many(esgLogs),
}));

export const scrapLotsRelations = relations(scrapLots, ({ one, many }) => ({
  seller: one(users, { fields: [scrapLots.sellerId], references: [users.id] }),
  bids: many(bids),
  pickup: one(pickups),
}));

export const bidsRelations = relations(bids, ({ one }) => ({
  lot: one(scrapLots, { fields: [bids.lotId], references: [scrapLots.id] }),
  recycler: one(users, { fields: [bids.recyclerId], references: [users.id] }),
}));

export const pickupsRelations = relations(pickups, ({ one }) => ({
  lot: one(scrapLots, { fields: [pickups.lotId], references: [scrapLots.id] }),
  winningBid: one(bids, { fields: [pickups.winningBidId], references: [bids.id] }),
  receipt: one(weighReceipts),
}));

export const weighReceiptsRelations = relations(weighReceipts, ({ one }) => ({
  pickup: one(pickups, { fields: [weighReceipts.pickupId], references: [pickups.id] }),
  approvedBy: one(users, { fields: [weighReceipts.approvedById], references: [users.id] }),
  esgLog: one(esgLogs),
}));

export const esgLogsRelations = relations(esgLogs, ({ one }) => ({
  seller: one(users, { fields: [esgLogs.sellerId], references: [users.id] }),
  receipt: one(weighReceipts, { fields: [esgLogs.receiptId], references: [weighReceipts.id] }),
}));
