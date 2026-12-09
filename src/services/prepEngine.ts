import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/index.ts';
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
} from '../db/schema.ts';
import { analyzePrepWithGemini } from './geminiService.ts';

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

export interface IngredientRequirementItem {
  ingredientId: number;
  name: string;
  unit: string;
  requiredPerPortion: number;
  totalRequired: number;
  availableQuantity: number;
  minStockLevel: number;
  expiryDate: string;
  status: 'sufficient' | 'low' | 'shortage' | 'expiring_soon';
}

export async function generatePrepRecommendationsForDate(targetDate?: string) {
  const resolvedDate = targetDate || formatDateOffset(1); // default tomorrow
  const dayOfWeek = getDayOfWeekName(resolvedDate);
  const date90DaysAgo = formatDateOffset(-90);
  const date30DaysAgo = formatDateOffset(-30);
  const date7DaysAgo = formatDateOffset(-7);
  const soonDateThreshold = formatDateOffset(3);

  // 1. Fetch menu items, sales, inventory, recipes, waste, past recs, settings
  const [
    allMenuItems,
    recentSales,
    recipeRows,
    invRows,
    allIngredients,
    recentWaste,
    pastCompletedRecs,
    settingsRows,
  ] = await Promise.all([
    db.select().from(menuItems).where(eq(menuItems.isActive, true)),
    db.select().from(sales).where(gte(sales.saleDate, date90DaysAgo)),
    db.select().from(menuItemIngredients),
    db.select().from(inventory),
    db.select().from(ingredients),
    db.select().from(wasteRecords).where(gte(wasteRecords.recordedAt, new Date(Date.now() - 30 * 86400000))),
    db
      .select()
      .from(prepRecommendations)
      .where(eq(prepRecommendations.status, 'completed'))
      .orderBy(desc(prepRecommendations.targetDate)),
    db.select().from(restaurantSettings).limit(1),
  ]);

  const settings = settingsRows[0] ?? {
    safetyBufferPct: 8.0,
    wasteTargetPct: 5.0,
    eventCalendarNotes: 'Standard daily service',
  };

  const ingMap = new Map(allIngredients.map((i) => [i.id, i]));
  const invMap = new Map(invRows.map((i) => [i.ingredientId, i]));

  // Compute deterministic baseline per menu item
  const itemCalculations = allMenuItems.map((item) => {
    const itemSales = recentSales.filter((s) => s.menuItemId === item.id);
    const sales90 = itemSales;
    const sales30 = itemSales.filter((s) => s.saleDate >= date30DaysAgo);
    const sales7 = itemSales.filter((s) => s.saleDate >= date7DaysAgo);
    const sameWeekdaySales = itemSales.filter((s) => s.dayOfWeek === dayOfWeek);

    const avg90 =
      sales90.length > 0
        ? sales90.reduce((sum, s) => sum + s.quantitySold, 0) / sales90.length
        : 15;
    const avg30 =
      sales30.length > 0
        ? sales30.reduce((sum, s) => sum + s.quantitySold, 0) / sales30.length
        : avg90;
    const avg7 =
      sales7.length > 0
        ? sales7.reduce((sum, s) => sum + s.quantitySold, 0) / sales7.length
        : avg30;
    const avgWeekday =
      sameWeekdaySales.length > 0
        ? sameWeekdaySales.reduce((sum, s) => sum + s.quantitySold, 0) /
          sameWeekdaySales.length
        : avg30;

    // Weighted baseline: 40% same-day-of-week, 30% 7-day recent, 20% 30-day, 10% 90-day
    const rawBaseline = avgWeekday * 0.4 + avg7 * 0.3 + avg30 * 0.2 + avg90 * 0.1;

    // Learn from past forecast errors for this menu item
    const itemPastRecs = pastCompletedRecs
      .filter((r) => r.menuItemId === item.id && r.forecastErrorRate !== null)
      .slice(0, 10);
    const avgErrorRate =
      itemPastRecs.length > 0
        ? itemPastRecs.reduce((sum, r) => sum + (r.forecastErrorRate ?? 0), 0) /
          itemPastRecs.length
        : 0;
    // Damped error calibration (max +-12% shift)
    const errorCalibration = Math.max(-0.12, Math.min(0.12, avgErrorRate * 0.5));

    // Waste penalty: if item had recent waste, trim over-prep safety buffer
    const itemWaste = recentWaste.filter((w) => w.menuItemId === item.id);
    const recentWastePortions = itemWaste.reduce((sum, w) => sum + w.quantityWasted, 0);
    const wasteRatio = recentWastePortions / Math.max(1, avg30 * 14);
    const wasteTrimPct = Math.min(0.08, wasteRatio * 0.6);

    const baselinePredicted = Math.max(
      1,
      Math.round(rawBaseline * (1 + errorCalibration)),
    );

    // Check recipe & stock constraints
    const recipes = recipeRows.filter((r) => r.menuItemId === item.id);
    let maxProducible = 9999;
    const lowStockIngredients: string[] = [];
    const expiringSoonIngredients: string[] = [];

    for (const r of recipes) {
      const ing = ingMap.get(r.ingredientId);
      const inv = invMap.get(r.ingredientId);
      if (!ing || !inv) continue;

      const possible = Math.floor(inv.availableQuantity / Math.max(0.001, r.quantityRequired));
      if (possible < maxProducible) {
        maxProducible = possible;
      }
      if (inv.availableQuantity <= inv.minStockLevel) {
        lowStockIngredients.push(ing.name);
      }
      if (inv.expiryDate <= soonDateThreshold) {
        expiringSoonIngredients.push(ing.name);
      }
    }

    if (recipes.length === 0) maxProducible = baselinePredicted + 20;

    return {
      item,
      avg7: Number(avg7.toFixed(1)),
      avg30: Number(avg30.toFixed(1)),
      avgWeekday: Number(avgWeekday.toFixed(1)),
      baselinePredicted,
      stockConstrainedMax: maxProducible,
      recentWastePortions: Number(recentWastePortions.toFixed(1)),
      avgErrorBiasPct: Number((avgErrorRate * 100).toFixed(1)),
      wasteTrimPct,
      lowStockIngredients,
      expiringSoonIngredients,
      recipes,
    };
  });

  // 2. Call Gemini for contextual analysis (falls back cleanly if key unavailable)
  const geminiResult = await analyzePrepWithGemini({
    targetDate: resolvedDate,
    dayOfWeek,
    eventNotes: settings.eventCalendarNotes,
    items: itemCalculations.map((c) => ({
      menuItemId: c.item.id,
      name: c.item.name,
      category: c.item.category,
      baselinePredicted: c.baselinePredicted,
      stockConstrainedMax: c.stockConstrainedMax,
      recentWastePortions: c.recentWastePortions,
      avgErrorBiasPct: c.avgErrorBiasPct,
      lowStockIngredients: c.lowStockIngredients,
      expiringSoonIngredients: c.expiringSoonIngredients,
    })),
  });

  const insightByItemId = new Map(
    geminiResult.insights.map((ins) => [ins.menuItemId, ins]),
  );

  // Remove existing pending recommendations for the same targetDate so regeneration stays clean
  await db
    .delete(prepRecommendations)
    .where(
      and(
        eq(prepRecommendations.targetDate, resolvedDate),
        eq(prepRecommendations.status, 'pending'),
      ),
    );

  const createdRows = [];

  for (const calc of itemCalculations) {
    const aiInsight = insightByItemId.get(calc.item.id);
    const mult = aiInsight
      ? Math.max(0.9, Math.min(1.12, aiInsight.contextualMultiplier))
      : 1.0;

    const predictedDemand = Math.max(1, Math.round(calc.baselinePredicted * mult));

    // Waste-optimized recommended prep:
    // Start slightly lean (~3% below raw demand unless expiring ingredients encourage push, and respect waste trim & stock cap)
    const expiryBoost = calc.expiringSoonIngredients.length > 0 ? 0.03 : 0;
    const netBuffer =
      (settings.safetyBufferPct / 100) * 0.4 - calc.wasteTrimPct - 0.05 + expiryBoost;
    const targetPrep = Math.max(1, Math.round(predictedDemand * (1 + netBuffer)));
    const recommendedQty = Math.min(targetPrep, calc.stockConstrainedMax);

    const surplusOrShortage = calc.stockConstrainedMax - targetPrep;

    const requiredIngredients: IngredientRequirementItem[] = calc.recipes.map((r) => {
      const ing = ingMap.get(r.ingredientId)!;
      const inv = invMap.get(r.ingredientId);
      const totalReq = Number((r.quantityRequired * recommendedQty).toFixed(2));
      const avail = inv ? Number(inv.availableQuantity.toFixed(2)) : 0;
      const minLvl = inv ? inv.minStockLevel : 0;
      const expiry = inv ? inv.expiryDate : '';

      let ingStatus: IngredientRequirementItem['status'] = 'sufficient';
      if (avail < totalReq) {
        ingStatus = 'shortage';
      } else if (expiry && expiry <= soonDateThreshold) {
        ingStatus = 'expiring_soon';
      } else if (avail <= minLvl) {
        ingStatus = 'low';
      }

      return {
        ingredientId: ing.id,
        name: ing.name,
        unit: ing.unit,
        requiredPerPortion: r.quantityRequired,
        totalRequired: totalReq,
        availableQuantity: avail,
        minStockLevel: minLvl,
        expiryDate: expiry,
        status: ingStatus,
      };
    });

    const deterministicReason = [
      `${dayOfWeek} avg is ${calc.avgWeekday} portions (7d avg: ${calc.avg7}, 30d avg: ${calc.avg30}).`,
      calc.recentWastePortions > 0
        ? `Trimmed buffer for ${calc.recentWastePortions} wasted portions in past 30d.`
        : `Low historical waste supports tight par sizing.`,
      surplusOrShortage < 0
        ? `Capped at ${calc.stockConstrainedMax} due to ingredient stock constraint.`
        : calc.expiringSoonIngredients.length > 0
          ? `Prioritizes soon-expiring stock (${calc.expiringSoonIngredients.join(', ')}).`
          : `All recipe ingredients sufficient for target prep.`,
    ].join(' ');

    const confidence = Math.max(
      76,
      Math.min(
        97,
        Math.round(
          92 -
            Math.abs(calc.avgErrorBiasPct) * 0.4 -
            (surplusOrShortage < 0 ? 5 : 0),
        ),
      ),
    );

    const [inserted] = await db
      .insert(prepRecommendations)
      .values({
        menuItemId: calc.item.id,
        targetDate: resolvedDate,
        predictedDemand,
        recommendedQty,
        confidenceLevel: confidence,
        status: 'pending',
        surplusOrShortage,
        requiredIngredientsJson: JSON.stringify(requiredIngredients),
        reason: aiInsight?.aiReason || deterministicReason,
        aiContextNote:
          aiInsight?.aiContextNote ||
          (geminiResult.mode === 'live_ai'
            ? 'Gemini contextual calibration active'
            : 'Deterministic weighted forecast (7d/30d/90d + DOW + error feedback)'),
      })
      .returning();

    createdRows.push({
      ...inserted,
      menuItemName: calc.item.name,
      category: calc.item.category,
      requiredIngredients,
    });
  }

  return {
    targetDate: resolvedDate,
    dayOfWeek,
    aiMode: geminiResult.mode,
    aiNotice: geminiResult.error ?? null,
    recommendations: createdRows,
  };
}

