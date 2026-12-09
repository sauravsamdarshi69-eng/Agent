import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { InventoryItem } from '../types';

export function InventoryManagementView() {
  const { apiFetch, appUser } = useAuth();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'low' | 'expiring'>('all');
  const [search, setSearch] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);

  // Add form state
  const [form, setForm] = useState({
    name: '',
    unit: 'kg',
    costPerUnit: '5.00',
    supplier: '',
    category: 'Produce',
    availableQuantity: '10',
    minStockLevel: '4',
    expiryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });

  // Update stock form
  const [updateQty, setUpdateQty] = useState('');
  const [updateMin, setUpdateMin] = useState('');
  const [updateExpiry, setUpdateExpiry] = useState('');

  const canManage = appUser?.role === 'admin' || appUser?.role === 'manager';

  const loadInventory = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await apiFetch<InventoryItem[]>('/api/inventory');
      setItems(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, []);

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          costPerUnit: Number(form.costPerUnit),
          availableQuantity: Number(form.availableQuantity),
          minStockLevel: Number(form.minStockLevel),
        }),
      });
      setShowAddModal(false);
      setForm({
        name: '',
        unit: 'kg',
        costPerUnit: '5.00',
        supplier: '',
        category: 'Produce',
        availableQuantity: '10',
        minStockLevel: '4',
        expiryDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      });
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Failed to add ingredient');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      setSaving(true);
      await apiFetch(`/api/inventory/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          availableQuantity: Number(updateQty),
          ...(canManage
            ? {
                minStockLevel: Number(updateMin),
                expiryDate: updateExpiry,
              }
            : {}),
        }),
      });
      setEditingItem(null);
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Failed to update stock');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/inventory/${id}`, { method: 'DELETE' });
      await loadInventory();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete ingredient');
    }
  };

  const lowStockItems = items.filter((i) => i.isLowStock);
  const expiringItems = items.filter((i) => i.isExpiringSoon || i.isExpired);
  const totalValue = items.reduce((s, i) => s + i.totalValue, 0);

  const filtered = items.filter((item) => {
    if (filter === 'low' && !item.isLowStock) return false;
    if (filter === 'expiring' && !item.isExpiringSoon && !item.isExpired) return false;
    if (
      search &&
      !item.name.toLowerCase().includes(search.toLowerCase()) &&
      !item.supplier.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Inventory Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Live ingredient quantities, par levels, expiry alerts, and automatic prep consumption tracking.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Ingredient</span>
          </button>
        )}
      </div>

      {/* Summary & Alerts Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="border border-slate-200 rounded-xl bg-white p-4">
          <div className="text-xs text-slate-500">Total Stock Valuation</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            ${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {items.length} active ingredients tracked
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Low-Stock Alerts</span>
            {lowStockItems.length > 0 && (
              <AlertTriangle className="w-4 h-4 text-[#EA580C]" />
            )}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#EA580C] mt-1">
            {lowStockItems.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {lowStockItems.length > 0
              ? lowStockItems.map((i) => i.name).join(', ')
              : 'All ingredients above minimum par'}
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Expiry Alerts (≤ 3 Days)</span>
            {expiringItems.length > 0 && (
              <AlertTriangle className="w-4 h-4 text-[#EA580C]" />
            )}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#EA580C] mt-1">
            {expiringItems.length}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {expiringItems.length > 0
              ? expiringItems.map((i) => i.name).join(', ')
              : 'No imminent expirations'}
          </div>
        </div>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 rounded-xl p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({items.length})
          </button>
          <button
            onClick={() => setFilter('low')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'low'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Low Stock ({lowStockItems.length})
          </button>
          <button
            onClick={() => setFilter('expiring')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === 'expiring'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Expiring Soon ({expiringItems.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search ingredient or supplier..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Inventory Table */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAF9] border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Ingredient</th>
                <th className="py-3 px-4 font-medium">Supplier</th>
                <th className="py-3 px-4 font-medium text-right">Available</th>
                <th className="py-3 px-4 font-medium text-right">Min Stock</th>
                <th className="py-3 px-4 font-medium text-right">Unit Cost</th>
                <th className="py-3 px-4 font-medium">Expiry Date</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading inventory...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No matching ingredients found.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500">{item.category}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{item.supplier}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {item.availableQuantity} {item.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {item.minStockLevel} {item.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      ${item.costPerUnit.toFixed(2)}/{item.unit}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {item.expiryDate}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          item.isExpired
                            ? 'text-red-700'
                            : item.isLowStock || item.isExpiringSoon
                              ? 'text-[#EA580C]'
                              : 'text-[#14532D]'
                        }`}
                      >
                        {item.isExpired
                          ? 'Expired'
                          : item.isLowStock && item.isExpiringSoon
                            ? 'Low & Expiring'
                            : item.isLowStock
                              ? 'Low Stock'
                              : item.isExpiringSoon
                                ? 'Expiring Soon'
                                : 'Nominal'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingItem(item);
                            setUpdateQty(String(item.availableQuantity));
                            setUpdateMin(String(item.minStockLevel));
                            setUpdateExpiry(item.expiryDate);
                          }}
                          className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
                        >
                          Update Stock
                        </button>
                        {canManage && (
                          <button
                            onClick={() => handleDelete(item.id)}
                            title="Delete ingredient"
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Ingredient Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Add New Ingredient</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddIngredient} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ingredient Name
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Fresh Basil Leaves"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="L">L</option>
                    <option value="pcs">pcs</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Available Qty
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={form.availableQuantity}
                    onChange={(e) =>
                      setForm({ ...form, availableQuantity: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Min Stock Level
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={form.minStockLevel}
                    onChange={(e) =>
                      setForm({ ...form, minStockLevel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cost per Unit ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.costPerUnit}
                    onChange={(e) => setForm({ ...form, costPerUnit: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    required
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Supplier
                </label>
                <input
                  required
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                  placeholder="e.g., Valley Greens Produce"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Adding...' : 'Add Ingredient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Stock Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Update Stock Level
                </h3>
                <p className="text-xs text-slate-500">{editingItem.name}</p>
              </div>
              <button
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateStock} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Available Quantity ({editingItem.unit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={updateQty}
                  onChange={(e) => setUpdateQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              {canManage && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Minimum Stock Par ({editingItem.unit})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      required
                      value={updateMin}
                      onChange={(e) => setUpdateMin(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Expiry Date
                    </label>
                    <input
                      type="date"
                      required
                      value={updateExpiry}
                      onChange={(e) => setUpdateExpiry(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
