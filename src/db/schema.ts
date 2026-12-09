import { relations } from 'drizzle-orm';
import {
  boolean,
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
  displayName: text('display_name'),
  role: text('role').notNull().default('manager'), // 'admin' | 'manager' | 'kitchen_staff'
  createdAt: timestamp('created_at').defaultNow(),
});

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  category: text('category').notNull(),
  sellingPrice: doublePrecision('selling_price').notNull(),
  prepCost: doublePrecision('prep_cost').notNull(),
  prepTimeMinutes: integer('prep_time_minutes').notNull().default(15),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const ingredients = pgTable('ingredients', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  unit: text('unit').notNull(),
  costPerUnit: doublePrecision('cost_per_unit').notNull(),
  supplier: text('supplier').notNull(),
  category: text('category').notNull().default('General'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const menuItemIngredients = pgTable('menu_item_ingredients', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  ingredientId: integer('ingredient_id')
    .references(() => ingredients.id, { onDelete: 'cascade' })
    .notNull(),
  quantityRequired: doublePrecision('quantity_required').notNull(),
});

export const inventory = pgTable('inventory', {
  id: serial('id').primaryKey(),
  ingredientId: integer('ingredient_id')
    .references(() => ingredients.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  availableQuantity: doublePrecision('available_quantity').notNull(),
  minStockLevel: doublePrecision('min_stock_level').notNull(),
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  lastRestockedAt: timestamp('last_restocked_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const sales = pgTable('sales', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  saleDate: text('sale_date').notNull(), // YYYY-MM-DD
  quantitySold: integer('quantity_sold').notNull(),
  unitPrice: doublePrecision('unit_price').notNull(),
  totalRevenue: doublePrecision('total_revenue').notNull(),
  dayOfWeek: text('day_of_week').notNull(),
  weatherNote: text('weather_note'),
  eventTag: text('event_tag'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const wasteRecords = pgTable('waste_records', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, {
    onDelete: 'set null',
  }),
  itemName: text('item_name').notNull(),
  quantityWasted: doublePrecision('quantity_wasted').notNull(),
  unit: text('unit').notNull().default('portions'),
  reason: text('reason').notNull(),
  wasteCategory: text('waste_category').notNull().default('Prep Surplus'),
  estimatedLoss: doublePrecision('estimated_loss').notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  recordedByUid: text('recorded_by_uid'),
});

export const prepRecommendations = pgTable('prep_recommendations', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  targetDate: text('target_date').notNull(), // YYYY-MM-DD
  predictedDemand: integer('predicted_demand').notNull(),
  recommendedQty: integer('recommended_qty').notNull(),
  approvedQty: integer('approved_qty'),
  actualPreparedQty: integer('actual_prepared_qty'),
  actualSoldQty: integer('actual_sold_qty'),
  leftoverQty: integer('leftover_qty'),
  confidenceLevel: doublePrecision('confidence_level').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'edited' | 'rejected' | 'completed'
  surplusOrShortage: integer('surplus_or_shortage').notNull().default(0),
  requiredIngredientsJson: text('required_ingredients_json').notNull(),
  reason: text('reason').notNull(),
  aiContextNote: text('ai_context_note'),
  forecastErrorRate: doublePrecision('forecast_error_rate'),
  reviewedByUid: text('reviewed_by_uid'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const demandForecasts = pgTable('demand_forecasts', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  forecastDate: text('forecast_date').notNull(), // YYYY-MM-DD
  horizonType: text('horizon_type').notNull(), // 'tomorrow' | 'weekly' | 'weekend'
  predictedQty: integer('predicted_qty').notNull(),
  actualQty: integer('actual_qty'),
  lowerBound: integer('lower_bound').notNull(),
  upperBound: integer('upper_bound').notNull(),
  confidenceScore: doublePrecision('confidence_score').notNull(),
  baselineQty: doublePrecision('baseline_qty').notNull(),
  contextualFactor: doublePrecision('contextual_factor').notNull().default(1.0),
  explanation: text('explanation').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const restaurantSettings = pgTable('restaurant_settings', {
  id: serial('id').primaryKey(),
  restaurantName: text('restaurant_name').notNull().default('Verde Kitchen & Bistro'),
  wasteTargetPct: doublePrecision('waste_target_pct').notNull().default(5.0),
  safetyBufferPct: doublePrecision('safety_buffer_pct').notNull().default(8.0),
  currency: text('currency').notNull().default('USD'),
  openDaysPerWeek: integer('open_days_per_week').notNull().default(7),
  eventCalendarNotes: text('event_calendar_notes')
    .notNull()
    .default('Weekend dinner rush Fri-Sun; Holiday catering inquiries active'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const menuItemsRelations = relations(menuItems, ({ many }) => ({
  recipeIngredients: many(menuItemIngredients),
  sales: many(sales),
  wasteRecords: many(wasteRecords),
  prepRecommendations: many(prepRecommendations),
  demandForecasts: many(demandForecasts),
}));

export const ingredientsRelations = relations(ingredients, ({ one, many }) => ({
  inventory: one(inventory, {
    fields: [ingredients.id],
    references: [inventory.ingredientId],
  }),
  menuItemIngredients: many(menuItemIngredients),
}));

export const menuItemIngredientsRelations = relations(menuItemIngredients, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [menuItemIngredients.menuItemId],
    references: [menuItems.id],
  }),
  ingredient: one(ingredients, {
    fields: [menuItemIngredients.ingredientId],
    references: [ingredients.id],
  }),
}));

export const inventoryRelations = relations(inventory, ({ one }) => ({
  ingredient: one(ingredients, {
    fields: [inventory.ingredientId],
    references: [ingredients.id],
  }),
}));

export const salesRelations = relations(sales, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [sales.menuItemId],
    references: [menuItems.id],
  }),
}));

export const wasteRecordsRelations = relations(wasteRecords, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [wasteRecords.menuItemId],
    references: [menuItems.id],
  }),
}));

export const prepRecommendationsRelations = relations(prepRecommendations, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [prepRecommendations.menuItemId],
    references: [menuItems.id],
  }),
}));

export const demandForecastsRelations = relations(demandForecasts, ({ one }) => ({
  menuItem: one(menuItems, {
    fields: [demandForecasts.menuItemId],
    references: [menuItems.id],
  }),
}));