export async function generateDemandForecasts(horizon: 'tomorrow' | 'weekly' | 'weekend') {
  const [allMenuItems, recentSales, settingsRows] = await Promise.all([
    db.select().from(menuItems).where(eq(menuItems.isActive, true)),
    db.select().from(sales).where(gte(sales.saleDate, formatDateOffset(-90))),
    db.select().from(restaurantSettings).limit(1),
  ]);

  const settings = settingsRows[0];
  let offsets: number[] = [1];

  if (horizon === 'weekly') {
    offsets = [1, 2, 3, 4, 5, 6, 7];
  } else if (horizon === 'weekend') {
    // find next Friday, Saturday, Sunday within next 7 days
    offsets = [];
    for (let i = 1; i <= 7; i++) {
      const dStr = formatDateOffset(i);
      const dayName = getDayOfWeekName(dStr);
      if (dayName === 'Friday' || dayName === 'Saturday' || dayName === 'Sunday') {
        offsets.push(i);
      }
    }
    if (offsets.length === 0) offsets = [1, 2, 3];
  }

  // Clear future forecasts for this horizon
  const futureStart = formatDateOffset(1);
  await db
    .delete(demandForecasts)
    .where(
      and(
        eq(demandForecasts.horizonType, horizon),
        gte(demandForecasts.forecastDate, futureStart),
      ),
    );

  const inserted = [];

  for (const offset of offsets) {
    const forecastDate = formatDateOffset(offset);
    const dayName = getDayOfWeekName(forecastDate);

    for (const item of allMenuItems) {
      const itemSales = recentSales.filter((s) => s.menuItemId === item.id);
      const sameDaySales = itemSales.filter((s) => s.dayOfWeek === dayName);
      const avgAll =
        itemSales.length > 0
          ? itemSales.reduce((s, r) => s + r.quantitySold, 0) / itemSales.length
          : 20;
      const avgSameDay =
        sameDaySales.length > 0
          ? sameDaySales.reduce((s, r) => s + r.quantitySold, 0) / sameDaySales.length
          : avgAll;

      const recent7 = itemSales.filter((s) => s.saleDate >= formatDateOffset(-7));
      const avgRecent7 =
        recent7.length > 0
          ? recent7.reduce((s, r) => s + r.quantitySold, 0) / recent7.length
          : avgAll;

      // Combine same-day seasonality + recent 7-day momentum
      const momentumRatio = avgRecent7 / Math.max(1, avgAll);
      const contextualFactor = Number(
        Math.max(0.92, Math.min(1.12, momentumRatio)).toFixed(2),
      );
      const predictedQty = Math.max(
        1,
        Math.round(avgSameDay * (0.7 + 0.3 * contextualFactor)),
      );
      const lowerBound = Math.max(1, Math.round(predictedQty * 0.89));
      const upperBound = Math.round(predictedQty * 1.11);

      const [row] = await db
        .insert(demandForecasts)
        .values({
          menuItemId: item.id,
          forecastDate,
          horizonType: horizon,
          predictedQty,
          actualQty: null,
          lowerBound,
          upperBound,
          confidenceScore: sameDaySales.length >= 4 ? 91 : 84,
          baselineQty: Number(avgSameDay.toFixed(1)),
          contextualFactor,
          explanation: `${dayName} historical mean (${avgSameDay.toFixed(1)}/day) weighted with 7-day momentum (${contextualFactor}x).${settings?.eventCalendarNotes ? ` Context: ${settings.eventCalendarNotes.slice(0, 60)}` : ''}`,
        })
        .returning();

      inserted.push({
        ...row,
        menuItemName: item.name,
        category: item.category,
        dayOfWeek: dayName,
      });
    }
  }

  return inserted;
}
