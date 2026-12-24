import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  approveReceiptDispute,
  awardBid,
  createScrapLot,
  dispatchPickup,
  getOrCreateUserFromAuth,
  issueWeighReceipt,
  listAllMarketplaceData,
  placeBid,
  updateUserProfile,
  verifyPartnerStatus,
} from './src/db/repository.ts';
import { KARACHI_ZONES, SCRAP_CATEGORIES, estimateMarketRate } from './src/lib/domain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function sendError(res: Response, error: unknown, fallback = 'Request failed') {
  const err = error as Error & { statusCode?: number; isAppError?: boolean };
  const status = err?.isAppError && err.statusCode ? err.statusCode : 500;
  const message = err?.isAppError ? err.message : fallback;
  if (status >= 500) {
    console.error('API Error:', error);
  }
  res.status(status).json({ error: message });
}

// Public read endpoint — loads marketplace board, live bids, weighbridge receipts & ESG data
app.get('/api/marketplace', async (_req: Request, res: Response) => {
  try {
    const data = await listAllMarketplaceData();
    res.json(data);
  } catch (error) {
    sendError(res, error, 'Unable to load marketplace data.');
  }
});

// Pure rule-based market price estimator endpoint
const estimateSchema = z.object({
  category: z.enum(SCRAP_CATEGORIES),
  subGrade: z.string().min(1).max(80),
  estimatedKg: z.number().positive().max(200000),
  zone: z.enum(KARACHI_ZONES),
});

app.post('/api/estimate', (req: Request, res: Response) => {
  const parsed = estimateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid estimation inputs.' });
    return;
  }
  const result = estimateMarketRate(
    parsed.data.category,
    parsed.data.subGrade,
    parsed.data.estimatedKg,
    parsed.data.zone,
  );
  res.json(result);
});

// Sync authenticated user profile
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
    const user = await getOrCreateUserFromAuth(uid, email, name);
    res.json({ user });
  } catch (error) {
    sendError(res, error, 'Failed to sync account.');
  }
});

const profileSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  ntnOrLicense: z.string().trim().max(60).default(''),
  zone: z.enum(KARACHI_ZONES),
  phone: z.string().trim().max(40).default(''),
  role: z.enum(['generator', 'recycler']).optional(),
  depositTokenPkr: z.number().int().min(0).max(5000000).optional(),
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your company profile details.' });
      return;
    }
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    await getOrCreateUserFromAuth(uid, email);
    const updated = await updateUserProfile(uid, parsed.data);
    res.json({ user: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update profile.');
  }
});

// Create scrap lot (Generator / Admin)
const createLotSchema = z.object({
  title: z.string().trim().min(4).max(140),
  category: z.enum(SCRAP_CATEGORIES),
  subGrade: z.string().trim().min(2).max(80),
  estimatedKg: z.number().positive().max(150000),
  zone: z.enum(KARACHI_ZONES),
  pickupWindow: z.string().trim().min(3).max(80),
  reserveRatePkr: z.number().positive().max(25000),
  bidDurationHours: z.number().int().min(1).max(168).default(24),
  notes: z.string().trim().max(400).default(''),
});

app.post('/api/lots', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createLotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required lot fields.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const lot = await createScrapLot(user, parsed.data);
    res.status(201).json({ lot });
  } catch (error) {
    sendError(res, error, 'Failed to post scrap lot.');
  }
});

// Place competitive bid (Verified Recycler / Admin)
const bidSchema = z.object({
  ratePerKg: z.number().positive().max(50000),
  pickupEta: z.string().trim().min(2).max(80),
  depositPledgedPkr: z.number().int().min(5000).max(2000000).default(25000),
  notes: z.string().trim().max(240).default(''),
});

