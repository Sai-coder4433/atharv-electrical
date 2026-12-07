import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  Save,
  RotateCcw,
  Search,
  Calendar,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Package,
  X,
  Loader2,
  Sliders,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { ProductOrderUpdateItem } from '../../firebase/services';

export const AdminNewArrivals: React.FC = () => {
  const { products, storeSettings, updateStoreSettings, reorderProducts, showToast } = useApp();

  // Section Configuration State
  const [isSectionEnabled, setIsSectionEnabled] = useState<boolean>(
    storeSettings.enableNewArrivalsSection !== false
  );
  const [maxDisplayCount, setMaxDisplayCount] = useState<number>(
    storeSettings.maxNewArrivalsCount || 8
  );

  // New Arrivals Items
  const [arrivalItems, setArrivalItems] = useState<Product[]>([]);
  const [initialItemIds, setInitialItemIds] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);

  // Product Picker Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [selectedProductToAdd, setSelectedProductToAdd] = useState<Product | null>(null);

  // Date metadata edits
  const [dateConfigs, setDateConfigs] = useState<Record<string, { start?: string; expiry?: string }>>({});

  const [isSaving, setIsSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Initialize arrival items from current products
  useEffect(() => {
    const arrivals = products.filter((p) => p.isNewArrival);
    arrivals.sort((a, b) => (a.newArrivalOrder ?? 9999) - (b.newArrivalOrder ?? 9999));
    setArrivalItems(arrivals);
    setInitialItemIds(arrivals.map((p) => p.id));

    // Populate dates
    const initialDates: Record<string, { start?: string; expiry?: string }> = {};
    arrivals.forEach((p) => {
      initialDates[p.id] = {
        start: p.newArrivalStartDate || '',
        expiry: p.newArrivalExpiryDate || '',
      };
    });
    setDateConfigs(initialDates);
  }, [products]);

  // Sync section settings if updated externally
  useEffect(() => {
    setIsSectionEnabled(storeSettings.enableNewArrivalsSection !== false);
    setMaxDisplayCount(storeSettings.maxNewArrivalsCount || 8);
  }, [storeSettings]);

  // Determine if there are unsaved changes
  const hasChanges = useMemo(() => {
    const settingChanged =
      isSectionEnabled !== (storeSettings.enableNewArrivalsSection !== false) ||
      maxDisplayCount !== (storeSettings.maxNewArrivalsCount || 8);

    const orderChanged =
      arrivalItems.length !== initialItemIds.length ||
      arrivalItems.some((item, index) => item.id !== initialItemIds[index]);

    const itemsRemoved = removedIds.length > 0;

    return settingChanged || orderChanged || itemsRemoved;
  }, [isSectionEnabled, maxDisplayCount, arrivalItems, initialItemIds, removedIds, storeSettings]);

  // Move item within the list
  const moveItem = (fromIndex: number, toIndex: number) => {
    if (fromIndex < 0 || fromIndex >= arrivalItems.length || toIndex < 0 || toIndex >= arrivalItems.length) {
      return;
    }
    const updated = [...arrivalItems];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    setArrivalItems(updated);
  };

  // Remove product from New Arrivals
  const handleRemoveArrival = (productId: string) => {
    setArrivalItems((prev) => prev.filter((p) => p.id !== productId));
    setRemovedIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
  };

  // Add product from picker modal
  const handleAddArrival = (product: Product) => {
    if (arrivalItems.some((p) => p.id === product.id)) {
      showToast('Product is already in New Arrivals', 'info');
      return;
    }
    const updated = [{ ...product, isNewArrival: true }, ...arrivalItems];
    setArrivalItems(updated);
    setRemovedIds((prev) => prev.filter((id) => id !== product.id));
    setIsAddModalOpen(false);
    setSelectedProductToAdd(null);
    showToast(`Added "${product.name}" to New Arrivals (Position #1)`, 'success');
  };

  // HTML5 Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIndex !== null && draggedIndex !== dropIndex) {
      moveItem(draggedIndex, dropIndex);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // Save all changes atomically
  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      // 1. Update store settings for section toggle and max display count
      await updateStoreSettings({
        enableNewArrivalsSection: isSectionEnabled,
        maxNewArrivalsCount: maxDisplayCount,
      });

      // 2. Prepare batch updates for products
      const updates: ProductOrderUpdateItem[] = [];

      // A. Reorder and tag active items
      arrivalItems.forEach((item, index) => {
        const dates = dateConfigs[item.id] || {};
        updates.push({
          id: item.id,
          isNewArrival: true,
          newArrivalOrder: index + 1,
          newArrivalStartDate: dates.start || undefined,
          newArrivalExpiryDate: dates.expiry || undefined,
        });
      });

      // B. Untag removed items
      removedIds.forEach((id) => {
        updates.push({
          id,
          isNewArrival: false,
          newArrivalOrder: 9999,
        });
      });

      if (updates.length > 0) {
        await reorderProducts(updates);
      }

      setInitialItemIds(arrivalItems.map((p) => p.id));
      setRemovedIds([]);
      showToast('New Arrivals settings and priority order saved!', 'success');
    } catch (err: any) {
      console.error('Failed to save New Arrivals:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Reset changes
  const handleReset = () => {
    const arrivals = products.filter((p) => p.isNewArrival);
    arrivals.sort((a, b) => (a.newArrivalOrder ?? 9999) - (b.newArrivalOrder ?? 9999));
    setArrivalItems(arrivals);
    setInitialItemIds(arrivals.map((p) => p.id));
    setRemovedIds([]);
    setIsSectionEnabled(storeSettings.enableNewArrivalsSection !== false);
    setMaxDisplayCount(storeSettings.maxNewArrivalsCount || 8);
    showToast('Changes discarded.', 'info');
  };

  // Available catalogue items to add (excluding current arrivals)
  const availableCandidates = useMemo(() => {
    const currentIds = new Set(arrivalItems.map((p) => p.id));
    const query = pickerSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (currentIds.has(p.id)) return false;
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        (p.brand && p.brand.toLowerCase().includes(query)) ||
        (p.sku && p.sku.toLowerCase().includes(query)) ||
        (p.categoryName && p.categoryName.toLowerCase().includes(query))
      );
    });
  }, [products, arrivalItems, pickerSearch]);

  return (
    <div className="space-y-6">
      {/* 1. Header Banner & Main Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
              <Sparkles className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#171717] font-heading">
              New Arrivals Management
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Handpick which new products appear in the New Arrivals showcase on the store homepage, control display order, and configure schedule dates.
          </p>
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#171717] hover:bg-neutral-800 transition-colors flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Products</span>
          </button>

          <button
            onClick={handleReset}
            disabled={!hasChanges || isSaving}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 ${
              hasChanges && !isSaving
                ? 'bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100'
                : 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed opacity-60'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Discard</span>
          </button>

          <button
            onClick={handleSaveAll}
            disabled={!hasChanges || isSaving}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white transition-all shadow-sm flex items-center gap-2 ${
              hasChanges && !isSaving
                ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-95'
                : 'bg-gray-300 cursor-not-allowed opacity-60'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Save Configuration</span>
          </button>
        </div>
      </div>

      {/* 2. Global Section Settings Panel */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Toggle Switch */}
        <div className="p-4 bg-white rounded-2xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
              {isSectionEnabled ? (
                <Eye className="w-4 h-4 text-emerald-600" />
              ) : (
                <EyeOff className="w-4 h-4 text-gray-400" />
              )}
              Homepage New Arrivals Section
            </span>
            <p className="text-[11px] text-gray-500">
              {isSectionEnabled
                ? 'Section is active and visible to all customers on the homepage.'
                : 'Section is hidden gracefully on the customer homepage.'}
            </p>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={isSectionEnabled}
              onChange={(e) => setIsSectionEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {/* Max Display Count Selector */}
        <div className="p-4 bg-white rounded-2xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-[#FF6A00]" />
              Display Limit on Homepage
            </span>
            <p className="text-[11px] text-gray-500">
              Maximum items to show in the customer homepage carousel.
            </p>
          </div>

          <select
            value={maxDisplayCount}
            onChange={(e) => setMaxDisplayCount(Number(e.target.value))}
            className="text-xs font-bold bg-gray-50 border border-gray-200 text-gray-800 rounded-xl px-3 py-1.5 outline-hidden focus:border-emerald-500"
          >
            <option value={4}>4 Products</option>
            <option value={6}>6 Products</option>
            <option value={8}>8 Products</option>
            <option value={12}>12 Products</option>
            <option value={20}>20 Products</option>
          </select>
        </div>
      </div>

      {/* 3. New Arrivals Ordered List */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
              Active New Arrivals ({arrivalItems.length} Products)
            </h3>
          </div>
          <span className="text-[11px] text-gray-500">
            Top items appear first in the customer store.
          </span>
        </div>

        {arrivalItems.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="w-10 h-10 text-gray-300 mx-auto mb-2" />
            <h4 className="text-sm font-bold text-gray-900">No New Arrivals Configured</h4>
            <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
              Click &quot;Add Products&quot; above to select products from your catalogue to highlight as New Arrivals.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {arrivalItems.map((item, index) => {
              const isDragging = draggedIndex === index;
              const isDragTarget = dragOverIndex === index;
              const dates = dateConfigs[item.id] || {};

              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDrop={(e) => handleDrop(e, index)}
                  className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all ${
                    isDragging
                      ? 'opacity-40 bg-gray-50 border-dashed border-emerald-500'
                      : isDragTarget
                      ? 'bg-emerald-50/50 ring-2 ring-emerald-300'
                      : 'hover:bg-gray-50/60'
                  }`}
                >
                  {/* Left: Drag Handle, Number, Thumbnail, Name */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg cursor-grab active:cursor-grabbing"
                      title="Drag to reposition"
                    >
                      <GripVertical className="w-4 h-4" />
                    </div>

                    <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-800 font-extrabold text-xs flex items-center justify-center shrink-0 border border-emerald-200">
                      #{index + 1}
                    </span>

                    <img
                      src={item.mainImage || (item.images && item.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                      alt={item.name}
                      className="w-12 h-12 rounded-xl object-contain bg-gray-50 border border-gray-200 p-1 shrink-0"
                    />

                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">
                          {item.brand || 'General'}
                        </span>
                        <span className="text-[10px] font-bold text-gray-500">
                          {item.categoryName || item.categoryId}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-gray-900 truncate mt-0.5">
                        {item.name}
                      </h4>
                      <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                        <span className="font-bold text-[#171717]">
                          ₹{(item.sellingPrice || (item as any).price || 0).toLocaleString('en-IN')}
                        </span>
                        <span className={item.stock > 0 ? 'text-emerald-600 font-bold' : 'text-red-500 font-bold'}>
                          {item.stock > 0 ? `${item.stock} in stock` : 'Out of stock'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Center: Optional Start & Expiry Dates */}
                  <div className="flex items-center gap-2 bg-gray-50 p-2 rounded-xl border border-gray-200 text-xs shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-gray-500">Expires:</span>
                      <input
                        type="date"
                        value={dates.expiry || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDateConfigs((prev) => ({
                            ...prev,
                            [item.id]: { ...prev[item.id], expiry: val },
                          }));
                        }}
                        className="text-xs bg-white border border-gray-200 rounded-lg px-2 py-1 outline-hidden focus:border-emerald-500 text-gray-700 font-medium"
                      />
                    </div>
                  </div>

                  {/* Right: Reordering Controls & Remove */}
                  <div className="flex items-center gap-1 shrink-0 self-end lg:self-auto">
                    {/* Move Up */}
                    <button
                      onClick={() => moveItem(index, index - 1)}
                      disabled={index === 0}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                      title="Move Up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>

                    {/* Move Down */}
                    <button
                      onClick={() => moveItem(index, index + 1)}
                      disabled={index === arrivalItems.length - 1}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                      title="Move Down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    {/* Move to Top */}
                    <button
                      onClick={() => moveItem(index, 0)}
                      disabled={index === 0}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                      title="Move to First Position"
                    >
                      <ChevronsUp className="w-3.5 h-3.5" />
                    </button>

                    {/* Remove */}
                    <button
                      onClick={() => handleRemoveArrival(item.id)}
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors ml-2"
                      title="Remove from New Arrivals"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Product Picker Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-gray-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-600" />
                <h3 className="font-heading font-extrabold text-base text-gray-900">
                  Select Product for New Arrivals
                </h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search filter */}
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search products by title, brand, category, SKU..."
                className="w-full pl-10 pr-4 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:border-emerald-500 outline-hidden"
              />
            </div>

            {/* Candidate List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {availableCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400">
                  No matching candidate products available to add.
                </div>
              ) : (
                availableCandidates.map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-gray-100 hover:border-emerald-300 hover:bg-emerald-50/30 transition-all cursor-pointer"
                    onClick={() => handleAddArrival(product)}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={product.mainImage || (product.images && product.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                        alt={product.name}
                        className="w-10 h-10 rounded-xl object-contain bg-gray-50 border border-gray-200 p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] font-bold text-gray-500 uppercase">
                            {product.brand || 'General'}
                          </span>
                          <span className="text-[9px] text-gray-400">
                            {product.categoryName || product.categoryId}
                          </span>
                        </div>
                        <h5 className="text-xs font-bold text-gray-900 truncate">
                          {product.name}
                        </h5>
                        <span className="text-xs font-extrabold text-[#FF6A00]">
                          ₹{(product.sellingPrice || (product as any).price || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddArrival(product);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0 flex items-center gap-1 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-gray-100 flex justify-end shrink-0">
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
