import { desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { bids, esgLogs, pickups, scrapLots, users, weighReceipts } from './schema.ts';
import {
  CATEGORY_DEFAULT_IMAGE,
  CO2_FACTOR_BY_CATEGORY,
  type ScrapCategory,
  calculateVariancePct,
  classifyVariance,
} from '../lib/domain.ts';
import { buildReceiptHash, ensureSeeded } from './seed.ts';

const ADMIN_EMAIL = 'zafar.ismail.rak@gmail.com';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error [${context}]:`, error);
  if (error instanceof Error && (error as Error & { isAppError?: boolean }).isAppError) {
    throw error;
  }
  throw new Error('Database operation failed. Please try again.', { cause: error });
}

function appError(message: string, statusCode = 400): Error & { isAppError: true; statusCode: number } {
  const err = new Error(message) as Error & { isAppError: true; statusCode: number };
  err.isAppError = true;
  err.statusCode = statusCode;
  return err;
}

export async function getOrCreateUserFromAuth(uid: string, email: string, displayName?: string) {
  try {
    await ensureSeeded();
    const isInitialAdmin = email.toLowerCase() === ADMIN_EMAIL;
    const defaultCompany = displayName?.trim()
      ? displayName.trim()
      : email.split('@')[0] || 'Karachi Partner';

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      if (isInitialAdmin && current.role !== 'admin') {
        const [promoted] = await db
          .update(users)
          .set({ role: 'admin', verifiedStatus: 'verified', email })
          .where(eq(users.id, current.id))
          .returning();
        return promoted;
      }
      if (current.email !== email) {
        const [updated] = await db
          .update(users)
          .set({ email })
          .where(eq(users.id, current.id))
          .returning();
        return updated;
      }
      return current;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        role: isInitialAdmin ? 'admin' : 'generator',
        companyName: isInitialAdmin ? `${defaultCompany} (Auditor)` : defaultCompany,
        ntnOrLicense: isInitialAdmin ? 'SEPA-KHI-ADMIN' : '',
        zone: 'SITE',
        phone: '',
        depositTokenPkr: isInitialAdmin ? 200000 : 50000,
        verifiedStatus: 'verified',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return created;
  } catch (error) {
    wrapDbError('getOrCreateUserFromAuth', error);
  }
}

export async function updateUserProfile(
  uid: string,
  input: {
    companyName: string;
    ntnOrLicense: string;
    zone: string;
    phone: string;
    role?: 'generator' | 'recycler';
    depositTokenPkr?: number;
  },
) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length === 0) {
      throw appError('Account not found.', 404);
    }
    const current = existing[0];
    const nextRole = current.role === 'admin' ? 'admin' : input.role ?? current.role;

    const [updated] = await db
      .update(users)
      .set({
        companyName: input.companyName,
        ntnOrLicense: input.ntnOrLicense,
        zone: input.zone,
        phone: input.phone,
        role: nextRole,
        depositTokenPkr:
          input.depositTokenPkr !== undefined ? input.depositTokenPkr : current.depositTokenPkr,
      })
      .where(eq(users.id, current.id))
      .returning();

    return updated;
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

export async function listAllMarketplaceData() {
  try {
    await ensureSeeded();
    const [allUsers, allLots, allBids, allPickups, allReceipts, allEsg] = await Promise.all([
      db
        .select({
          id: users.id,
          role: users.role,
          companyName: users.companyName,
          ntnOrLicense: users.ntnOrLicense,
          zone: users.zone,
          phone: users.phone,
          depositTokenPkr: users.depositTokenPkr,
          verifiedStatus: users.verifiedStatus,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db.select().from(scrapLots).orderBy(desc(scrapLots.createdAt)),
      db.select().from(bids).orderBy(desc(bids.ratePerKg), desc(bids.createdAt)),
      db.select().from(pickups).orderBy(desc(pickups.createdAt)),
      db.select().from(weighReceipts).orderBy(desc(weighReceipts.issuedAt)),
      db.select().from(esgLogs).orderBy(desc(esgLogs.createdAt)),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const bidsByLot = new Map<number, Array<(typeof allBids)[number] & { recyclerName: string; recyclerVerified: string; recyclerZone: string; recyclerNtn: string }>>();
    for (const b of allBids) {
      const rec = userMap.get(b.recyclerId);
      const list = bidsByLot.get(b.lotId) ?? [];
      list.push({
        ...b,
        recyclerName: rec?.companyName ?? 'Unknown Recycler',
        recyclerVerified: rec?.verifiedStatus ?? 'pending',
        recyclerZone: rec?.zone ?? 'Karachi',
        recyclerNtn: rec?.ntnOrLicense ?? '',
      });
      bidsByLot.set(b.lotId, list);
    }

    const receiptByPickup = new Map<number, (typeof allReceipts)[number]>();
    for (const r of allReceipts) {
      receiptByPickup.set(r.pickupId, r);
    }

    const pickupByLot = new Map<
      number,
      (typeof allPickups)[number] & { receipt: (typeof allReceipts)[number] | null }
    >();
    for (const p of allPickups) {
      pickupByLot.set(p.lotId, {
        ...p,
        receipt: receiptByPickup.get(p.id) ?? null,
      });
    }

    const enrichedLots = allLots.map((lot) => {
      const seller = userMap.get(lot.sellerId);
      const lotBids = bidsByLot.get(lot.id) ?? [];
      const activeBids = lotBids.filter((b) => b.status === 'active');
      const winningBid = lotBids.find((b) => b.status === 'won') ?? null;
      const bestBid = winningBid ?? activeBids[0] ?? null;

      return {
        ...lot,
        sellerName: seller?.companyName ?? 'Karachi Factory',
        sellerNtn: seller?.ntnOrLicense ?? '',
        sellerPhone: seller?.phone ?? '',
        sellerVerified: seller?.verifiedStatus ?? 'verified',
        bidCount: lotBids.length,
        bestBid,
        winningBid,
        bids: lotBids,
        pickup: pickupByLot.get(lot.id) ?? null,
      };
    });

    const totalDivertedKg = allEsg.reduce((acc, row) => acc + row.landfillDivertedKg, 0);
    const totalCo2SavedKg = allEsg.reduce((acc, row) => acc + row.co2SavedEst, 0);
    const totalSettledPkr = allReceipts
      .filter((r) => r.varianceFlag !== 'dispute_flag')
      .reduce((acc, r) => acc + r.finalAmount, 0);
    const openLotCount = enrichedLots.filter((l) => l.status === 'open').length;
    const openVolumeKg = enrichedLots
      .filter((l) => l.status === 'open')
      .reduce((acc, l) => acc + l.estimatedKg, 0);
    const disputeCount = allReceipts.filter((r) => r.varianceFlag === 'dispute_flag').length;
    const verifiedRecyclers = allUsers.filter(
      (u) => u.role === 'recycler' && u.verifiedStatus === 'verified',
    ).length;

    const categoryTotalsMap = new Map<string, { category: string; kg: number; co2Kg: number; lots: number }>();
    for (const row of allEsg) {
      const prev = categoryTotalsMap.get(row.category) ?? { category: row.category, kg: 0, co2Kg: 0, lots: 0 };
      prev.kg += row.landfillDivertedKg;
      prev.co2Kg += row.co2SavedEst;
      prev.lots += 1;
      categoryTotalsMap.set(row.category, prev);
    }

    const zoneVolumeMap = new Map<string, { zone: string; kg: number; lots: number }>();
    for (const lot of enrichedLots) {
      const prev = zoneVolumeMap.get(lot.zone) ?? { zone: lot.zone, kg: 0, lots: 0 };
      prev.kg += lot.estimatedKg;
      prev.lots += 1;
      zoneVolumeMap.set(lot.zone, prev);
    }

    const enrichedReceipts = allReceipts.map((r) => {
      const p = allPickups.find((x) => x.id === r.pickupId);
      const lot = p ? enrichedLots.find((l) => l.id === p.lotId) : undefined;
      const winBid = p ? allBids.find((b) => b.id === p.winningBidId) : undefined;
      const recycler = winBid ? userMap.get(winBid.recyclerId) : undefined;
      const approver = r.approvedById ? userMap.get(r.approvedById) : undefined;
      return {
        ...r,
        lotCode: lot?.lotCode ?? '',
        lotTitle: lot?.title ?? '',
        category: lot?.category ?? '',
        subGrade: lot?.subGrade ?? '',
        zone: lot?.zone ?? '',
        sellerName: lot?.sellerName ?? '',
        sellerNtn: lot?.sellerNtn ?? '',
        recyclerName: recycler?.companyName ?? '',
        recyclerNtn: recycler?.ntnOrLicense ?? '',
        vehicleNo: p?.vehicleNo ?? '',
        driverName: p?.driverName ?? '',
        approverName: approver?.companyName ?? '',
      };
    });

    return {
      stats: {
        openLotCount,
        openVolumeKg: Math.round(openVolumeKg),
        totalDivertedKg: Math.round(totalDivertedKg),
        totalCo2SavedKg: Math.round(totalCo2SavedKg),
        totalSettledPkr: Math.round(totalSettledPkr),
        disputeCount,
        verifiedRecyclers,
      },
      lots: enrichedLots,
      users: allUsers,
      receipts: enrichedReceipts,
      esgLogs: allEsg.map((e) => ({
        ...e,
        sellerName: userMap.get(e.sellerId)?.companyName ?? 'Karachi Factory',
      })),
      charts: {
        categoryDiversion: Array.from(categoryTotalsMap.values()),
        zoneSupply: Array.from(zoneVolumeMap.values()).sort((a, b) => b.kg - a.kg),
      },
    };
  } catch (error) {
    wrapDbError('listAllMarketplaceData', error);
  }
}

export async function createScrapLot(
  seller: typeof users.$inferSelect,
  input: {
    title: string;
    category: ScrapCategory;
    subGrade: string;
    estimatedKg: number;
    zone: string;
    pickupWindow: string;
    reserveRatePkr: number;
    bidDurationHours: number;
    notes: string;
  },
) {
  try {
    await ensureSeeded();
    const lotNum = Math.floor(1100 + Math.random() * 8800);
    const lotCode = `LOT-KHI-${lotNum}`;
    const deadline = new Date(Date.now() + input.bidDurationHours * 3600 * 1000);

    const [created] = await db
      .insert(scrapLots)
      .values({
        lotCode,
        sellerId: seller.id,
        title: input.title,
        category: input.category,
        subGrade: input.subGrade,
        estimatedKg: input.estimatedKg,
        zone: input.zone,
        pickupWindow: input.pickupWindow,
        reserveRatePkr: input.reserveRatePkr,
        imageUrl: CATEGORY_DEFAULT_IMAGE[input.category],
        notes: input.notes,
        status: 'open',
        bidDeadline: deadline,
      })
      .returning();

    return created;
  } catch (error) {
    wrapDbError('createScrapLot', error);
  }
}

export async function placeBid(
  bidder: typeof users.$inferSelect,
  input: {
    lotId: number;
    ratePerKg: number;
    pickupEta: string;
    depositPledgedPkr: number;
    notes: string;
  },
) {
  try {
    if (bidder.verifiedStatus !== 'verified' && bidder.role !== 'admin') {
      throw appError('Your recycler profile must be verified by an auditor before bidding.', 403);
    }

    const [lot] = await db.select().from(scrapLots).where(eq(scrapLots.id, input.lotId)).limit(1);
    if (!lot) throw appError('Scrap lot not found.', 404);
    if (lot.status !== 'open') throw appError('Bidding is closed for this lot.', 409);
    if (lot.sellerId === bidder.id && bidder.role !== 'admin') {
      throw appError('You cannot bid on your own lot.', 400);
    }
    if (new Date(lot.bidDeadline).getTime() <= Date.now()) {
      throw appError('The bidding deadline for this lot has passed.', 409);
    }
    if (input.ratePerKg < lot.reserveRatePkr) {
      throw appError(`Bid rate must be at least PKR ${lot.reserveRatePkr}/kg (reserve floor).`, 400);
    }

    const totalAmount = Math.round(input.ratePerKg * lot.estimatedKg);
    const [created] = await db
      .insert(bids)
      .values({
        lotId: lot.id,
        recyclerId: bidder.id,
        ratePerKg: input.ratePerKg,
        totalAmount,
        pickupEta: input.pickupEta,
        depositPledgedPkr: input.depositPledgedPkr,
        notes: input.notes,
        status: 'active',
      })
      .returning();

    return created;
  } catch (error) {
    wrapDbError('placeBid', error);
  }
}

export async function awardBid(
  actor: typeof users.$inferSelect,
  input: { lotId: number; bidId: number; vehicleNo?: string; driverName?: string },
) {
  try {
    return await db.transaction(async (tx) => {
      const [lot] = await tx
        .select()
        .from(scrapLots)
        .where(eq(scrapLots.id, input.lotId))
        .limit(1);
      if (!lot) throw appError('Scrap lot not found.', 404);
      if (lot.sellerId !== actor.id && actor.role !== 'admin') {
        throw appError('Only the lot owner or an auditor can award a bid.', 403);
      }
      if (lot.status !== 'open') {
        throw appError('This lot has already been awarded or closed.', 409);
      }

      const [winningBid] = await tx
        .select()
        .from(bids)
        .where(eq(bids.id, input.bidId))
        .limit(1);
      if (!winningBid || winningBid.lotId !== lot.id) {
        throw appError('Bid not found for this lot.', 404);
      }

      // Reject all other bids on this lot atomically
      const lotBids = await tx.select({ id: bids.id }).from(bids).where(eq(bids.lotId, lot.id));
      const loserIds = lotBids.map((b) => b.id).filter((id) => id !== winningBid.id);
      if (loserIds.length > 0) {
        await tx.update(bids).set({ status: 'rejected' }).where(inArray(bids.id, loserIds));
      }

      await tx.update(bids).set({ status: 'won' }).where(eq(bids.id, winningBid.id));
      await tx.update(scrapLots).set({ status: 'awarded' }).where(eq(scrapLots.id, lot.id));

      const [pickup] = await tx
        .insert(pickups)
        .values({
          lotId: lot.id,
          winningBidId: winningBid.id,
          vehicleNo: input.vehicleNo?.trim() || 'PENDING-ASSIGN',
          driverName: input.driverName?.trim() || '',
          scheduledAt: new Date(Date.now() + 4 * 3600 * 1000),
          status: 'scheduled',
        })
        .returning();

      return { lotId: lot.id, winningBidId: winningBid.id, pickup };
    });
  } catch (error) {
    wrapDbError('awardBid', error);
  }
}

export async function dispatchPickup(
  actor: typeof users.$inferSelect,
  input: { pickupId: number; vehicleNo: string; driverName: string; status: 'dispatched' | 'at_weighbridge' },
) {
  try {
    const [pickup] = await db.select().from(pickups).where(eq(pickups.id, input.pickupId)).limit(1);
    if (!pickup) throw appError('Pickup record not found.', 404);
    const [winBid] = await db.select().from(bids).where(eq(bids.id, pickup.winningBidId)).limit(1);
    const [lot] = await db.select().from(scrapLots).where(eq(scrapLots.id, pickup.lotId)).limit(1);
    if (!lot || !winBid) throw appError('Associated lot or winning bid not found.', 404);

    if (actor.role !== 'admin' && actor.id !== winBid.recyclerId && actor.id !== lot.sellerId) {
      throw appError('Not authorized to update dispatch for this pickup.', 403);
    }

    const [updated] = await db
      .update(pickups)
      .set({
        vehicleNo: input.vehicleNo,
        driverName: input.driverName,
        status: input.status,
      })
      .where(eq(pickups.id, pickup.id))
      .returning();

    await db.update(scrapLots).set({ status: 'in_transit' }).where(eq(scrapLots.id, lot.id));
    return updated;
  } catch (error) {
    wrapDbError('dispatchPickup', error);
  }
}

export async function issueWeighReceipt(
  actor: typeof users.$inferSelect,
  input: { pickupId: number; grossKg: number; tareKg: number; disputeNote?: string },
) {
  try {
    if (input.grossKg <= input.tareKg) {
      throw appError('Gross weight must be greater than tare weight.', 400);
    }

    return await db.transaction(async (tx) => {
      const [pickup] = await tx.select().from(pickups).where(eq(pickups.id, input.pickupId)).limit(1);
      if (!pickup) throw appError('Pickup record not found.', 404);

      const existingRcp = await tx
        .select()
        .from(weighReceipts)
        .where(eq(weighReceipts.pickupId, pickup.id))
        .limit(1);
      if (existingRcp.length > 0) {
        throw appError('A weighbridge receipt has already been issued for this pickup.', 409);
      }

      const [lot] = await tx.select().from(scrapLots).where(eq(scrapLots.id, pickup.lotId)).limit(1);
      const [winBid] = await tx.select().from(bids).where(eq(bids.id, pickup.winningBidId)).limit(1);
      if (!lot || !winBid) throw appError('Lot or winning bid missing.', 404);

      if (actor.role !== 'admin' && actor.id !== lot.sellerId && actor.id !== winBid.recyclerId) {
        throw appError('Not authorized to log weighbridge receipt.', 403);
      }

      const netKg = Math.round((input.grossKg - input.tareKg) * 10) / 10;
      const variancePct = calculateVariancePct(lot.estimatedKg, netKg);
      const varianceFlag = classifyVariance(variancePct);
      const finalAmount = Math.round(netKg * winBid.ratePerKg);
      const issuedAt = new Date();
      const receiptCode = `RCP-2026-${Math.floor(1000 + Math.random() * 8999)}`;
      const receiptHash = buildReceiptHash({
        receiptCode,
        lotCode: lot.lotCode,
        grossKg: input.grossKg,
        tareKg: input.tareKg,
        netKg,
        ratePerKg: winBid.ratePerKg,
        finalAmount,
        issuedAtIso: issuedAt.toISOString(),
      });

      const [receipt] = await tx
        .insert(weighReceipts)
        .values({
          pickupId: pickup.id,
          receiptCode,
          grossKg: input.grossKg,
          tareKg: input.tareKg,
          netKg,
          estimatedKgSnapshot: lot.estimatedKg,
          variancePct,
          ratePerKgSnapshot: winBid.ratePerKg,
          finalAmount,
          varianceFlag,
          receiptHash,
          disputeNote:
            input.disputeNote?.trim() ||
            (varianceFlag === 'dispute_flag'
              ? `Variance of ${variancePct > 0 ? '+' : ''}${variancePct}% exceeds ±5% auto-clear tolerance.`
              : ''),
          issuedAt,
        })
        .returning();

      const nextLotStatus = varianceFlag === 'auto_clear' ? 'completed' : 'disputed';
      const nextPickupStatus = varianceFlag === 'auto_clear' ? 'completed' : 'at_weighbridge';

      await tx.update(scrapLots).set({ status: nextLotStatus }).where(eq(scrapLots.id, lot.id));
      await tx.update(pickups).set({ status: nextPickupStatus }).where(eq(pickups.id, pickup.id));

      if (varianceFlag === 'auto_clear') {
        const factor = CO2_FACTOR_BY_CATEGORY[lot.category as ScrapCategory] ?? 1.0;
        await tx.insert(esgLogs).values({
          sellerId: lot.sellerId,
          receiptId: receipt.id,
          category: lot.category,
          co2SavedEst: Math.round(netKg * factor * 10) / 10,
          landfillDivertedKg: netKg,
          period: issuedAt.toISOString().slice(0, 7),
        });
      }

      return receipt;
    });
  } catch (error) {
    wrapDbError('issueWeighReceipt', error);
  }
}

export async function approveReceiptDispute(
  admin: typeof users.$inferSelect,
  input: { receiptId: number; resolutionNote: string },
) {
  try {
    if (admin.role !== 'admin') {
      throw appError('Only an Admin / Auditor can approve flagged receipts.', 403);
    }

    return await db.transaction(async (tx) => {
      const [receipt] = await tx
        .select()
        .from(weighReceipts)
        .where(eq(weighReceipts.id, input.receiptId))
        .limit(1);
      if (!receipt) throw appError('Receipt not found.', 404);

      const [pickup] = await tx.select().from(pickups).where(eq(pickups.id, receipt.pickupId)).limit(1);
      if (!pickup) throw appError('Pickup not found.', 404);

      const [lot] = await tx.select().from(scrapLots).where(eq(scrapLots.id, pickup.lotId)).limit(1);
      if (!lot) throw appError('Lot not found.', 404);

      const [updated] = await tx
        .update(weighReceipts)
        .set({
          varianceFlag: 'approved',
          approvedById: admin.id,
          disputeNote: input.resolutionNote || receipt.disputeNote,
        })
        .where(eq(weighReceipts.id, receipt.id))
        .returning();

      await tx.update(scrapLots).set({ status: 'completed' }).where(eq(scrapLots.id, lot.id));
      await tx.update(pickups).set({ status: 'completed' }).where(eq(pickups.id, pickup.id));

      const existingEsg = await tx
        .select()
        .from(esgLogs)
        .where(eq(esgLogs.receiptId, receipt.id))
        .limit(1);
      if (existingEsg.length === 0) {
        const factor = CO2_FACTOR_BY_CATEGORY[lot.category as ScrapCategory] ?? 1.0;
        await tx.insert(esgLogs).values({
          sellerId: lot.sellerId,
          receiptId: receipt.id,
          category: lot.category,
          co2SavedEst: Math.round(receipt.netKg * factor * 10) / 10,
          landfillDivertedKg: receipt.netKg,
          period: receipt.issuedAt.toISOString().slice(0, 7),
        });
      }

      return updated;
    });
  } catch (error) {
    wrapDbError('approveReceiptDispute', error);
  }
}

export async function verifyPartnerStatus(
  admin: typeof users.$inferSelect,
  input: { userId: number; verifiedStatus: 'verified' | 'pending' | 'suspended' },
) {
  try {
    if (admin.role !== 'admin') {
      throw appError('Only an Admin / Auditor can update verification status.', 403);
    }

    const [updated] = await db
      .update(users)
      .set({ verifiedStatus: input.verifiedStatus })
      .where(eq(users.id, input.userId))
      .returning({
        id: users.id,
        companyName: users.companyName,
        role: users.role,
        verifiedStatus: users.verifiedStatus,
      });

    if (!updated) throw appError('Partner account not found.', 404);
    return updated;
  } catch (error) {
    wrapDbError('verifyPartnerStatus', error);
  }
}
