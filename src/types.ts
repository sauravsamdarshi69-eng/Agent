export type UserRole = 'admin' | 'manager' | 'kitchen_staff';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
}

export type NavSection =
  | 'dashboard'
  | 'prep'
  | 'sales'
  | 'inventory'
  | 'waste'
  | 'forecasting'
  | 'reports'
  | 'settings';

export interface DashboardData {
  kpis: {
    todaysTotalSales: number;
    todaysPortionsSold: number;
    predictedFoodDemand: number;
    recommendedPrepTotal: number;
    currentInventoryValue: number;
    totalIngredients: number;
    lowStockCount: number;
    expiringSoonCount: number;
    estimatedFoodWasteCost: number;
    estimatedFoodWastePortions: number;
    wasteReductionPct: number;
    estimatedCostSavings: number;
  };
  charts: {
    dailySalesTrends: Array<{
      date: string;
      fullDate: string;
      revenue: number;
      portions: number;
    }>;
    foodWasteTrends: Array<{
      date: string;
      wasteCost: number;
      portionsWasted: number;
    }>;
    ingredientConsumption: Array<{
      name: string;
      fullName: string;
      unit: string;
      available: number;
      projected3DayUse: number;
    }>;
    predictedVsActual: Array<{
      date: string;
      predicted: number;
      actual: number;
    }>;
  };
  geminiConfigured: boolean;
}

export interface IngredientRequirement {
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

export interface PrepRecommendation {
  id: number;
  menuItemId: number;
  menuItemName: string;
  category: string;
  sellingPrice: number;
  prepCost: number;
  targetDate: string;
  predictedDemand: number;
  recommendedQty: number;
  approvedQty: number | null;
  actualPreparedQty: number | null;
  actualSoldQty: number | null;
  leftoverQty: number | null;
  confidenceLevel: number;
  status: 'pending' | 'accepted' | 'edited' | 'rejected' | 'completed';
  surplusOrShortage: number;
  requiredIngredients: IngredientRequirement[];
  reason: string;
  aiContextNote: string | null;
  forecastErrorRate: number | null;
}

export interface InventoryItem {
  id: number;
  ingredientId: number;
  name: string;
  unit: string;
  costPerUnit: number;
  supplier: string;
  category: string;
  availableQuantity: number;
  minStockLevel: number;
  expiryDate: string;
  totalValue: number;
  isLowStock: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export interface MenuItem {
  id: number;
  name: string;
  category: string;
  sellingPrice: number;
  prepCost: number;
  prepTimeMinutes: number;
  isActive: boolean;
}

export interface SalesResponse {
  summary: {
    totalRevenue: number;
    totalUnits: number;
    avgDailyRevenue: number;
  };
  byItem: Array<{
    menuItemId: number;
    name: string;
    category: string;
    units: number;
    revenue: number;
  }>;
  dailySeries: Array<{
    date: string;
    actualRevenue: number;
    actualUnits: number;
    predictedUnits: number;
  }>;
  records: Array<{
    id: number;
    menuItemId: number;
    menuItemName: string;
    category: string;
    saleDate: string;
    quantitySold: number;
    unitPrice: number;
    totalRevenue: number;
    dayOfWeek: string;
    weatherNote: string | null;
    eventTag: string | null;
  }>;
}

export interface WasteResponse {
  summary: {
    totalLoss: number;
    totalQuantity: number;
    monthlyWasteReductionPct: number;
    recordCount: number;
  };
  mostWastedItems: Array<{
    itemName: string;
    quantity: number;
    cost: number;
    count: number;
  }>;
  byCategory: Array<{
    category: string;
    cost: number;
    quantity: number;
  }>;
  records: Array<{
    id: number;
    menuItemId: number | null;
    itemName: string;
    quantityWasted: number;
    unit: string;
    reason: string;
    wasteCategory: string;
    estimatedLoss: number;
    recordedAt: string;
  }>;
}

export interface ForecastResponse {
  horizon: 'tomorrow' | 'weekly' | 'weekend';
  forecasts: Array<{
    id: number;
    menuItemId: number;
    menuItemName: string;
    category: string;
    forecastDate: string;
    dayOfWeek: string;
    horizonType: string;
    predictedQty: number;
    actualQty: number | null;
    lowerBound: number;
    upperBound: number;
    confidenceScore: number;
    baselineQty: number;
    contextualFactor: number;
    explanation: string;
  }>;
  timeline: Array<{
    date: string;
    shortDate: string;
    actualQty: number | null;
    forecastQty: number | null;
    kind: 'actual' | 'forecast';
  }>;
}

export interface ReportPayload {
  title: string;
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  csv: string;
}
