import crypto from 'node:crypto';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { bids, esgLogs, pickups, scrapLots, users, weighReceipts } from './schema.ts';
import {
  CATEGORY_DEFAULT_IMAGE,
  CO2_FACTOR_BY_CATEGORY,
  type ScrapCategory,
  calculateVariancePct,
  classifyVariance,
} from '../lib/domain.ts';

export function buildReceiptHash(payload: {
  receiptCode: string;
  lotCode: string;
  grossKg: number;
  tareKg: number;
  netKg: number;
  ratePerKg: number;
  finalAmount: number;
  issuedAtIso: string;
}): string {
  const canonical = [
    payload.receiptCode,
    payload.lotCode,
    payload.grossKg.toFixed(1),
    payload.tareKg.toFixed(1),
    payload.netKg.toFixed(1),
    payload.ratePerKg.toFixed(2),
    payload.finalAmount.toFixed(0),
    payload.issuedAtIso,
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

let seedPromise: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeedIfEmpty().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeedIfEmpty(): Promise<void> {
  const [{ value: existingLots }] = await db.select({ value: count() }).from(scrapLots);
  if (Number(existingLots) > 0) {
    return;
  }

  console.info('Seeding KaarigarWaste Karachi marketplace sample data...');

  const now = Date.now();
  const hoursFromNow = (h: number) => new Date(now + h * 3600 * 1000);
  const daysAgo = (d: number) => new Date(now - d * 24 * 3600 * 1000);

  const seedUsers = [
    {
      uid: 'seed_admin_auditor',
      email: 'audit@factoryloop.pk',
      role: 'admin',
      companyName: 'KaarigarWaste Audit Desk',
      ntnOrLicense: 'SEPA-KHI-AUD-001',
      zone: 'SITE',
      phone: '+92 21 3257 4410',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_gen_indus_pack',
      email: 'dispatch@induspackaging.pk',
      role: 'generator',
      companyName: 'Indus Packaging Mills Ltd',
      ntnOrLicense: 'NTN-4120891-3',
      zone: 'SITE',
      phone: '+92 21 3256 1820',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_gen_korangi_apparel',
      email: 'sourcing@korangiapparel.pk',
      role: 'generator',
      companyName: 'Korangi Denim & Knitwear',
      ntnOrLicense: 'NTN-5891032-7',
      zone: 'Korangi',
      phone: '+92 21 3505 7144',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_gen_landhi_bev',
      email: 'plant@landhibeverages.pk',
      role: 'generator',
      companyName: 'Crescent Bottling & Foods',
      ntnOrLicense: 'NTN-3309412-1',
      zone: 'Landhi',
      phone: '+92 21 3501 2905',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_gen_saddar_traders',
      email: 'ops@zainabwholesale.pk',
      role: 'generator',
      companyName: 'Zainab Garment Chambers',
      ntnOrLicense: 'NTN-7741290-8',
      zone: 'Zainab Market',
      phone: '+92 21 3566 8021',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_gen_north_eng',
      email: 'scrap@mehrametalworks.pk',
      role: 'generator',
      companyName: 'Mehran Precision Stamping',
      ntnOrLicense: 'NTN-6120984-5',
      zone: 'North Karachi',
      phone: '+92 21 3695 1132',
      depositTokenPkr: 0,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_rec_pakfiber',
      email: 'bids@pakfiber.pk',
      role: 'recycler',
      companyName: 'PakFiber Recovery Mills',
      ntnOrLicense: 'EPA-RECY-2041',
      zone: 'Korangi',
      phone: '+92 300 2184901',
      depositTokenPkr: 150000,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_rec_greenloop',
      email: 'procurement@greenlooppet.pk',
      role: 'recycler',
      companyName: 'GreenLoop Polymers Karachi',
      ntnOrLicense: 'EPA-RECY-1187',
      zone: 'SITE',
      phone: '+92 321 9241108',
      depositTokenPkr: 200000,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_rec_sindhmetal',
      email: 'buying@sindhsmelters.pk',
      role: 'recycler',
      companyName: 'Sindh Alloys & Recovery',
      ntnOrLicense: 'EPA-RECY-3092',
      zone: 'Landhi',
      phone: '+92 333 3810042',
      depositTokenPkr: 250000,
      verifiedStatus: 'verified',
    },
    {
      uid: 'seed_rec_coastal_pending',
      email: 'yard@coastalscrap.pk',
      role: 'recycler',
      companyName: 'Coastal Reclaim Traders',
      ntnOrLicense: 'NTN-8823410-9',
      zone: 'Saddar',
      phone: '+92 345 2018874',
      depositTokenPkr: 50000,
      verifiedStatus: 'pending',
    },
  ];

  for (const u of seedUsers) {
    await db
      .insert(users)
      .values(u)
      .onConflictDoNothing({ target: users.uid });
  }

  const allUsers = await db.select().from(users);
  const byUid = new Map(allUsers.map((u) => [u.uid, u]));

  const adminUser = byUid.get('seed_admin_auditor')!;
  const indusPack = byUid.get('seed_gen_indus_pack')!;
  const korangiApparel = byUid.get('seed_gen_korangi_apparel')!;
  const landhiBev = byUid.get('seed_gen_landhi_bev')!;
  const saddarTraders = byUid.get('seed_gen_saddar_traders')!;
  const northEng = byUid.get('seed_gen_north_eng')!;

  const pakFiber = byUid.get('seed_rec_pakfiber')!;
  const greenLoop = byUid.get('seed_rec_greenloop')!;
  const sindhMetal = byUid.get('seed_rec_sindhmetal')!;

  const lotDefs: Array<{
    lotCode: string;
    sellerId: number;
    title: string;
    category: ScrapCategory;
    subGrade: string;
    estimatedKg: number;
    zone: string;
    pickupWindow: string;
    reserveRatePkr: number;
    status: string;
    bidDeadline: Date;
    notes: string;
    createdAt: Date;
  }> = [
    {
      lotCode: 'LOT-KHI-1041',
      sellerId: indusPack.id,
      title: 'Baled OCC Corrugated Cartons — Gate 3',
      category: 'Cardboard',
      subGrade: 'OCC 11 Baled',
      estimatedKg: 1450,
      zone: 'SITE',
      pickupWindow: 'Tomorrow, 09:00–13:00',
      reserveRatePkr: 52,
      status: 'open',
      bidDeadline: hoursFromNow(14),
      notes: 'Dry indoor storage, strapped on 4 standard wooden pallets. Forklift loading included.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1042',
      sellerId: korangiApparel.id,
      title: 'Sorted Indigo Denim Katran (Zero Hardware)',
      category: 'Textile Katran',
      subGrade: 'Indigo Denim Clips',
      estimatedKg: 820,
      zone: 'Korangi',
      pickupWindow: 'Within 48 hrs, 10:00–17:00',
      reserveRatePkr: 72,
      status: 'open',
      bidDeadline: hoursFromNow(9),
      notes: 'Clean cutting-room offcuts packed in 40 woven sacks. No zippers or rivets.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1043',
      sellerId: landhiBev.id,
      title: 'Compressed Clear PET Preform & Bottle Bales',
      category: 'PET',
      subGrade: 'Clear Baled Bottles',
      estimatedKg: 1120,
      zone: 'Landhi',
      pickupWindow: 'Tomorrow, 14:00–18:00',
      reserveRatePkr: 130,
      status: 'open',
      bidDeadline: hoursFromNow(3),
      notes: 'Labels removed on 80% of batch. Moisture below 2%. Weighbridge inside plant gate.',
      createdAt: daysAgo(2),
    },
    {
      lotCode: 'LOT-KHI-1044',
      sellerId: northEng.id,
      title: 'Clean Aluminum Sheet Stamping Offcuts',
      category: 'Metal',
      subGrade: 'Aluminum Sheet Offcuts',
      estimatedKg: 640,
      zone: 'North Karachi',
      pickupWindow: 'Friday, 08:30–12:30',
      reserveRatePkr: 525,
      status: 'open',
      bidDeadline: hoursFromNow(22),
      notes: 'Grade 6061 sheet skeletons in clean dry skip. Direct crane/manual loading bay.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1045',
      sellerId: saddarTraders.id,
      title: '100% Cotton White Jersey Cut-Pieces',
      category: 'Textile Katran',
      subGrade: '100% Cotton White',
      estimatedKg: 380,
      zone: 'Zainab Market',
      pickupWindow: 'Night loading 21:00–01:00',
      reserveRatePkr: 114,
      status: 'open',
      bidDeadline: hoursFromNow(6),
      notes: 'Market alley truck access restricted to Suzuki/Shehzore before midnight.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1046',
      sellerId: indusPack.id,
      title: 'Kraft Corrugated Die-Cut Sheet Trim',
      category: 'Cardboard',
      subGrade: 'Flat Die-Cut Sheets',
      estimatedKg: 950,
      zone: 'SITE',
      pickupWindow: 'Saturday, 09:00–14:00',
      reserveRatePkr: 56,
      status: 'open',
      bidDeadline: hoursFromNow(30),
      notes: 'Single-wall virgin kraft edge trim from automatic box maker.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1047',
      sellerId: landhiBev.id,
      title: 'HDPE Blow-Mold Bottle Runners & Rejects',
      category: 'Plastic Trimmings',
      subGrade: 'HDPE Blow-Mold Runners',
      estimatedKg: 540,
      zone: 'Landhi',
      pickupWindow: 'Next Mon, 09:00–15:00',
      reserveRatePkr: 170,
      status: 'open',
      bidDeadline: hoursFromNow(40),
      notes: 'Natural white unprinted HDPE parison trimmings, zero oil contamination.',
      createdAt: daysAgo(2),
    },
    {
      lotCode: 'LOT-KHI-1048',
      sellerId: saddarTraders.id,
      title: 'Mixed Commercial Duplex Carton Stack',
      category: 'Cardboard',
      subGrade: 'Mixed Duplex Cartons',
      estimatedKg: 520,
      zone: 'Saddar',
      pickupWindow: 'Evening, 19:00–22:00',
      reserveRatePkr: 40,
      status: 'open',
      bidDeadline: hoursFromNow(18),
      notes: 'Flattened retail shipping cartons bundled from electronics corridor.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1049',
      sellerId: northEng.id,
      title: 'Mild Steel CRC Punching Skeletons',
      category: 'Metal',
      subGrade: 'Mild Steel Punching',
      estimatedKg: 2150,
      zone: 'North Karachi',
      pickupWindow: 'Tomorrow, 09:00–16:00',
      reserveRatePkr: 165,
      status: 'open',
      bidDeadline: hoursFromNow(11),
      notes: '2mm CRC press scrap, stacked flat in steel bin for quick tipper transfer.',
      createdAt: daysAgo(1),
    },
    {
      lotCode: 'LOT-KHI-1050',
      sellerId: korangiApparel.id,
      title: 'Combed Knitted Jersey Heather Katran',
      category: 'Textile Katran',
      subGrade: 'Combed Knitted Jersey',
      estimatedKg: 680,
      zone: 'Korangi',
      pickupWindow: 'Today, 16:00–19:00',
      reserveRatePkr: 94,
      status: 'open',
      bidDeadline: hoursFromNow(2),
      notes: 'Export-grade combed cotton jersey offcuts. Immediate gate clearance ready.',
      createdAt: daysAgo(2),
    },
    // Awarded lot awaiting truck dispatch
    {
      lotCode: 'LOT-KHI-1035',
      sellerId: indusPack.id,
      title: 'Kraft Corrugated Master Cartons — Bay 2',
      category: 'Cardboard',
      subGrade: 'Kraft Corrugated',
      estimatedKg: 1600,
      zone: 'SITE',
      pickupWindow: 'Today, 15:00–18:00',
      reserveRatePkr: 58,
      status: 'awarded',
      bidDeadline: daysAgo(1),
      notes: 'Bid awarded to PakFiber Recovery Mills. Truck dispatch scheduled.',
      createdAt: daysAgo(4),
    },
    // In-transit lot ready for weighbridge entry
    {
      lotCode: 'LOT-KHI-1036',
      sellerId: landhiBev.id,
      title: 'Post-Industrial PET Preform Scrap Lot',
      category: 'PET',
      subGrade: 'Post-Industrial Preforms',
      estimatedKg: 900,
      zone: 'Landhi',
      pickupWindow: 'In transit to weighbridge',
      reserveRatePkr: 142,
      status: 'in_transit',
      bidDeadline: daysAgo(2),
      notes: 'Sealed container dispatched. Ready for gross/tare weighbridge logging.',
      createdAt: daysAgo(5),
    },
    // Completed auto-cleared lot #1
    {
      lotCode: 'LOT-KHI-1028',
      sellerId: korangiApparel.id,
      title: 'Cotton White Katran Weekly Clearance',
      category: 'Textile Katran',
      subGrade: '100% Cotton White',
      estimatedKg: 1000,
      zone: 'Korangi',
      pickupWindow: 'Completed',
      reserveRatePkr: 112,
      status: 'completed',
      bidDeadline: daysAgo(12),
      notes: 'Settled within 5% tolerance. ESG certificate logged.',
      createdAt: daysAgo(14),
    },
    // Completed auto-cleared lot #2
    {
      lotCode: 'LOT-KHI-1029',
      sellerId: indusPack.id,
      title: 'OCC 11 Cardboard Warehouse Bales',
      category: 'Cardboard',
      subGrade: 'OCC 11 Baled',
      estimatedKg: 2400,
      zone: 'SITE',
      pickupWindow: 'Completed',
      reserveRatePkr: 51,
      status: 'completed',
      bidDeadline: daysAgo(10),
      notes: 'Weekly baler output diverted to PakFiber mills.',
      createdAt: daysAgo(13),
    },
    // Completed auto-cleared lot #3
    {
      lotCode: 'LOT-KHI-1030',
      sellerId: northEng.id,
      title: 'Stainless 304 CNC Turnings Batch',
      category: 'Metal',
      subGrade: 'Stainless 304 Turnings',
      estimatedKg: 750,
      zone: 'North Karachi',
      pickupWindow: 'Completed',
      reserveRatePkr: 470,
      status: 'completed',
      bidDeadline: daysAgo(8),
      notes: 'Centrifuged dry turnings, direct furnace transfer.',
      createdAt: daysAgo(10),
    },
    // Disputed lot (>5% weight mismatch awaiting Auditor sign-off)
    {
      lotCode: 'LOT-KHI-1032',
      sellerId: landhiBev.id,
      title: 'LDPE Clear Shrink Film Roll Trimmings',
      category: 'Plastic Trimmings',
      subGrade: 'LDPE Shrink Film Clear',
      estimatedKg: 800,
      zone: 'Landhi',
      pickupWindow: 'Flagged at Weighbridge',
      reserveRatePkr: 132,
      status: 'disputed',
      bidDeadline: daysAgo(3),
      notes: 'Actual net weight 734 kg (-8.3% variance vs estimate) — flagged for auditor review.',
      createdAt: daysAgo(6),
    },
  ];

  const insertedLots: Record<string, typeof scrapLots.$inferSelect> = {};
  for (const l of lotDefs) {
    const [row] = await db
      .insert(scrapLots)
      .values({
        ...l,
        imageUrl: CATEGORY_DEFAULT_IMAGE[l.category],
      })
      .returning();
    insertedLots[row.lotCode] = row;
  }

  // Bids on open lots
  const bidSeeds: Array<{
    lotCode: string;
    recyclerId: number;
    ratePerKg: number;
    pickupEta: string;
    depositPledgedPkr: number;
    notes: string;
    status: string;
  }> = [
    { lotCode: 'LOT-KHI-1041', recyclerId: pakFiber.id, ratePerKg: 57, pickupEta: 'Tomorrow 10:00', depositPledgedPkr: 25000, notes: '20ft flatbed available', status: 'active' },
    { lotCode: 'LOT-KHI-1041', recyclerId: greenLoop.id, ratePerKg: 54.5, pickupEta: 'Tomorrow 12:30', depositPledgedPkr: 25000, notes: 'Cash-on-weighbridge settlement', status: 'active' },
    { lotCode: 'LOT-KHI-1042', recyclerId: pakFiber.id, ratePerKg: 76, pickupEta: 'Within 24 hrs', depositPledgedPkr: 30000, notes: 'Direct textile shredding line', status: 'active' },
    { lotCode: 'LOT-KHI-1042', recyclerId: greenLoop.id, ratePerKg: 79, pickupEta: 'Tomorrow 14:00', depositPledgedPkr: 30000, notes: 'Higher rate for zero-zipper lot', status: 'active' },
    { lotCode: 'LOT-KHI-1043', recyclerId: greenLoop.id, ratePerKg: 138, pickupEta: 'Tomorrow 15:00', depositPledgedPkr: 40000, notes: 'Direct hot-wash line pickup', status: 'active' },
    { lotCode: 'LOT-KHI-1043', recyclerId: pakFiber.id, ratePerKg: 133, pickupEta: 'Tomorrow 16:00', depositPledgedPkr: 40000, notes: 'Standard flatbed dispatch', status: 'active' },
    { lotCode: 'LOT-KHI-1044', recyclerId: sindhMetal.id, ratePerKg: 558, pickupEta: 'Friday 09:00', depositPledgedPkr: 60000, notes: 'XRF alloy check at gate', status: 'active' },
    { lotCode: 'LOT-KHI-1045', recyclerId: pakFiber.id, ratePerKg: 121, pickupEta: 'Tonight 22:00', depositPledgedPkr: 25000, notes: 'Shehzore loader crew included', status: 'active' },
    { lotCode: 'LOT-KHI-1046', recyclerId: pakFiber.id, ratePerKg: 60, pickupEta: 'Saturday 09:30', depositPledgedPkr: 25000, notes: 'Regular weekly mill route', status: 'active' },
    { lotCode: 'LOT-KHI-1047', recyclerId: greenLoop.id, ratePerKg: 181, pickupEta: 'Mon 10:00', depositPledgedPkr: 35000, notes: 'In-house pelletizing', status: 'active' },
    { lotCode: 'LOT-KHI-1049', recyclerId: sindhMetal.id, ratePerKg: 174, pickupEta: 'Tomorrow 10:30', depositPledgedPkr: 50000, notes: 'Magnet loader truck', status: 'active' },
    { lotCode: 'LOT-KHI-1050', recyclerId: pakFiber.id, ratePerKg: 98, pickupEta: 'Today 17:00', depositPledgedPkr: 25000, notes: 'Instant bank RTGS on slip', status: 'active' },
    { lotCode: 'LOT-KHI-1050', recyclerId: greenLoop.id, ratePerKg: 101.5, pickupEta: 'Today 17:30', depositPledgedPkr: 25000, notes: 'Dedicated pickup crew', status: 'active' },
  ];

  for (const b of bidSeeds) {
    const lot = insertedLots[b.lotCode];
    if (!lot) continue;
    await db.insert(bids).values({
      lotId: lot.id,
      recyclerId: b.recyclerId,
      ratePerKg: b.ratePerKg,
      totalAmount: Math.round(b.ratePerKg * lot.estimatedKg),
      pickupEta: b.pickupEta,
      depositPledgedPkr: b.depositPledgedPkr,
      notes: b.notes,
      status: b.status,
    });
  }

  // Helper to seed awarded / in-transit / completed / disputed lifecycles
  const createLifecycle = async (opts: {
    lotCode: string;
    winnerId: number;
    loserId: number;
    winRate: number;
    loseRate: number;
    vehicleNo: string;
    driverName: string;
    pickupStatus: string;
    scheduledAt: Date;
    receipt?: {
      receiptCode: string;
      grossKg: number;
      tareKg: number;
      issuedAt: Date;
      approvedByAdmin?: boolean;
      disputeNote?: string;
    };
  }) => {
    const lot = insertedLots[opts.lotCode]!;
    await db.insert(bids).values({
      lotId: lot.id,
      recyclerId: opts.loserId,
      ratePerKg: opts.loseRate,
      totalAmount: Math.round(opts.loseRate * lot.estimatedKg),
      pickupEta: 'Next day',
      depositPledgedPkr: 25000,
      status: 'rejected',
    });
    const [winBid] = await db
      .insert(bids)
      .values({
        lotId: lot.id,
        recyclerId: opts.winnerId,
        ratePerKg: opts.winRate,
        totalAmount: Math.round(opts.winRate * lot.estimatedKg),
        pickupEta: 'Confirmed window',
        depositPledgedPkr: 35000,
        status: 'won',
      })
      .returning();

    const [pickup] = await db
      .insert(pickups)
      .values({
        lotId: lot.id,
        winningBidId: winBid.id,
        vehicleNo: opts.vehicleNo,
        driverName: opts.driverName,
        scheduledAt: opts.scheduledAt,
        status: opts.pickupStatus,
      })
      .returning();

    if (opts.receipt) {
      const netKg = Math.round((opts.receipt.grossKg - opts.receipt.tareKg) * 10) / 10;
      const variancePct = calculateVariancePct(lot.estimatedKg, netKg);
      const rawFlag = classifyVariance(variancePct);
      const varianceFlag = opts.receipt.approvedByAdmin ? 'approved' : rawFlag;
      const finalAmount = Math.round(netKg * opts.winRate);
      const hash = buildReceiptHash({
        receiptCode: opts.receipt.receiptCode,
        lotCode: lot.lotCode,
        grossKg: opts.receipt.grossKg,
        tareKg: opts.receipt.tareKg,
        netKg,
        ratePerKg: opts.winRate,
        finalAmount,
        issuedAtIso: opts.receipt.issuedAt.toISOString(),
      });

      const [rcp] = await db
        .insert(weighReceipts)
        .values({
          pickupId: pickup.id,
          receiptCode: opts.receipt.receiptCode,
          grossKg: opts.receipt.grossKg,
          tareKg: opts.receipt.tareKg,
          netKg,
          estimatedKgSnapshot: lot.estimatedKg,
          variancePct,
          ratePerKgSnapshot: opts.winRate,
          finalAmount,
          varianceFlag,
          receiptHash: hash,
          approvedById: opts.receipt.approvedByAdmin ? adminUser.id : null,
          disputeNote: opts.receipt.disputeNote ?? '',
          issuedAt: opts.receipt.issuedAt,
        })
        .returning();

      if (varianceFlag === 'auto_clear' || varianceFlag === 'approved') {
        const factor = CO2_FACTOR_BY_CATEGORY[lot.category as ScrapCategory] ?? 1.0;
        const period = opts.receipt.issuedAt.toISOString().slice(0, 7);
        await db.insert(esgLogs).values({
          sellerId: lot.sellerId,
          receiptId: rcp.id,
          category: lot.category,
          co2SavedEst: Math.round(netKg * factor * 10) / 10,
          landfillDivertedKg: netKg,
          period,
          createdAt: opts.receipt.issuedAt,
        });
      }
    }
  };

  await createLifecycle({
    lotCode: 'LOT-KHI-1035',
    winnerId: pakFiber.id,
    loserId: greenLoop.id,
    winRate: 63.5,
    loseRate: 59,
    vehicleNo: 'KHI-TRK-4421',
    driverName: 'Salman Ahmed',
    pickupStatus: 'scheduled',
    scheduledAt: hoursFromNow(3),
  });

  await createLifecycle({
    lotCode: 'LOT-KHI-1036',
    winnerId: greenLoop.id,
    loserId: pakFiber.id,
    winRate: 151,
    loseRate: 145,
    vehicleNo: 'SINDH-JX-8190',
    driverName: 'Imran Qureshi',
    pickupStatus: 'at_weighbridge',
    scheduledAt: hoursFromNow(-1),
  });

  await createLifecycle({
    lotCode: 'LOT-KHI-1028',
    winnerId: pakFiber.id,
    loserId: greenLoop.id,
    winRate: 120,
    loseRate: 114,
    vehicleNo: 'KHI-GT-2091',
    driverName: 'Kamran Malik',
    pickupStatus: 'completed',
    scheduledAt: daysAgo(11),
    receipt: {
      receiptCode: 'RCP-2026-8812',
      grossKg: 4224,
      tareKg: 3200,
      issuedAt: daysAgo(11),
      approvedByAdmin: true,
    },
  });

  await createLifecycle({
    lotCode: 'LOT-KHI-1029',
    winnerId: pakFiber.id,
    loserId: greenLoop.id,
    winRate: 56,
    loseRate: 52.5,
    vehicleNo: 'KHI-TRK-1174',
    driverName: 'Nadeem Raza',
    pickupStatus: 'completed',
    scheduledAt: daysAgo(9),
    receipt: {
      receiptCode: 'RCP-2026-8824',
      grossKg: 6260,
      tareKg: 3820,
      issuedAt: daysAgo(9),
    },
  });

  await createLifecycle({
    lotCode: 'LOT-KHI-1030',
    winnerId: sindhMetal.id,
    loserId: greenLoop.id,
    winRate: 498,
    loseRate: 472,
    vehicleNo: 'KHI-HINO-7304',
    driverName: 'Tariq Mahmood',
    pickupStatus: 'completed',
    scheduledAt: daysAgo(7),
    receipt: {
      receiptCode: 'RCP-2026-8835',
      grossKg: 5112,
      tareKg: 4350,
      issuedAt: daysAgo(7),
      approvedByAdmin: true,
    },
  });

  await createLifecycle({
    lotCode: 'LOT-KHI-1032',
    winnerId: greenLoop.id,
    loserId: pakFiber.id,
    winRate: 141,
    loseRate: 135,
    vehicleNo: 'SINDH-KZ-5508',
    driverName: 'Bilal Siddiqui',
    pickupStatus: 'at_weighbridge',
    scheduledAt: daysAgo(2),
    receipt: {
      receiptCode: 'RCP-2026-8841',
      grossKg: 3984,
      tareKg: 3250,
      issuedAt: daysAgo(2),
      disputeNote: 'Moisture loss after unpacking at Landhi gate weighbridge. Seller verification requested.',
    },
  });

  // Historical baseline ESG records so dashboard trend charts are rich from day 1
  const existingUserCheck = await db.select().from(users).where(eq(users.uid, 'seed_gen_indus_pack'));
  if (existingUserCheck.length > 0) {
    console.info('Seed complete: 16 Karachi industrial scrap lots initialized.');
  }
}
