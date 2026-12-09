import { count } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';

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

function dayMultiplier(dayName: string): number {
  switch (dayName) {
    case 'Friday':
      return 1.28;
    case 'Saturday':
      return 1.38;
    case 'Sunday':
      return 1.18;
    case 'Thursday':
      return 1.05;
    case 'Monday':
      return 0.82;
    case 'Tuesday':
      return 0.86;
    default:
      return 0.96;
  }
}

export async function ensureSeedData(forceReset = false) {
  if (!forceReset) {
    const [{ total }] = await db.select({ total: count() }).from(menuItems);
    if (total > 0) {
      return { seeded: false };
    }
  } else {
    await db.delete(demandForecasts);
    await db.delete(prepRecommendations);
    await db.delete(wasteRecords);
    await db.delete(sales);
    await db.delete(inventory);
    await db.delete(menuItemIngredients);
    await db.delete(ingredients);
    await db.delete(menuItems);
    await db.delete(restaurantSettings);
  }

  await db.insert(restaurantSettings).values({
    restaurantName: 'Verde Kitchen & Bistro',
    wasteTargetPct: 5.0,
    safetyBufferPct: 8.0,
    currency: 'USD',
    openDaysPerWeek: 7,
    eventCalendarNotes:
      'Friday-Sunday dinner rush (+28-38% covers); Neighborhood Farmers Market Saturday mornings.',
  });

  const insertedMenu = await db
    .insert(menuItems)
    .values([
      {
        name: 'Margherita Artisan Pizza',
        category: 'Pizza',
        sellingPrice: 18.5,
        prepCost: 5.1,
        prepTimeMinutes: 14,
        isActive: true,
      },
      {
        name: 'Truffle Mushroom Pizza',
        category: 'Pizza',
        sellingPrice: 22.0,
        prepCost: 6.4,
        prepTimeMinutes: 16,
        isActive: true,
      },
      {
        name: 'Wagyu Smash Burger',
        category: 'Burgers',
        sellingPrice: 19.0,
        prepCost: 6.2,
        prepTimeMinutes: 12,
        isActive: true,
      },
      {
        name: 'Crispy Chicken Brioche',
        category: 'Burgers',
        sellingPrice: 16.5,
        prepCost: 4.7,
        prepTimeMinutes: 13,
        isActive: true,
      },
      {
        name: 'Pesto Tagliatelle Pasta',
        category: 'Pasta',
        sellingPrice: 17.5,
        prepCost: 4.4,
        prepTimeMinutes: 11,
        isActive: true,
      },
      {
        name: 'Grilled Sourdough Club',
        category: 'Sandwiches',
        sellingPrice: 15.0,
        prepCost: 4.1,
        prepTimeMinutes: 9,
        isActive: true,
      },
      {
        name: 'Harvest Kale Caesar',
        category: 'Salads',
        sellingPrice: 13.5,
        prepCost: 3.2,
        prepTimeMinutes: 7,
        isActive: true,
      },
      {
        name: 'Dark Chocolate Tiramisu',
        category: 'Desserts',
        sellingPrice: 11.0,
        prepCost: 2.8,
        prepTimeMinutes: 8,
        isActive: true,
      },
    ])
    .returning();

  const menuByName = Object.fromEntries(insertedMenu.map((m) => [m.name, m]));

  const insertedIngredients = await db
    .insert(ingredients)
    .values([
      {
        name: '00 Pizza Dough Balls',
        unit: 'pcs',
        costPerUnit: 0.95,
        supplier: 'Napoli Grain Co.',
        category: 'Bakery & Dough',
      },
      {
        name: 'San Marzano Tomatoes',
        unit: 'kg',
        costPerUnit: 4.2,
        supplier: 'Mediterranean Imports',
        category: 'Pantry',
      },
      {
        name: 'Fresh Mozzarella',
        unit: 'kg',
        costPerUnit: 9.8,
        supplier: 'Meadow Dairy Farms',
        category: 'Dairy',
      },
      {
        name: 'Cremini Mushrooms',
        unit: 'kg',
        costPerUnit: 7.4,
        supplier: 'Valley Greens Produce',
        category: 'Produce',
      },
      {
        name: 'Wagyu Beef Patties',
        unit: 'pcs',
        costPerUnit: 3.85,
        supplier: 'Heritage Ranch Meats',
        category: 'Proteins',
      },
      {
        name: 'Brioche Buns',
        unit: 'pcs',
        costPerUnit: 0.75,
        supplier: 'Hearth Artisan Bakery',
        category: 'Bakery & Dough',
      },
      {
        name: 'Chicken Breast Fillets',
        unit: 'kg',
        costPerUnit: 8.6,
        supplier: 'Pasture Poultry Supply',
        category: 'Proteins',
      },
      {
        name: 'Fresh Egg Tagliatelle',
        unit: 'kg',
        costPerUnit: 5.9,
        supplier: 'Napoli Grain Co.',
        category: 'Pasta & Grains',
      },
      {
        name: 'Basil Pesto',
        unit: 'L',
        costPerUnit: 14.5,
        supplier: 'Mediterranean Imports',
        category: 'Sauces',
      },
      {
        name: 'Sourdough Slices',
        unit: 'pcs',
        costPerUnit: 0.55,
        supplier: 'Hearth Artisan Bakery',
        category: 'Bakery & Dough',
      },
      {
        name: 'Smoked Turkey & Bacon',
        unit: 'kg',
        costPerUnit: 13.2,
        supplier: 'Heritage Ranch Meats',
        category: 'Proteins',
      },
      {
        name: 'Organic Tuscan Kale',
        unit: 'kg',
        costPerUnit: 5.4,
        supplier: 'Valley Greens Produce',
        category: 'Produce',
      },
      {
        name: 'Parmigiano Reggiano',
        unit: 'kg',
        costPerUnit: 19.5,
        supplier: 'Meadow Dairy Farms',
        category: 'Dairy',
      },
      {
        name: 'Mascarpone Espresso Base',
        unit: 'kg',
        costPerUnit: 11.4,
        supplier: 'Meadow Dairy Farms',
        category: 'Dairy',
      },
    ])
    .returning();

  const ingByName = Object.fromEntries(insertedIngredients.map((i) => [i.name, i]));

  // Inventory: include realistic healthy items, 2 low-stock items, and 2 near-expiry items
  await db.insert(inventory).values([
    {
      ingredientId: ingByName['00 Pizza Dough Balls'].id,
      availableQuantity: 115,
      minStockLevel: 40,
      expiryDate: formatDateOffset(2),
    },
    {
      ingredientId: ingByName['San Marzano Tomatoes'].id,
      availableQuantity: 28.5,
      minStockLevel: 10,
      expiryDate: formatDateOffset(45),
    },
    {
      ingredientId: ingByName['Fresh Mozzarella'].id,
      availableQuantity: 11.2,
      minStockLevel: 8,
      expiryDate: formatDateOffset(4),
    },
    {
      ingredientId: ingByName['Cremini Mushrooms'].id,
      availableQuantity: 4.8,
      minStockLevel: 6.0, // Low stock!
      expiryDate: formatDateOffset(2), // Expiring soon!
    },
    {
      ingredientId: ingByName['Wagyu Beef Patties'].id,
      availableQuantity: 92,
      minStockLevel: 35,
      expiryDate: formatDateOffset(5),
    },
    {
      ingredientId: ingByName['Brioche Buns'].id,
      availableQuantity: 108,
      minStockLevel: 45,
      expiryDate: formatDateOffset(3),
    },
    {
      ingredientId: ingByName['Chicken Breast Fillets'].id,
      availableQuantity: 18.4,
      minStockLevel: 8,
      expiryDate: formatDateOffset(4),
    },
    {
      ingredientId: ingByName['Fresh Egg Tagliatelle'].id,
      availableQuantity: 16.0,
      minStockLevel: 6,
      expiryDate: formatDateOffset(14),
    },
    {
      ingredientId: ingByName['Basil Pesto'].id,
      availableQuantity: 2.1,
      minStockLevel: 2.5, // Low stock!
      expiryDate: formatDateOffset(7),
    },
    {
      ingredientId: ingByName['Sourdough Slices'].id,
      availableQuantity: 96,
      minStockLevel: 40,
      expiryDate: formatDateOffset(3),
    },
    {
      ingredientId: ingByName['Smoked Turkey & Bacon'].id,
      availableQuantity: 9.5,
      minStockLevel: 4,
      expiryDate: formatDateOffset(9),
    },
    {
      ingredientId: ingByName['Organic Tuscan Kale'].id,
      availableQuantity: 6.4,
      minStockLevel: 4.5,
      expiryDate: formatDateOffset(1), // Expiring tomorrow!
    },
    {
      ingredientId: ingByName['Parmigiano Reggiano'].id,
      availableQuantity: 7.8,
      minStockLevel: 2.5,
      expiryDate: formatDateOffset(35),
    },
    {
      ingredientId: ingByName['Mascarpone Espresso Base'].id,
      availableQuantity: 5.6,
      minStockLevel: 3.0,
      expiryDate: formatDateOffset(6),
    },
  ]);

  // Recipe BOM
  await db.insert(menuItemIngredients).values([
    // Margherita
    { menuItemId: menuByName['Margherita Artisan Pizza'].id, ingredientId: ingByName['00 Pizza Dough Balls'].id, quantityRequired: 1 },
    { menuItemId: menuByName['Margherita Artisan Pizza'].id, ingredientId: ingByName['San Marzano Tomatoes'].id, quantityRequired: 0.14 },
    { menuItemId: menuByName['Margherita Artisan Pizza'].id, ingredientId: ingByName['Fresh Mozzarella'].id, quantityRequired: 0.13 },
    // Truffle Mushroom Pizza
    { menuItemId: menuByName['Truffle Mushroom Pizza'].id, ingredientId: ingByName['00 Pizza Dough Balls'].id, quantityRequired: 1 },
    { menuItemId: menuByName['Truffle Mushroom Pizza'].id, ingredientId: ingByName['Fresh Mozzarella'].id, quantityRequired: 0.12 },
    { menuItemId: menuByName['Truffle Mushroom Pizza'].id, ingredientId: ingByName['Cremini Mushrooms'].id, quantityRequired: 0.15 },
    // Wagyu Smash Burger
    { menuItemId: menuByName['Wagyu Smash Burger'].id, ingredientId: ingByName['Wagyu Beef Patties'].id, quantityRequired: 1 },
    { menuItemId: menuByName['Wagyu Smash Burger'].id, ingredientId: ingByName['Brioche Buns'].id, quantityRequired: 1 },
    // Crispy Chicken Brioche
    { menuItemId: menuByName['Crispy Chicken Brioche'].id, ingredientId: ingByName['Chicken Breast Fillets'].id, quantityRequired: 0.19 },
    { menuItemId: menuByName['Crispy Chicken Brioche'].id, ingredientId: ingByName['Brioche Buns'].id, quantityRequired: 1 },
    // Pesto Tagliatelle
    { menuItemId: menuByName['Pesto Tagliatelle Pasta'].id, ingredientId: ingByName['Fresh Egg Tagliatelle'].id, quantityRequired: 0.22 },
    { menuItemId: menuByName['Pesto Tagliatelle Pasta'].id, ingredientId: ingByName['Basil Pesto'].id, quantityRequired: 0.06 },
    { menuItemId: menuByName['Pesto Tagliatelle Pasta'].id, ingredientId: ingByName['Parmigiano Reggiano'].id, quantityRequired: 0.03 },
    // Grilled Sourdough Club
    { menuItemId: menuByName['Grilled Sourdough Club'].id, ingredientId: ingByName['Sourdough Slices'].id, quantityRequired: 2 },
    { menuItemId: menuByName['Grilled Sourdough Club'].id, ingredientId: ingByName['Smoked Turkey & Bacon'].id, quantityRequired: 0.16 },
    // Harvest Kale Caesar
    { menuItemId: menuByName['Harvest Kale Caesar'].id, ingredientId: ingByName['Organic Tuscan Kale'].id, quantityRequired: 0.16 },
    { menuItemId: menuByName['Harvest Kale Caesar'].id, ingredientId: ingByName['Parmigiano Reggiano'].id, quantityRequired: 0.03 },
    // Dark Chocolate Tiramisu
    { menuItemId: menuByName['Dark Chocolate Tiramisu'].id, ingredientId: ingByName['Mascarpone Espresso Base'].id, quantityRequired: 0.14 },
  ]);

  // 90 days of sales history (including today offset=0)
  const baseVolumes: Record<string, number> = {
    'Margherita Artisan Pizza': 42,
    'Truffle Mushroom Pizza': 26,
    'Wagyu Smash Burger': 48,
    'Crispy Chicken Brioche': 34,
    'Pesto Tagliatelle Pasta': 29,
    'Grilled Sourdough Club': 24,
    'Harvest Kale Caesar': 21,
    'Dark Chocolate Tiramisu': 18,
  };

  const salesRows: Array<{
    menuItemId: number;
    saleDate: string;
    quantitySold: number;
    unitPrice: number;
    totalRevenue: number;
    dayOfWeek: string;
    weatherNote: string | null;
    eventTag: string | null;
  }> = [];

  for (let offset = -89; offset <= 0; offset++) {
    const saleDate = formatDateOffset(offset);
    const dayName = getDayOfWeekName(saleDate);
    const mult = dayMultiplier(dayName);
    const trendBoost = 1 + ((offset + 90) / 90) * 0.07; // slight organic growth
    const isSpecialEvent = (offset + 90) % 14 === 5;
    const eventMult = isSpecialEvent ? 1.12 : 1.0;

    insertedMenu.forEach((item, idx) => {
      const base = baseVolumes[item.name] ?? 20;
      // deterministic pseudo-noise
      const wave = Math.sin((offset + idx * 7) * 0.65) * 0.09;
      const qty = Math.max(
        4,
        Math.round(base * mult * trendBoost * eventMult * (1 + wave)),
      );
      salesRows.push({
        menuItemId: item.id,
        saleDate,
        quantitySold: qty,
        unitPrice: item.sellingPrice,
        totalRevenue: Number((qty * item.sellingPrice).toFixed(2)),
        dayOfWeek: dayName,
        weatherNote: offset % 9 === 0 ? 'Light Rain' : 'Clear',
        eventTag: isSpecialEvent ? 'Weekend Acoustic Night' : null,
      });
    });
  }

  // Insert in chunks
  for (let i = 0; i < salesRows.length; i += 200) {
    await db.insert(sales).values(salesRows.slice(i, i + 200));
  }

  // Waste records over the past 30 days showing clear downward waste trend
  const wasteSamples = [
    { daysAgo: 28, item: 'Wagyu Smash Burger', qty: 8, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 26, item: 'Margherita Artisan Pizza', qty: 7, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 24, item: 'Harvest Kale Caesar', qty: 6, reason: 'Spoilage / Expired', cat: 'Spoilage' },
    { daysAgo: 21, item: 'Pesto Tagliatelle Pasta', qty: 6, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 19, item: 'Crispy Chicken Brioche', qty: 5, reason: 'Kitchen Error', cat: 'Kitchen Error' },
    { daysAgo: 16, item: 'Truffle Mushroom Pizza', qty: 5, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 14, item: 'Grilled Sourdough Club', qty: 4, reason: 'Quality Reject', cat: 'Quality Reject' },
    { daysAgo: 11, item: 'Wagyu Smash Burger', qty: 4, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 8, item: 'Harvest Kale Caesar', qty: 3, reason: 'Spoilage / Expired', cat: 'Spoilage' },
    { daysAgo: 5, item: 'Margherita Artisan Pizza', qty: 3, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 3, item: 'Pesto Tagliatelle Pasta', qty: 2, reason: 'Over-preparation', cat: 'Prep Surplus' },
    { daysAgo: 1, item: 'Dark Chocolate Tiramisu', qty: 2, reason: 'Quality Reject', cat: 'Quality Reject' },
    { daysAgo: 0, item: 'Crispy Chicken Brioche', qty: 1.5, reason: 'Over-preparation', cat: 'Prep Surplus' },
  ];

  for (const w of wasteSamples) {
    const m = menuByName[w.item];
    const recordedAt = new Date();
    recordedAt.setDate(recordedAt.getDate() - w.daysAgo);
    recordedAt.setHours(21, 15, 0, 0);
    await db.insert(wasteRecords).values({
      menuItemId: m.id,
      itemName: m.name,
      quantityWasted: w.qty,
      unit: 'portions',
      reason: w.reason,
      wasteCategory: w.cat,
      estimatedLoss: Number((w.qty * m.prepCost).toFixed(2)),
      recordedAt,
    });
  }

  // Completed past prep recommendations (for accuracy & feedback learning loop + Predicted vs Actual chart)
  for (let offset = -13; offset <= -1; offset++) {
    const targetDate = formatDateOffset(offset);
    const dayName = getDayOfWeekName(targetDate);
    const mult = dayMultiplier(dayName);

    for (const item of insertedMenu) {
      const base = baseVolumes[item.name] ?? 20;
      const predicted = Math.round(base * mult * 1.03);
      const actualSaleRow = salesRows.find(
        (s) => s.menuItemId === item.id && s.saleDate === targetDate,
      );
      const actualSold = actualSaleRow ? actualSaleRow.quantitySold : predicted;
      const prepared = Math.max(actualSold, predicted - 1);
      const leftover = Math.max(0, prepared - actualSold);
      const errRate = Number(
        ((actualSold - predicted) / Math.max(1, predicted)).toFixed(3),
      );

      await db.insert(prepRecommendations).values({
        menuItemId: item.id,
        targetDate,
        predictedDemand: predicted,
        recommendedQty: Math.max(4, predicted - 2),
        approvedQty: prepared,
        actualPreparedQty: prepared,
        actualSoldQty: actualSold,
        leftoverQty: leftover,
        confidenceLevel: 89 + ((item.id + Math.abs(offset)) % 8),
        status: 'completed',
        surplusOrShortage: 0,
        requiredIngredientsJson: JSON.stringify([]),
        reason: `Historical 30-day ${dayName} baseline calibrated with past leftover rate.`,
        aiContextNote: 'Completed cycle logged for error calibration.',
        forecastErrorRate: errRate,
      });

      await db.insert(demandForecasts).values({
        menuItemId: item.id,
        forecastDate: targetDate,
        horizonType: 'tomorrow',
        predictedQty: predicted,
        actualQty: actualSold,
        lowerBound: Math.max(1, Math.round(predicted * 0.9)),
        upperBound: Math.round(predicted * 1.1),
        confidenceScore: 90,
        baselineQty: Number((base * mult).toFixed(1)),
        contextualFactor: 1.0,
        explanation: `${dayName} historical demand curve with seasonal trend adjustment.`,
      });
    }
  }

  return { seeded: true };
}