app.post('/api/lots/:id/bids', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const lotId = Number(req.params.id);
    if (!Number.isInteger(lotId) || lotId <= 0) {
      res.status(400).json({ error: 'Invalid lot ID.' });
      return;
    }
    const parsed = bidSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid rate, pickup ETA, and deposit.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const bid = await placeBid(user, { lotId, ...parsed.data });
    res.status(201).json({ bid });
  } catch (error) {
    sendError(res, error, 'Failed to submit bid.');
  }
});

// Award winning bid (Seller / Admin) — rejects losing bids atomically
const awardSchema = z.object({
  bidId: z.number().int().positive(),
  vehicleNo: z.string().trim().max(40).optional(),
  driverName: z.string().trim().max(80).optional(),
});

app.post('/api/lots/:id/award', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const lotId = Number(req.params.id);
    if (!Number.isInteger(lotId) || lotId <= 0) {
      res.status(400).json({ error: 'Invalid lot ID.' });
      return;
    }
    const parsed = awardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bid selection.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const result = await awardBid(user, { lotId, ...parsed.data });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Failed to award bid.');
  }
});

// Dispatch truck to lot
const dispatchSchema = z.object({
  vehicleNo: z.string().trim().min(3).max(40),
  driverName: z.string().trim().max(80).default(''),
  status: z.enum(['dispatched', 'at_weighbridge']).default('dispatched'),
});

app.patch('/api/pickups/:id/dispatch', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const pickupId = Number(req.params.id);
    if (!Number.isInteger(pickupId) || pickupId <= 0) {
      res.status(400).json({ error: 'Invalid pickup ID.' });
      return;
    }
    const parsed = dispatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid vehicle registration number.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const pickup = await dispatchPickup(user, { pickupId, ...parsed.data });
    res.json({ pickup });
  } catch (error) {
    sendError(res, error, 'Failed to update truck dispatch.');
  }
});

// Issue weighbridge receipt + SHA-256 hash + ±5% variance guard
const weighSchema = z.object({
  grossKg: z.number().positive().max(150000),
  tareKg: z.number().min(0).max(100000),
  disputeNote: z.string().trim().max(300).optional(),
});

app.post('/api/pickups/:id/weigh', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const pickupId = Number(req.params.id);
    if (!Number.isInteger(pickupId) || pickupId <= 0) {
      res.status(400).json({ error: 'Invalid pickup ID.' });
      return;
    }
    const parsed = weighSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid gross and tare weights.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const receipt = await issueWeighReceipt(user, { pickupId, ...parsed.data });
    res.status(201).json({ receipt });
  } catch (error) {
    sendError(res, error, 'Failed to issue weighbridge receipt.');
  }
});

// Auditor: approve flagged variance receipt and unlock ESG log
const approveReceiptSchema = z.object({
  resolutionNote: z.string().trim().max(300).default('Verified against physical gate weighbridge slip.'),
});

app.post('/api/receipts/:id/approve', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const receiptId = Number(req.params.id);
    if (!Number.isInteger(receiptId) || receiptId <= 0) {
      res.status(400).json({ error: 'Invalid receipt ID.' });
      return;
    }
    const parsed = approveReceiptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval payload.' });
      return;
    }
    const user = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const receipt = await approveReceiptDispute(user, {
      receiptId,
      resolutionNote: parsed.data.resolutionNote,
    });
    res.json({ receipt });
  } catch (error) {
    sendError(res, error, 'Failed to approve weighbridge receipt.');
  }
});

// Auditor: verify / suspend recycler NTN & yard license
const verifyUserSchema = z.object({
  verifiedStatus: z.enum(['verified', 'pending', 'suspended']),
});

app.patch('/api/admin/users/:id/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const parsed = verifyUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }
    const admin = await getOrCreateUserFromAuth(req.user!.uid, req.user!.email ?? '');
    const updated = await verifyPartnerStatus(admin, {
      userId,
      verifiedStatus: parsed.data.verifiedStatus,
    });
    res.json({ user: updated });
  } catch (error) {
    sendError(res, error, 'Failed to update partner verification.');
  }
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.info(`KaarigarWaste server listening on http://0.0.0.0:${port}`);
  });
}

start().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
