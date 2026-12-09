import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  demandForecasts,
  ingredients,
  inventory,
  menuItemIngredients,
  menuItems,
  prepRecommendations,
  restaurantSettings,
  sales,
  wasteRecords,
} from './src/db/schema.ts';
import { ensureSeedData } from './src/db/seed.ts';
import { listUsers, updateUserRole, type UserRole } from './src/db/users.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import {
  chatWithPrepWiseAI,
  isGeminiConfigured,
} from './src/services/geminiService.ts';
import {
  generateDemandForecasts,
  generatePrepRecommendationsForDate,
} from './src/services/prepEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let seedPromise: Promise<unknown> | null = null;
async function initDataOnce() {
  if (!seedPromise) {
    seedPromise = ensureSeedData(false).catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function getDayOfWeekName(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ].join('\n');
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  // Health & System capability check (public, no DB secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: isGeminiConfigured(),
      database: 'postgresql',
    });
  });

  // Current user + initial lazy seed
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      res.json({
        user: req.dbUser,
        geminiConfigured: isGeminiConfigured(),
      });
    } catch (error: any) {
      console.error('Auth profile error:', error);
      res.status(500).json({ error: error.message || 'Failed to load profile' });
    }
  });

  // Dashboard summary & charts
  app.get('/api/dashboard', requireAuth, async (_req: AuthRequest, res) => {
    try {
      await initDataOnce();

      const today = formatDateOffset(0);
      const tomorrow = formatDateOffset(1);
      const date14Ago = formatDateOffset(-13);
      const date28Ago = formatDateOffset(-27);
      const date30Ago = formatDateOffset(-30);
      const soonExpiry = formatDateOffset(3);

      // Ensure tomorrow has prep recommendations ready
      const existingTomorrowRecs = await db
        .select()
        .from(prepRecommendations)
        .where(eq(prepRecommendations.targetDate, tomorrow));

      if (existingTomorrowRecs.length === 0) {
        await generatePrepRecommendationsForDate(tomorrow);
      }

      const [
        allMenu,
        recentSales,
        invJoined,
        allWaste,
        tomorrowRecs,
        pastRecs,
        recipes,
      ] = await Promise.all([
        db.select().from(menuItems),
        db.select().from(sales).where(gte(sales.saleDate, date30Ago)),
        db
          .select({
            id: inventory.id,
            ingredientId: inventory.ingredientId,
            availableQuantity: inventory.availableQuantity,
            minStockLevel: inventory.minStockLevel,
            expiryDate: inventory.expiryDate,
            name: ingredients.name,
            unit: ingredients.unit,
            costPerUnit: ingredients.costPerUnit,
          })
          .from(inventory)
          .innerJoin(ingredients, eq(inventory.ingredientId, ingredients.id)),
        db.select().from(wasteRecords).orderBy(desc(wasteRecords.recordedAt)),
        db
          .select()
          .from(prepRecommendations)
          .where(eq(prepRecommendations.targetDate, tomorrow)),
        db
          .select()
          .from(prepRecommendations)
          .where(
            and(
              gte(prepRecommendations.targetDate, date14Ago),
              eq(prepRecommendations.status, 'completed'),
            ),
          ),
        db.select().from(menuItemIngredients),
      ]);

      const todaySalesRows = recentSales.filter((s) => s.saleDate === today);
      const todaysTotalSales = Number(
        todaySalesRows.reduce((sum, s) => sum + s.totalRevenue, 0).toFixed(2),
      );
      const todaysPortionsSold = todaySalesRows.reduce(
        (sum, s) => sum + s.quantitySold,
        0,
      );

      const predictedFoodDemand = tomorrowRecs.reduce(
        (sum, r) => sum + r.predictedDemand,
        0,
      );
      const recommendedPrepTotal = tomorrowRecs.reduce(
        (sum, r) => sum + (r.approvedQty ?? r.recommendedQty),
        0,
      );

      const currentInventoryValue = Number(
        invJoined
          .reduce((sum, i) => sum + i.availableQuantity * i.costPerUnit, 0)
          .toFixed(2),
      );
      const lowStockCount = invJoined.filter(
        (i) => i.availableQuantity <= i.minStockLevel,
      ).length;
      const expiringSoonCount = invJoined.filter(
        (i) => i.expiryDate <= soonExpiry,
      ).length;

      // Waste metrics: compare last 14 days vs prior 14 days
      const nowMs = Date.now();
      const ms14 = 14 * 86400000;
      const ms28 = 28 * 86400000;
      const wasteLast14 = allWaste.filter(
        (w) => nowMs - new Date(w.recordedAt).getTime() <= ms14,
      );
      const wastePrior14 = allWaste.filter((w) => {
        const diff = nowMs - new Date(w.recordedAt).getTime();
        return diff > ms14 && diff <= ms28;
      });
      const wasteLast7 = allWaste.filter(
        (w) => nowMs - new Date(w.recordedAt).getTime() <= 7 * 86400000,
      );

      const estimatedFoodWasteCost = Number(
        wasteLast7.reduce((sum, w) => sum + w.estimatedLoss, 0).toFixed(2),
      );
      const estimatedFoodWastePortions = Number(
        wasteLast7.reduce((sum, w) => sum + w.quantityWasted, 0).toFixed(1),
      );

      const recentWasteCost14 = wasteLast14.reduce(
        (sum, w) => sum + w.estimatedLoss,
        0,
      );
      const priorWasteCost14 = wastePrior14.reduce(
        (sum, w) => sum + w.estimatedLoss,
        0,
      );

      let wasteReductionPct = 0;
      if (priorWasteCost14 > 0) {
        wasteReductionPct = Number(
          (((priorWasteCost14 - recentWasteCost14) / priorWasteCost14) * 100).toFixed(1),
        );
      }

      // Cost savings = reduction in waste vs prior period + avoided over-prep savings
      const avoidedOverPrepCost = tomorrowRecs.reduce((sum, r) => {
        const menu = allMenu.find((m) => m.id === r.menuItemId);
        const diff = Math.max(0, r.predictedDemand - r.recommendedQty);
        return sum + diff * (menu?.prepCost ?? 4.5);
      }, 0);
      const estimatedCostSavings = Number(
        (Math.max(0, priorWasteCost14 - recentWasteCost14) + avoidedOverPrepCost * 7).toFixed(2),
      );

      // Chart 1: Daily sales trends (last 14 days)
      const salesByDay = new Map<string, { revenue: number; portions: number }>();
      for (let i = -13; i <= 0; i++) {
        salesByDay.set(formatDateOffset(i), { revenue: 0, portions: 0 });
      }
      for (const s of recentSales) {
        const entry = salesByDay.get(s.saleDate);
        if (entry) {
          entry.revenue += s.totalRevenue;
          entry.portions += s.quantitySold;
        }
      }
      const dailySalesTrends = Array.from(salesByDay.entries()).map(([date, val]) => ({
        date: date.slice(5),
        fullDate: date,
        revenue: Number(val.revenue.toFixed(2)),
        portions: val.portions,
      }));

      // Chart 2: Food waste trends (last 14 days grouped or daily)
      const wasteByDay = new Map<string, { cost: number; portions: number }>();
      for (let i = -27; i <= 0; i += 2) {
        const label = formatDateOffset(i);
        wasteByDay.set(label, { cost: 0, portions: 0 });
      }
      const wasteDates = Array.from(wasteByDay.keys()).sort();
      for (const w of allWaste) {
        const dStr = new Date(w.recordedAt).toISOString().slice(0, 10);
        // find closest bucket <= dStr
        const bucket =
          [...wasteDates].reverse().find((b) => b <= dStr) ?? wasteDates[0];
        if (bucket && dStr >= date28Ago) {
          const entry = wasteByDay.get(bucket)!;
          entry.cost += w.estimatedLoss;
          entry.portions += w.quantityWasted;
        }
      }
      const foodWasteTrends = wasteDates.map((d) => ({
        date: d.slice(5),
        wasteCost: Number((wasteByDay.get(d)?.cost ?? 0).toFixed(2)),
        portionsWasted: Number((wasteByDay.get(d)?.portions ?? 0).toFixed(1)),
      }));

      // Chart 3: Ingredient consumption vs current stock (top 8 by projected 7-day demand)
      const recMap = new Map(tomorrowRecs.map((r) => [r.menuItemId, r.recommendedQty]));
      const projectedDailyUse = new Map<number, number>();
      for (const r of recipes) {
        const dailyQty = recMap.get(r.menuItemId) ?? 20;
        projectedDailyUse.set(
          r.ingredientId,
          (projectedDailyUse.get(r.ingredientId) ?? 0) + dailyQty * r.quantityRequired,
        );
      }
      const ingredientConsumption = invJoined
        .map((i) => ({
          name: i.name.length > 16 ? `${i.name.slice(0, 14)}..` : i.name,
          fullName: i.name,
          unit: i.unit,
          available: Number(i.availableQuantity.toFixed(1)),
          projected3DayUse: Number(((projectedDailyUse.get(i.ingredientId) ?? 0) * 3).toFixed(1)),
        }))
        .sort((a, b) => b.projected3DayUse - a.projected3DayUse)
        .slice(0, 8);

      // Chart 4: Predicted vs actual demand (last 14 days)
      const pvaMap = new Map<string, { predicted: number; actual: number }>();
      for (const r of pastRecs) {
        const cur = pvaMap.get(r.targetDate) ?? { predicted: 0, actual: 0 };
        cur.predicted += r.predictedDemand;
        cur.actual += r.actualSoldQty ?? r.predictedDemand;
        pvaMap.set(r.targetDate, cur);
      }
      const predictedVsActual = Array.from(pvaMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, val]) => ({
          date: date.slice(5),
          predicted: val.predicted,
          actual: val.actual,
        }));

      res.json({
        kpis: {
          todaysTotalSales,
          todaysPortionsSold,
          predictedFoodDemand,
          recommendedPrepTotal,
          currentInventoryValue,
          totalIngredients: invJoined.length,
          lowStockCount,
          expiringSoonCount,
          estimatedFoodWasteCost,
          estimatedFoodWastePortions,
          wasteReductionPct,
          estimatedCostSavings,
        },
        charts: {
          dailySalesTrends,
          foodWasteTrends,
          ingredientConsumption,
          predictedVsActual,
        },
        geminiConfigured: isGeminiConfigured(),
      });
    } catch (error: any) {
      console.error('Dashboard error:', error);
      res.status(500).json({ error: error.message || 'Failed to load dashboard' });
    }
  });

  // Menu items
  app.get('/api/menu-items', requireAuth, async (_req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const items = await db.select().from(menuItems).orderBy(menuItems.id);
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load menu items' });
    }
  });

  // AI Prep Recommendations
  app.get('/api/prep-recommendations', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const targetDate =
        typeof req.query.date === 'string' && req.query.date
          ? req.query.date
          : formatDateOffset(1);

      let rows = await db
        .select({
          id: prepRecommendations.id,
          menuItemId: prepRecommendations.menuItemId,
          menuItemName: menuItems.name,
          category: menuItems.category,
          sellingPrice: menuItems.sellingPrice,
          prepCost: menuItems.prepCost,
          targetDate: prepRecommendations.targetDate,
          predictedDemand: prepRecommendations.predictedDemand,
          recommendedQty: prepRecommendations.recommendedQty,
          approvedQty: prepRecommendations.approvedQty,
          actualPreparedQty: prepRecommendations.actualPreparedQty,
          actualSoldQty: prepRecommendations.actualSoldQty,
          leftoverQty: prepRecommendations.leftoverQty,
          confidenceLevel: prepRecommendations.confidenceLevel,
          status: prepRecommendations.status,
          surplusOrShortage: prepRecommendations.surplusOrShortage,
          requiredIngredientsJson: prepRecommendations.requiredIngredientsJson,
          reason: prepRecommendations.reason,
          aiContextNote: prepRecommendations.aiContextNote,
          forecastErrorRate: prepRecommendations.forecastErrorRate,
          updatedAt: prepRecommendations.updatedAt,
        })
        .from(prepRecommendations)
        .innerJoin(menuItems, eq(prepRecommendations.menuItemId, menuItems.id))
        .where(eq(prepRecommendations.targetDate, targetDate))
        .orderBy(desc(prepRecommendations.predictedDemand));

      if (rows.length === 0 && targetDate >= formatDateOffset(0)) {
        await generatePrepRecommendationsForDate(targetDate);
        rows = await db
          .select({
            id: prepRecommendations.id,
            menuItemId: prepRecommendations.menuItemId,
            menuItemName: menuItems.name,
            category: menuItems.category,
            sellingPrice: menuItems.sellingPrice,
            prepCost: menuItems.prepCost,
            targetDate: prepRecommendations.targetDate,
            predictedDemand: prepRecommendations.predictedDemand,
            recommendedQty: prepRecommendations.recommendedQty,
            approvedQty: prepRecommendations.approvedQty,
            actualPreparedQty: prepRecommendations.actualPreparedQty,
            actualSoldQty: prepRecommendations.actualSoldQty,
            leftoverQty: prepRecommendations.leftoverQty,
            confidenceLevel: prepRecommendations.confidenceLevel,
            status: prepRecommendations.status,
            surplusOrShortage: prepRecommendations.surplusOrShortage,
            requiredIngredientsJson: prepRecommendations.requiredIngredientsJson,
            reason: prepRecommendations.reason,
            aiContextNote: prepRecommendations.aiContextNote,
            forecastErrorRate: prepRecommendations.forecastErrorRate,
            updatedAt: prepRecommendations.updatedAt,
          })
          .from(prepRecommendations)
          .innerJoin(menuItems, eq(prepRecommendations.menuItemId, menuItems.id))
          .where(eq(prepRecommendations.targetDate, targetDate))
          .orderBy(desc(prepRecommendations.predictedDemand));
      }

      const history = await db
        .select({
          id: prepRecommendations.id,
          menuItemName: menuItems.name,
          targetDate: prepRecommendations.targetDate,
          predictedDemand: prepRecommendations.predictedDemand,
          recommendedQty: prepRecommendations.recommendedQty,
          actualPreparedQty: prepRecommendations.actualPreparedQty,
          actualSoldQty: prepRecommendations.actualSoldQty,
          leftoverQty: prepRecommendations.leftoverQty,
          forecastErrorRate: prepRecommendations.forecastErrorRate,
        })
        .from(prepRecommendations)
        .innerJoin(menuItems, eq(prepRecommendations.menuItemId, menuItems.id))
        .where(eq(prepRecommendations.status, 'completed'))
        .orderBy(desc(prepRecommendations.targetDate))
        .limit(16);

      const formatted = rows.map((r) => ({
        ...r,
        requiredIngredients: (() => {
          try {
            return JSON.parse(r.requiredIngredientsJson);
          } catch {
            return [];
          }
        })(),
      }));

      res.json({
        targetDate,
        dayOfWeek: getDayOfWeekName(targetDate),
        geminiConfigured: isGeminiConfigured(),
        recommendations: formatted,
        learningHistory: history,
      });
    } catch (error: any) {
      console.error('Get prep recommendations error:', error);
      res.status(500).json({ error: error.message || 'Failed to load recommendations' });
    }
  });

  app.post(
    '/api/prep-recommendations/generate',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        await initDataOnce();
        const targetDate =
          typeof req.body?.targetDate === 'string' && req.body.targetDate
            ? req.body.targetDate
            : formatDateOffset(1);
        const result = await generatePrepRecommendationsForDate(targetDate);
        res.json(result);
      } catch (error: any) {
        console.error('Generate prep recommendations error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate recommendations' });
      }
    },
  );

  app.patch(
    '/api/prep-recommendations/:id/decision',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const { status, approvedQty } = req.body ?? {};
        if (!Number.isInteger(id) || id <= 0) {
          return res.status(400).json({ error: 'Invalid recommendation ID' });
        }
        if (!['accepted', 'edited', 'rejected'].includes(status)) {
          return res.status(400).json({ error: 'Invalid decision status' });
        }

        const existing = await db
          .select()
          .from(prepRecommendations)
          .where(eq(prepRecommendations.id, id))
          .limit(1);

        if (existing.length === 0) {
          return res.status(404).json({ error: 'Recommendation not found' });
        }

        const resolvedQty =
          status === 'rejected'
            ? 0
            : status === 'edited'
              ? Math.max(0, Math.round(Number(approvedQty)))
              : existing[0].recommendedQty;

        const [updated] = await db
          .update(prepRecommendations)
          .set({
            status,
            approvedQty: resolvedQty,
            reviewedByUid: req.dbUser?.uid,
            updatedAt: new Date(),
          })
          .where(eq(prepRecommendations.id, id))
          .returning();

        res.json(updated);
      } catch (error: any) {
        console.error('Update prep decision error:', error);
        res.status(500).json({ error: error.message || 'Failed to update decision' });
      }
    },
  );

  // Record actual kitchen preparation & sales -> automatically consumes inventory + logs leftovers + calculates forecast error
  app.post(
    '/api/prep-recommendations/:id/complete',
    requireAuth,
    requireRole(['admin', 'manager', 'kitchen_staff']),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const actualPreparedQty = Math.max(0, Math.round(Number(req.body?.actualPreparedQty)));
        const actualSoldQty = Math.max(0, Math.round(Number(req.body?.actualSoldQty)));

        if (!Number.isInteger(id) || id <= 0) {
          return res.status(400).json({ error: 'Invalid recommendation ID' });
        }

        const existing = await db
          .select()
          .from(prepRecommendations)
          .where(eq(prepRecommendations.id, id))
          .limit(1);
        if (existing.length === 0) {
          return res.status(404).json({ error: 'Recommendation not found' });
        }

        const rec = existing[0];
        const [menuItem] = await db
          .select()
          .from(menuItems)
          .where(eq(menuItems.id, rec.menuItemId));

        // 1. Deduct ingredients from inventory based on actualPreparedQty
        const recipes = await db
          .select()
          .from(menuItemIngredients)
          .where(eq(menuItemIngredients.menuItemId, rec.menuItemId));

        for (const r of recipes) {
          const consumed = Number((r.quantityRequired * actualPreparedQty).toFixed(3));
          const [invRow] = await db
            .select()
            .from(inventory)
            .where(eq(inventory.ingredientId, r.ingredientId));
          if (invRow) {
            const nextQty = Math.max(0, Number((invRow.availableQuantity - consumed).toFixed(2)));
            await db
              .update(inventory)
              .set({ availableQuantity: nextQty, updatedAt: new Date() })
              .where(eq(inventory.id, invRow.id));
          }
        }

        // 2. Compute leftovers & log waste if leftover > 0
        const leftoverQty = Math.max(0, actualPreparedQty - actualSoldQty);
        if (leftoverQty > 0 && menuItem) {
          await db.insert(wasteRecords).values({
            menuItemId: menuItem.id,
            itemName: menuItem.name,
            quantityWasted: leftoverQty,
            unit: 'portions',
            reason: 'Over-preparation',
            wasteCategory: 'Prep Surplus',
            estimatedLoss: Number((leftoverQty * menuItem.prepCost).toFixed(2)),
            recordedByUid: req.dbUser?.uid,
          });
        }

        // 3. Compute forecast error rate for learning loop
        const forecastErrorRate = Number(
          ((actualSoldQty - rec.predictedDemand) / Math.max(1, rec.predictedDemand)).toFixed(3),
        );

        const [updated] = await db
          .update(prepRecommendations)
          .set({
            status: 'completed',
            actualPreparedQty,
            actualSoldQty,
            leftoverQty,
            forecastErrorRate,
            updatedAt: new Date(),
          })
          .where(eq(prepRecommendations.id, id))
          .returning();

        res.json({
          recommendation: updated,
          inventoryDeducted: recipes.length,
          leftoverLogged: leftoverQty,
        });
      } catch (error: any) {
        console.error('Complete prep cycle error:', error);
        res.status(500).json({ error: error.message || 'Failed to complete preparation log' });
      }
    },
  );

  // Inventory CRUD
  app.get('/api/inventory', requireAuth, async (_req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const soonDate = formatDateOffset(3);
      const todayDate = formatDateOffset(0);

      const rows = await db
        .select({
          id: inventory.id,
          ingredientId: ingredients.id,
          name: ingredients.name,
          unit: ingredients.unit,
          costPerUnit: ingredients.costPerUnit,
          supplier: ingredients.supplier,
          category: ingredients.category,
          availableQuantity: inventory.availableQuantity,
          minStockLevel: inventory.minStockLevel,
          expiryDate: inventory.expiryDate,
          lastRestockedAt: inventory.lastRestockedAt,
          updatedAt: inventory.updatedAt,
        })
        .from(inventory)
        .innerJoin(ingredients, eq(inventory.ingredientId, ingredients.id))
        .orderBy(ingredients.name);

      const enriched = rows.map((r) => ({
        ...r,
        totalValue: Number((r.availableQuantity * r.costPerUnit).toFixed(2)),
        isLowStock: r.availableQuantity <= r.minStockLevel,
        isExpired: r.expiryDate < todayDate,
        isExpiringSoon: r.expiryDate >= todayDate && r.expiryDate <= soonDate,
      }));

      res.json(enriched);
    } catch (error: any) {
      console.error('Inventory list error:', error);
      res.status(500).json({ error: error.message || 'Failed to load inventory' });
    }
  });

  app.post(
    '/api/inventory',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const {
          name,
          unit,
          costPerUnit,
          supplier,
          category,
          availableQuantity,
          minStockLevel,
          expiryDate,
        } = req.body ?? {};

        if (!name || !unit || !supplier || !expiryDate) {
          return res.status(400).json({ error: 'Name, unit, supplier, and expiry date are required.' });
        }

        const [ing] = await db
          .insert(ingredients)
          .values({
            name: String(name).trim(),
            unit: String(unit).trim(),
            costPerUnit: Math.max(0, Number(costPerUnit) || 0),
            supplier: String(supplier).trim(),
            category: String(category || 'General').trim(),
          })
          .returning();

        const [inv] = await db
          .insert(inventory)
          .values({
            ingredientId: ing.id,
            availableQuantity: Math.max(0, Number(availableQuantity) || 0),
            minStockLevel: Math.max(0, Number(minStockLevel) || 0),
            expiryDate: String(expiryDate),
          })
          .returning();

        res.status(201).json({ ...inv, ...ing, id: inv.id, ingredientId: ing.id });
      } catch (error: any) {
        console.error('Create inventory error:', error);
        res.status(500).json({ error: error.message || 'Failed to add ingredient' });
      }
    },
  );

  app.patch(
    '/api/inventory/:id',
    requireAuth,
    requireRole(['admin', 'manager', 'kitchen_staff']),
    async (req: AuthRequest, res) => {
      try {
        const invId = Number(req.params.id);
        if (!Number.isInteger(invId) || invId <= 0) {
          return res.status(400).json({ error: 'Invalid inventory ID' });
        }

        const existing = await db
          .select()
          .from(inventory)
          .where(eq(inventory.id, invId))
          .limit(1);
        if (existing.length === 0) {
          return res.status(404).json({ error: 'Inventory record not found' });
        }

        const {
          availableQuantity,
          minStockLevel,
          expiryDate,
          costPerUnit,
          supplier,
          unit,
          name,
          category,
        } = req.body ?? {};

        const isManagerOrAdmin =
          req.dbUser?.role === 'admin' || req.dbUser?.role === 'manager';

        const [updatedInv] = await db
          .update(inventory)
          .set({
            availableQuantity:
              availableQuantity !== undefined
                ? Math.max(0, Number(availableQuantity))
                : existing[0].availableQuantity,
            minStockLevel:
              isManagerOrAdmin && minStockLevel !== undefined
                ? Math.max(0, Number(minStockLevel))
                : existing[0].minStockLevel,
            expiryDate:
              isManagerOrAdmin && expiryDate ? String(expiryDate) : existing[0].expiryDate,
            lastRestockedAt:
              availableQuantity !== undefined &&
              Number(availableQuantity) > existing[0].availableQuantity
                ? new Date()
                : existing[0].lastRestockedAt,
            updatedAt: new Date(),
          })
          .where(eq(inventory.id, invId))
          .returning();

        if (isManagerOrAdmin && (costPerUnit !== undefined || supplier || unit || name || category)) {
          await db
            .update(ingredients)
            .set({
              ...(name ? { name: String(name).trim() } : {}),
              ...(unit ? { unit: String(unit).trim() } : {}),
              ...(supplier ? { supplier: String(supplier).trim() } : {}),
              ...(category ? { category: String(category).trim() } : {}),
              ...(costPerUnit !== undefined
                ? { costPerUnit: Math.max(0, Number(costPerUnit)) }
                : {}),
            })
            .where(eq(ingredients.id, existing[0].ingredientId));
        }

        res.json(updatedInv);
      } catch (error: any) {
        console.error('Update inventory error:', error);
        res.status(500).json({ error: error.message || 'Failed to update stock' });
      }
    },
  );

  app.delete(
    '/api/inventory/:id',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const invId = Number(req.params.id);
        if (!Number.isInteger(invId) || invId <= 0) {
          return res.status(400).json({ error: 'Invalid inventory ID' });
        }

        const existing = await db
          .select()
          .from(inventory)
          .where(eq(inventory.id, invId))
          .limit(1);
        if (existing.length === 0) {
          return res.status(404).json({ error: 'Inventory record not found' });
        }

        await db.delete(ingredients).where(eq(ingredients.id, existing[0].ingredientId));
        res.json({ deleted: true });
      } catch (error: any) {
        console.error('Delete inventory error:', error);
        res.status(500).json({ error: error.message || 'Failed to delete ingredient' });
      }
    },
  );

  // Sales Analytics & CRUD + CSV Import
  app.get('/api/sales', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const rangeDays = Number(req.query.days) || 30;
      const sinceDate = formatDateOffset(-Math.max(1, Math.min(90, rangeDays)));

      const [rows, allMenu, recentForecasts] = await Promise.all([
        db
          .select({
            id: sales.id,
            menuItemId: sales.menuItemId,
            menuItemName: menuItems.name,
            category: menuItems.category,
            saleDate: sales.saleDate,
            quantitySold: sales.quantitySold,
            unitPrice: sales.unitPrice,
            totalRevenue: sales.totalRevenue,
            dayOfWeek: sales.dayOfWeek,
            weatherNote: sales.weatherNote,
            eventTag: sales.eventTag,
          })
          .from(sales)
          .innerJoin(menuItems, eq(sales.menuItemId, menuItems.id))
          .where(gte(sales.saleDate, sinceDate))
          .orderBy(desc(sales.saleDate), desc(sales.id)),
        db.select().from(menuItems),
        db
          .select()
          .from(demandForecasts)
          .where(gte(demandForecasts.forecastDate, sinceDate)),
      ]);

      // Menu item totals
      const byItemMap = new Map<
        number,
        { menuItemId: number; name: string; category: string; units: number; revenue: number }
      >();
      for (const m of allMenu) {
        byItemMap.set(m.id, {
          menuItemId: m.id,
          name: m.name,
          category: m.category,
          units: 0,
          revenue: 0,
        });
      }
      for (const r of rows) {
        const cur = byItemMap.get(r.menuItemId);
        if (cur) {
          cur.units += r.quantitySold;
          cur.revenue = Number((cur.revenue + r.totalRevenue).toFixed(2));
        }
      }

      // Daily series + predicted comparison
      const byDateMap = new Map<
        string,
        { date: string; actualRevenue: number; actualUnits: number; predictedUnits: number }
      >();
      for (const r of rows) {
        const cur = byDateMap.get(r.saleDate) ?? {
          date: r.saleDate,
          actualRevenue: 0,
          actualUnits: 0,
          predictedUnits: 0,
        };
        cur.actualRevenue = Number((cur.actualRevenue + r.totalRevenue).toFixed(2));
        cur.actualUnits += r.quantitySold;
        byDateMap.set(r.saleDate, cur);
      }
      for (const f of recentForecasts) {
        const cur = byDateMap.get(f.forecastDate);
        if (cur) {
          cur.predictedUnits += f.predictedQty;
        }
      }

      const dailySeries = Array.from(byDateMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date),
      );

      const totalRevenue = Number(
        rows.reduce((sum, r) => sum + r.totalRevenue, 0).toFixed(2),
      );
      const totalUnits = rows.reduce((sum, r) => sum + r.quantitySold, 0);

      res.json({
        summary: {
          totalRevenue,
          totalUnits,
          avgDailyRevenue: Number(
            (totalRevenue / Math.max(1, dailySeries.length)).toFixed(2),
          ),
        },
        byItem: Array.from(byItemMap.values()).sort((a, b) => b.revenue - a.revenue),
        dailySeries,
        records: rows.slice(0, 120),
      });
    } catch (error: any) {
      console.error('Sales fetch error:', error);
      res.status(500).json({ error: error.message || 'Failed to load sales' });
    }
  });

  app.post(
    '/api/sales',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const { menuItemId, saleDate, quantitySold, weatherNote, eventTag } = req.body ?? {};
        const itemId = Number(menuItemId);
        const qty = Math.max(1, Math.round(Number(quantitySold)));
        const dateStr = String(saleDate || formatDateOffset(0));

        const [item] = await db
          .select()
          .from(menuItems)
          .where(eq(menuItems.id, itemId))
          .limit(1);
        if (!item) {
          return res.status(404).json({ error: 'Menu item not found' });
        }

        const [inserted] = await db
          .insert(sales)
          .values({
            menuItemId: item.id,
            saleDate: dateStr,
            quantitySold: qty,
            unitPrice: item.sellingPrice,
            totalRevenue: Number((qty * item.sellingPrice).toFixed(2)),
            dayOfWeek: getDayOfWeekName(dateStr),
            weatherNote: weatherNote ? String(weatherNote) : null,
            eventTag: eventTag ? String(eventTag) : null,
          })
          .returning();

        res.status(201).json(inserted);
      } catch (error: any) {
        console.error('Create sale error:', error);
        res.status(500).json({ error: error.message || 'Failed to record sale' });
      }
    },
  );

  app.post(
    '/api/sales/import-csv',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
        if (rows.length === 0) {
          return res.status(400).json({ error: 'No CSV rows provided' });
        }

        const allMenu = await db.select().from(menuItems);
        const byName = new Map(allMenu.map((m) => [m.name.toLowerCase(), m]));

        let imported = 0;
        let skipped = 0;
        const toInsert: Array<{
          menuItemId: number;
          saleDate: string;
          quantitySold: number;
          unitPrice: number;
          totalRevenue: number;
          dayOfWeek: string;
          weatherNote: string | null;
          eventTag: string | null;
        }> = [];

        for (const r of rows.slice(0, 500)) {
          const rawName = String(r.menuItemName || r.item || '').trim().toLowerCase();
          const menu =
            byName.get(rawName) ||
            allMenu.find((m) => m.name.toLowerCase().includes(rawName) && rawName.length > 2);
          const qty = Math.round(Number(r.quantitySold ?? r.quantity ?? r.qty));
          const dateStr = String(r.saleDate || r.date || '').trim();

          if (!menu || !Number.isFinite(qty) || qty <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            skipped++;
            continue;
          }

          const unitPrice = Number(r.unitPrice) > 0 ? Number(r.unitPrice) : menu.sellingPrice;
          toInsert.push({
            menuItemId: menu.id,
            saleDate: dateStr,
            quantitySold: qty,
            unitPrice,
            totalRevenue: Number((qty * unitPrice).toFixed(2)),
            dayOfWeek: getDayOfWeekName(dateStr),
            weatherNote: r.weatherNote ? String(r.weatherNote) : null,
            eventTag: r.eventTag ? String(r.eventTag) : 'CSV Import',
          });
          imported++;
        }

        if (toInsert.length > 0) {
          await db.insert(sales).values(toInsert);
        }

        res.json({ imported, skipped });
      } catch (error: any) {
        console.error('CSV import error:', error);
        res.status(500).json({ error: error.message || 'Failed to import CSV sales' });
      }
    },
  );

  app.delete(
    '/api/sales/:id',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        await db.delete(sales).where(eq(sales.id, id));
        res.json({ deleted: true });
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to delete sale record' });
      }
    },
  );

  // Waste Tracking
  app.get('/api/waste', requireAuth, async (_req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const rows = await db
        .select()
        .from(wasteRecords)
        .orderBy(desc(wasteRecords.recordedAt));

      const totalLoss = Number(
        rows.reduce((sum, w) => sum + w.estimatedLoss, 0).toFixed(2),
      );
      const totalQuantity = Number(
        rows.reduce((sum, w) => sum + w.quantityWasted, 0).toFixed(1),
      );

      // By item
      const itemMap = new Map<
        string,
        { itemName: string; quantity: number; cost: number; count: number }
      >();
      // By category
      const catMap = new Map<string, { category: string; cost: number; quantity: number }>();

      const nowMs = Date.now();
      let recent14Cost = 0;
      let prior14Cost = 0;

      for (const w of rows) {
        const curItem = itemMap.get(w.itemName) ?? {
          itemName: w.itemName,
          quantity: 0,
          cost: 0,
          count: 0,
        };
        curItem.quantity = Number((curItem.quantity + w.quantityWasted).toFixed(1));
        curItem.cost = Number((curItem.cost + w.estimatedLoss).toFixed(2));
        curItem.count += 1;
        itemMap.set(w.itemName, curItem);

        const curCat = catMap.get(w.wasteCategory) ?? {
          category: w.wasteCategory,
          cost: 0,
          quantity: 0,
        };
        curCat.cost = Number((curCat.cost + w.estimatedLoss).toFixed(2));
        curCat.quantity = Number((curCat.quantity + w.quantityWasted).toFixed(1));
        catMap.set(w.wasteCategory, curCat);

        const age = nowMs - new Date(w.recordedAt).getTime();
        if (age <= 14 * 86400000) recent14Cost += w.estimatedLoss;
        else if (age <= 28 * 86400000) prior14Cost += w.estimatedLoss;
      }

      const monthlyWasteReductionPct =
        prior14Cost > 0
          ? Number((((prior14Cost - recent14Cost) / prior14Cost) * 100).toFixed(1))
          : 0;

      res.json({
        summary: {
          totalLoss,
          totalQuantity,
          monthlyWasteReductionPct,
          recordCount: rows.length,
        },
        mostWastedItems: Array.from(itemMap.values()).sort((a, b) => b.cost - a.cost),
        byCategory: Array.from(catMap.values()).sort((a, b) => b.cost - a.cost),
        records: rows,
      });
    } catch (error: any) {
      console.error('Waste fetch error:', error);
      res.status(500).json({ error: error.message || 'Failed to load waste records' });
    }
  });

  app.post(
    '/api/waste',
    requireAuth,
    requireRole(['admin', 'manager', 'kitchen_staff']),
    async (req: AuthRequest, res) => {
      try {
        const {
          menuItemId,
          itemName,
          quantityWasted,
          unit,
          reason,
          wasteCategory,
          estimatedLoss,
          recordedAt,
        } = req.body ?? {};

        const qty = Math.max(0.1, Number(quantityWasted) || 0);
        if (!itemName || !reason) {
          return res.status(400).json({ error: 'Item name and reason are required' });
        }

        let resolvedMenuId: number | null = menuItemId ? Number(menuItemId) : null;
        let resolvedName = String(itemName).trim();
        let resolvedLoss = Number(estimatedLoss);

        if (resolvedMenuId) {
          const [m] = await db
            .select()
            .from(menuItems)
            .where(eq(menuItems.id, resolvedMenuId))
            .limit(1);
          if (m) {
            resolvedName = m.name;
            if (!Number.isFinite(resolvedLoss) || resolvedLoss <= 0) {
              resolvedLoss = Number((qty * m.prepCost).toFixed(2));
            }
          }
        }

        const [inserted] = await db
          .insert(wasteRecords)
          .values({
            menuItemId: resolvedMenuId,
            itemName: resolvedName,
            quantityWasted: qty,
            unit: String(unit || 'portions'),
            reason: String(reason),
            wasteCategory: String(wasteCategory || 'Prep Surplus'),
            estimatedLoss: Number((Number.isFinite(resolvedLoss) ? resolvedLoss : qty * 4.5).toFixed(2)),
            recordedAt: recordedAt ? new Date(recordedAt) : new Date(),
            recordedByUid: req.dbUser?.uid,
          })
          .returning();

        res.status(201).json(inserted);
      } catch (error: any) {
        console.error('Create waste error:', error);
        res.status(500).json({ error: error.message || 'Failed to record waste' });
      }
    },
  );

  app.delete(
    '/api/waste/:id',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        await db.delete(wasteRecords).where(eq(wasteRecords.id, id));
        res.json({ deleted: true });
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to delete waste record' });
      }
    },
  );

  // Demand Forecasting
  app.get('/api/forecasts', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const horizon =
        req.query.horizon === 'weekly' || req.query.horizon === 'weekend'
          ? req.query.horizon
          : 'tomorrow';

      const today = formatDateOffset(0);
      const futureStart = formatDateOffset(1);

      let futureRows = await db
        .select({
          id: demandForecasts.id,
          menuItemId: demandForecasts.menuItemId,
          menuItemName: menuItems.name,
          category: menuItems.category,
          forecastDate: demandForecasts.forecastDate,
          horizonType: demandForecasts.horizonType,
          predictedQty: demandForecasts.predictedQty,
          actualQty: demandForecasts.actualQty,
          lowerBound: demandForecasts.lowerBound,
          upperBound: demandForecasts.upperBound,
          confidenceScore: demandForecasts.confidenceScore,
          baselineQty: demandForecasts.baselineQty,
          contextualFactor: demandForecasts.contextualFactor,
          explanation: demandForecasts.explanation,
        })
        .from(demandForecasts)
        .innerJoin(menuItems, eq(demandForecasts.menuItemId, menuItems.id))
        .where(
          and(
            eq(demandForecasts.horizonType, horizon),
            gte(demandForecasts.forecastDate, futureStart),
          ),
        )
        .orderBy(demandForecasts.forecastDate, desc(demandForecasts.predictedQty));

      if (futureRows.length === 0) {
        await generateDemandForecasts(horizon);
        futureRows = await db
          .select({
            id: demandForecasts.id,
            menuItemId: demandForecasts.menuItemId,
            menuItemName: menuItems.name,
            category: menuItems.category,
            forecastDate: demandForecasts.forecastDate,
            horizonType: demandForecasts.horizonType,
            predictedQty: demandForecasts.predictedQty,
            actualQty: demandForecasts.actualQty,
            lowerBound: demandForecasts.lowerBound,
            upperBound: demandForecasts.upperBound,
            confidenceScore: demandForecasts.confidenceScore,
            baselineQty: demandForecasts.baselineQty,
            contextualFactor: demandForecasts.contextualFactor,
            explanation: demandForecasts.explanation,
          })
          .from(demandForecasts)
          .innerJoin(menuItems, eq(demandForecasts.menuItemId, menuItems.id))
          .where(
            and(
              eq(demandForecasts.horizonType, horizon),
              gte(demandForecasts.forecastDate, futureStart),
            ),
          )
          .orderBy(demandForecasts.forecastDate, desc(demandForecasts.predictedQty));
      }

      // Past actuals vs predicted (distinct clearly as ACTUAL vs FORECAST)
      const pastRows = await db
        .select({
          forecastDate: demandForecasts.forecastDate,
          predictedQty: demandForecasts.predictedQty,
          actualQty: demandForecasts.actualQty,
        })
        .from(demandForecasts)
        .where(gte(demandForecasts.forecastDate, formatDateOffset(-10)));

      const chartMap = new Map<
        string,
        { date: string; actualQty: number | null; forecastQty: number | null; kind: 'actual' | 'forecast' }
      >();

      for (const p of pastRows) {
        if (p.forecastDate <= today && p.actualQty !== null) {
          const cur = chartMap.get(p.forecastDate) ?? {
            date: p.forecastDate,
            actualQty: 0,
            forecastQty: 0,
            kind: 'actual' as const,
          };
          cur.actualQty = (cur.actualQty ?? 0) + p.actualQty;
          cur.forecastQty = (cur.forecastQty ?? 0) + p.predictedQty;
          chartMap.set(p.forecastDate, cur);
        }
      }

      for (const f of futureRows) {
        const cur = chartMap.get(f.forecastDate) ?? {
          date: f.forecastDate,
          actualQty: null,
          forecastQty: 0,
          kind: 'forecast' as const,
        };
        cur.forecastQty = (cur.forecastQty ?? 0) + f.predictedQty;
        chartMap.set(f.forecastDate, cur);
      }

      const timeline = Array.from(chartMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((r) => ({ ...r, shortDate: r.date.slice(5) }));

      res.json({
        horizon,
        forecasts: futureRows.map((f) => ({
          ...f,
          dayOfWeek: getDayOfWeekName(f.forecastDate),
        })),
        timeline,
      });
    } catch (error: any) {
      console.error('Forecasts error:', error);
      res.status(500).json({ error: error.message || 'Failed to load forecasts' });
    }
  });

  app.post(
    '/api/forecasts/generate',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (req: AuthRequest, res) => {
      try {
        await initDataOnce();
        const horizon =
          req.body?.horizon === 'weekly' || req.body?.horizon === 'weekend'
            ? req.body.horizon
            : 'tomorrow';
        const forecasts = await generateDemandForecasts(horizon);
        res.json({ horizon, forecasts });
      } catch (error: any) {
        console.error('Generate forecast error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate forecasts' });
      }
    },
  );

  // PrepWise AI Chat grounded in live database snapshot
  app.post('/api/ai/chat', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const message = String(req.body?.message || '').trim();
      const history = Array.isArray(req.body?.history) ? req.body.history : [];
      if (!message) {
        return res.status(400).json({ error: 'Message is required' });
      }

      const today = formatDateOffset(0);
      const tomorrow = formatDateOffset(1);
      const date7Ago = formatDateOffset(-7);
      const date30Ago = formatDateOffset(-30);
      const soonExpiry = formatDateOffset(3);

      const [
        todaySalesRows,
        sales30Rows,
        invJoined,
        wasteRows,
        tomorrowRecs,
        weekendForecasts,
      ] = await Promise.all([
        db
          .select({
            menuItemName: menuItems.name,
            quantitySold: sales.quantitySold,
            totalRevenue: sales.totalRevenue,
          })
          .from(sales)
          .innerJoin(menuItems, eq(sales.menuItemId, menuItems.id))
          .where(eq(sales.saleDate, today)),
        db
          .select({
            menuItemName: menuItems.name,
            saleDate: sales.saleDate,
            quantitySold: sales.quantitySold,
            totalRevenue: sales.totalRevenue,
          })
          .from(sales)
          .innerJoin(menuItems, eq(sales.menuItemId, menuItems.id))
          .where(gte(sales.saleDate, date30Ago)),
        db
          .select({
            name: ingredients.name,
            unit: ingredients.unit,
            availableQuantity: inventory.availableQuantity,
            minStockLevel: inventory.minStockLevel,
            expiryDate: inventory.expiryDate,
          })
          .from(inventory)
          .innerJoin(ingredients, eq(inventory.ingredientId, ingredients.id)),
        db
          .select()
          .from(wasteRecords)
          .where(gte(wasteRecords.recordedAt, new Date(Date.now() - 30 * 86400000))),
        db
          .select({
            menuItemName: menuItems.name,
            predictedDemand: prepRecommendations.predictedDemand,
            recommendedQty: prepRecommendations.recommendedQty,
            status: prepRecommendations.status,
            confidenceLevel: prepRecommendations.confidenceLevel,
            reason: prepRecommendations.reason,
          })
          .from(prepRecommendations)
          .innerJoin(menuItems, eq(prepRecommendations.menuItemId, menuItems.id))
          .where(eq(prepRecommendations.targetDate, tomorrow)),
        db
          .select({
            menuItemName: menuItems.name,
            forecastDate: demandForecasts.forecastDate,
            predictedQty: demandForecasts.predictedQty,
          })
          .from(demandForecasts)
          .innerJoin(menuItems, eq(demandForecasts.menuItemId, menuItems.id))
          .where(
            and(
              eq(demandForecasts.horizonType, 'weekend'),
              gte(demandForecasts.forecastDate, tomorrow),
            ),
          ),
      ]);

      // Aggregate 30d top selling
      const topSellingMap = new Map<string, { units: number; revenue: number }>();
      for (const s of sales30Rows) {
        const cur = topSellingMap.get(s.menuItemName) ?? { units: 0, revenue: 0 };
        cur.units += s.quantitySold;
        cur.revenue += s.totalRevenue;
        topSellingMap.set(s.menuItemName, cur);
      }

      // Aggregate waste by item
      const wasteByItemMap = new Map<string, { qty: number; loss: number }>();
      for (const w of wasteRows) {
        const cur = wasteByItemMap.get(w.itemName) ?? { qty: 0, loss: 0 };
        cur.qty += w.quantityWasted;
        cur.loss += w.estimatedLoss;
        wasteByItemMap.set(w.itemName, cur);
      }

      const liveContext = {
        currentDate: today,
        tomorrowDate: tomorrow,
        todaysSales: {
          totalRevenue: Number(
            todaySalesRows.reduce((s, r) => s + r.totalRevenue, 0).toFixed(2),
          ),
          totalPortions: todaySalesRows.reduce((s, r) => s + r.quantitySold, 0),
          byItem: todaySalesRows,
        },
        last30DaysTopSellingItems: Array.from(topSellingMap.entries())
          .map(([name, val]) => ({
            name,
            unitsSold30d: val.units,
            revenue30d: Number(val.revenue.toFixed(2)),
          }))
          .sort((a, b) => b.unitsSold30d - a.unitsSold30d),
        last7DaysRevenue: Number(
          sales30Rows
            .filter((s) => s.saleDate >= date7Ago)
            .reduce((sum, s) => sum + s.totalRevenue, 0)
            .toFixed(2),
        ),
        lowStockIngredients: invJoined.filter(
          (i) => i.availableQuantity <= i.minStockLevel,
        ),
        expiringSoonIngredients: invJoined.filter((i) => i.expiryDate <= soonExpiry),
        last30DaysWasteByItem: Array.from(wasteByItemMap.entries())
          .map(([name, val]) => ({
            itemName: name,
            portionsWasted: Number(val.qty.toFixed(1)),
            estimatedLossUSD: Number(val.loss.toFixed(2)),
          }))
          .sort((a, b) => b.estimatedLossUSD - a.estimatedLossUSD),
        tomorrowPrepRecommendations: tomorrowRecs,
        upcomingWeekendForecasts: weekendForecasts,
      };

      const result = await chatWithPrepWiseAI({
        message,
        history,
        liveContext,
      });

      res.json(result);
    } catch (error: any) {
      console.error('PrepWise AI chat error:', error);
      res.status(500).json({ error: error.message || 'AI chat request failed' });
    }
  });

  // Downloadable Reports
  app.get('/api/reports/:type', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const reportType = req.params.type;
      const today = formatDateOffset(0);
      const tomorrow = formatDateOffset(1);

      if (reportType === 'daily-performance') {
        const rows = await db
          .select({
            saleDate: sales.saleDate,
            item: menuItems.name,
            category: menuItems.category,
            quantitySold: sales.quantitySold,
            unitPrice: sales.unitPrice,
            totalRevenue: sales.totalRevenue,
          })
          .from(sales)
          .innerJoin(menuItems, eq(sales.menuItemId, menuItems.id))
          .where(eq(sales.saleDate, today));

        const csv = buildCsv(
          ['Date', 'Menu Item', 'Category', 'Quantity Sold', 'Unit Price ($)', 'Total Revenue ($)'],
          rows.map((r) => [r.saleDate, r.item, r.category, r.quantitySold, r.unitPrice, r.totalRevenue]),
        );
        return res.json({
          title: 'Daily Restaurant Performance Report',
          filename: `daily-performance-${today}.csv`,
          headers: ['Date', 'Menu Item', 'Category', 'Qty Sold', 'Unit Price', 'Revenue'],
          rows: rows.map((r) => [r.saleDate, r.item, r.category, r.quantitySold, `$${r.unitPrice.toFixed(2)}`, `$${r.totalRevenue.toFixed(2)}`]),
          csv,
        });
      }

      if (reportType === 'weekly-inventory') {
        const rows = await db
          .select({
            name: ingredients.name,
            category: ingredients.category,
            availableQuantity: inventory.availableQuantity,
            unit: ingredients.unit,
            minStockLevel: inventory.minStockLevel,
            expiryDate: inventory.expiryDate,
            supplier: ingredients.supplier,
            costPerUnit: ingredients.costPerUnit,
          })
          .from(inventory)
          .innerJoin(ingredients, eq(inventory.ingredientId, ingredients.id))
          .orderBy(ingredients.name);

        const csv = buildCsv(
          ['Ingredient', 'Category', 'Available Qty', 'Unit', 'Min Stock', 'Expiry Date', 'Supplier', 'Stock Value ($)'],
          rows.map((r) => [
            r.name,
            r.category,
            r.availableQuantity,
            r.unit,
            r.minStockLevel,
            r.expiryDate,
            r.supplier,
            (r.availableQuantity * r.costPerUnit).toFixed(2),
          ]),
        );
        return res.json({
          title: 'Weekly Inventory & Par Level Report',
          filename: `weekly-inventory-${today}.csv`,
          headers: ['Ingredient', 'Category', 'Available', 'Min Level', 'Expiry Date', 'Supplier', 'Value'],
          rows: rows.map((r) => [
            r.name,
            r.category,
            `${r.availableQuantity} ${r.unit}`,
            `${r.minStockLevel} ${r.unit}`,
            r.expiryDate,
            r.supplier,
            `$${(r.availableQuantity * r.costPerUnit).toFixed(2)}`,
          ]),
          csv,
        });
      }

      if (reportType === 'monthly-waste') {
        const rows = await db
          .select()
          .from(wasteRecords)
          .where(gte(wasteRecords.recordedAt, new Date(Date.now() - 30 * 86400000)))
          .orderBy(desc(wasteRecords.recordedAt));

        const csv = buildCsv(
          ['Recorded At', 'Item', 'Quantity', 'Unit', 'Category', 'Reason', 'Estimated Loss ($)'],
          rows.map((r) => [
            new Date(r.recordedAt).toISOString().slice(0, 16),
            r.itemName,
            r.quantityWasted,
            r.unit,
            r.wasteCategory,
            r.reason,
            r.estimatedLoss.toFixed(2),
          ]),
        );
        return res.json({
          title: 'Monthly Food Waste Report',
          filename: `monthly-waste-${today}.csv`,
          headers: ['Date', 'Item', 'Qty', 'Category', 'Reason', 'Est. Loss'],
          rows: rows.map((r) => [
            new Date(r.recordedAt).toISOString().slice(0, 10),
            r.itemName,
            `${r.quantityWasted} ${r.unit}`,
            r.wasteCategory,
            r.reason,
            `$${r.estimatedLoss.toFixed(2)}`,
          ]),
          csv,
        });
      }

      if (reportType === 'ai-prep') {
        const rows = await db
          .select({
            targetDate: prepRecommendations.targetDate,
            item: menuItems.name,
            predictedDemand: prepRecommendations.predictedDemand,
            recommendedQty: prepRecommendations.recommendedQty,
            approvedQty: prepRecommendations.approvedQty,
            confidenceLevel: prepRecommendations.confidenceLevel,
            status: prepRecommendations.status,
            reason: prepRecommendations.reason,
          })
          .from(prepRecommendations)
          .innerJoin(menuItems, eq(prepRecommendations.menuItemId, menuItems.id))
          .where(eq(prepRecommendations.targetDate, tomorrow));

        const csv = buildCsv(
          ['Target Date', 'Menu Item', 'Predicted Demand', 'Recommended Prep', 'Approved Prep', 'Confidence (%)', 'Status', 'Reason'],
          rows.map((r) => [
            r.targetDate,
            r.item,
            r.predictedDemand,
            r.recommendedQty,
            r.approvedQty ?? r.recommendedQty,
            r.confidenceLevel,
            r.status,
            r.reason,
          ]),
        );
        return res.json({
          title: 'AI Preparation Recommendation Report',
          filename: `ai-prep-recommendations-${tomorrow}.csv`,
          headers: ['Target Date', 'Menu Item', 'Predicted', 'Recommended', 'Confidence', 'Status'],
          rows: rows.map((r) => [
            r.targetDate,
            r.item,
            r.predictedDemand,
            r.recommendedQty,
            `${r.confidenceLevel}%`,
            r.status,
          ]),
          csv,
        });
      }

      if (reportType === 'cost-savings') {
        const [allMenu, recs, wasteRows] = await Promise.all([
          db.select().from(menuItems),
          db
            .select()
            .from(prepRecommendations)
            .where(gte(prepRecommendations.targetDate, formatDateOffset(-14))),
          db
            .select()
            .from(wasteRecords)
            .where(gte(wasteRecords.recordedAt, new Date(Date.now() - 30 * 86400000))),
        ]);
        const menuMap = new Map(allMenu.map((m) => [m.id, m]));
        const summaryRows = allMenu.map((m) => {
          const mRecs = recs.filter((r) => r.menuItemId === m.id);
          const mWaste = wasteRows.filter((w) => w.menuItemId === m.id);
          const trimmedPortions = mRecs.reduce(
            (s, r) => s + Math.max(0, r.predictedDemand - r.recommendedQty),
            0,
          );
          const wasteCost = mWaste.reduce((s, w) => s + w.estimatedLoss, 0);
          const savings = Number((trimmedPortions * m.prepCost).toFixed(2));
          return {
            name: m.name,
            category: m.category,
            trimmedPortions,
            prepCost: m.prepCost,
            savings,
            wasteCost: Number(wasteCost.toFixed(2)),
          };
        });

        const csv = buildCsv(
          ['Menu Item', 'Category', 'Over-Prep Portions Avoided (14d)', 'Prep Cost/Portion ($)', 'Estimated Cost Savings ($)', '30d Waste Loss ($)'],
          summaryRows.map((r) => [r.name, r.category, r.trimmedPortions, r.prepCost, r.savings, r.wasteCost]),
        );
        return res.json({
          title: 'Cost Savings & Optimization Report',
          filename: `cost-savings-${today}.csv`,
          headers: ['Menu Item', 'Category', 'Avoided Over-Prep', 'Est. Savings', '30d Waste Loss'],
          rows: summaryRows.map((r) => [
            r.name,
            r.category,
            `${r.trimmedPortions} portions`,
            `$${r.savings.toFixed(2)}`,
            `$${r.wasteCost.toFixed(2)}`,
          ]),
          csv,
        });
      }

      res.status(404).json({ error: 'Unknown report type' });
    } catch (error: any) {
      console.error('Report generation error:', error);
      res.status(500).json({ error: error.message || 'Failed to generate report' });
    }
  });

  // Settings & RBAC Team Management
  app.get('/api/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      await initDataOnce();
      const [settings] = await db.select().from(restaurantSettings).limit(1);
      const teamUsers = req.dbUser?.role === 'admin' ? await listUsers() : [];
      res.json({
        settings,
        users: teamUsers,
        geminiConfigured: isGeminiConfigured(),
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load settings' });
    }
  });

  app.patch(
    '/api/settings',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const {
          restaurantName,
          wasteTargetPct,
          safetyBufferPct,
          currency,
          openDaysPerWeek,
          eventCalendarNotes,
        } = req.body ?? {};

        const [existing] = await db.select().from(restaurantSettings).limit(1);
        if (!existing) {
          const [created] = await db
            .insert(restaurantSettings)
            .values({
              restaurantName: String(restaurantName || 'Verde Kitchen & Bistro'),
              wasteTargetPct: Number(wasteTargetPct ?? 5),
              safetyBufferPct: Number(safetyBufferPct ?? 8),
              currency: String(currency || 'USD'),
              openDaysPerWeek: Number(openDaysPerWeek ?? 7),
              eventCalendarNotes: String(eventCalendarNotes || ''),
            })
            .returning();
          return res.json(created);
        }

        const [updated] = await db
          .update(restaurantSettings)
          .set({
            restaurantName: restaurantName ? String(restaurantName) : existing.restaurantName,
            wasteTargetPct:
              wasteTargetPct !== undefined ? Number(wasteTargetPct) : existing.wasteTargetPct,
            safetyBufferPct:
              safetyBufferPct !== undefined ? Number(safetyBufferPct) : existing.safetyBufferPct,
            currency: currency ? String(currency) : existing.currency,
            openDaysPerWeek:
              openDaysPerWeek !== undefined ? Number(openDaysPerWeek) : existing.openDaysPerWeek,
            eventCalendarNotes:
              eventCalendarNotes !== undefined
                ? String(eventCalendarNotes)
                : existing.eventCalendarNotes,
            updatedAt: new Date(),
          })
          .where(eq(restaurantSettings.id, existing.id))
          .returning();

        res.json(updated);
      } catch (error: any) {
        console.error('Update settings error:', error);
        res.status(500).json({ error: error.message || 'Failed to update settings' });
      }
    },
  );

  app.patch(
    '/api/users/:id/role',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const userId = Number(req.params.id);
        const role = req.body?.role as UserRole;
        if (!['admin', 'manager', 'kitchen_staff'].includes(role)) {
          return res.status(400).json({ error: 'Invalid role' });
        }
        const updated = await updateUserRole(userId, role);
        res.json(updated);
      } catch (error: any) {
        res.status(500).json({ error: error.message || 'Failed to update role' });
      }
    },
  );

  app.post(
    '/api/admin/reset-demo',
    requireAuth,
    requireRole(['admin']),
    async (_req: AuthRequest, res) => {
      try {
        await ensureSeedData(true);
        await generatePrepRecommendationsForDate(formatDateOffset(1));
        res.json({ reset: true });
      } catch (error: any) {
        console.error('Reset demo error:', error);
        res.status(500).json({ error: error.message || 'Failed to reset demo data' });
      }
    },
  );

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
