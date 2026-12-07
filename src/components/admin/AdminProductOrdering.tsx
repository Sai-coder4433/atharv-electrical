import React, { useState, useEffect, useMemo } from 'react';
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  Save,
  RotateCcw,
  Sparkles,
  Star,
  Flame,
  Award,
  Layers,
  Search,
  CheckCircle2,
  AlertTriangle,
  Move,
  Package,
  Check,
  Loader2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { ProductOrderUpdateItem } from '../../firebase/services';

type OrderingDomain =
  | 'homepage'
  | 'new_arrivals'
  | 'featured'
  | 'best_sellers'
  | 'trending'
  | 'category';

export const AdminProductOrdering: React.FC = () => {
  const { products, categories, reorderProducts, showToast } = useApp();

  const [activeDomain, setActiveDomain] = useState<OrderingDomain>('homepage');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [orderedItems, setOrderedItems] = useState<Product[]>([]);
  const [initialOrderIds, setInitialOrderIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Set default selected category if none selected
  useEffect(() => {
    if (categories.length > 0 && !selectedCategory) {
      setSelectedCategory(categories[0].id);
    }
  }, [categories, selectedCategory]);

  // Sort and filter products based on the active domain
  useEffect(() => {
    let filtered = [...products];

    switch (activeDomain) {
      case 'new_arrivals':
        filtered = filtered.filter((p) => p.isNewArrival);
        filtered.sort((a, b) => (a.newArrivalOrder ?? 9999) - (b.newArrivalOrder ?? 9999));
        break;
      case 'featured':
        filtered = filtered.filter((p) => p.isFeatured);
        filtered.sort((a, b) => (a.featuredOrder ?? a.displayOrder ?? 9999) - (b.featuredOrder ?? b.displayOrder ?? 9999));
        break;
      case 'best_sellers':
        filtered = filtered.filter((p) => p.isBestSeller);
        filtered.sort((a, b) => (a.bestSellerOrder ?? a.displayOrder ?? 9999) - (b.bestSellerOrder ?? b.displayOrder ?? 9999));
        break;
      case 'trending':
        filtered = filtered.filter((p) => p.isTrending);
        filtered.sort((a, b) => (a.trendingOrder ?? a.displayOrder ?? 9999) - (b.trendingOrder ?? b.displayOrder ?? 9999));
        break;
      case 'category':
        if (selectedCategory) {
          filtered = filtered.filter((p) => p.categoryId === selectedCategory);
          filtered.sort((a, b) => (a.categoryOrder ?? a.displayOrder ?? 9999) - (b.categoryOrder ?? b.displayOrder ?? 9999));
        }
        break;
      case 'homepage':
      default:
        filtered.sort((a, b) => (a.displayOrder ?? a.homepageOrder ?? 9999) - (b.displayOrder ?? b.homepageOrder ?? 9999));
        break;
    }

    setOrderedItems(filtered);
    setInitialOrderIds(filtered.map((p) => p.id));
  }, [products, activeDomain, selectedCategory]);

  // Track if changes have been made
  const hasChanges = useMemo(() => {
    if (orderedItems.length !== initialOrderIds.length) return false;
    return orderedItems.some((item, index) => item.id !== initialOrderIds[index]);
  }, [orderedItems, initialOrderIds]);

  // Move item within the list
  const moveItem = (fromIndex: number, toIndex: number) => {
    if (fromIndex < 0 || fromIndex >= orderedItems.length || toIndex < 0 || toIndex >= orderedItems.length) {
      return;
    }
    const updated = [...orderedItems];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    setOrderedItems(updated);
  };

  // HTML5 Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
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

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // Jump to specific 1-based position
  const handlePositionJump = (currentIndex: number, targetPositionStr: string) => {
    const targetPos = parseInt(targetPositionStr, 10);
    if (isNaN(targetPos) || targetPos < 1 || targetPos > orderedItems.length) {
      showToast(`Please enter a valid position between 1 and ${orderedItems.length}`, 'error');
      return;
    }
    moveItem(currentIndex, targetPos - 1);
  };

  // Reset to original order
  const handleReset = () => {
    const originalMap = new Map(products.map((p) => [p.id, p]));
    const restored = initialOrderIds.map((id) => originalMap.get(id)!).filter(Boolean);
    setOrderedItems(restored);
    showToast('Changes discarded.', 'info');
  };

  // Save ordering to Firestore via Batch Writes
  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updates: ProductOrderUpdateItem[] = orderedItems.map((item, index) => {
        const position = index + 1;
        const payload: ProductOrderUpdateItem = { id: item.id };

        switch (activeDomain) {
          case 'new_arrivals':
            payload.newArrivalOrder = position;
            break;
          case 'featured':
            payload.featuredOrder = position;
            break;
          case 'best_sellers':
            payload.bestSellerOrder = position;
            break;
          case 'trending':
            payload.trendingOrder = position;
            break;
          case 'category':
            payload.categoryOrder = position;
            break;
          case 'homepage':
          default:
            payload.displayOrder = position;
            payload.homepageOrder = position;
            break;
        }

        return payload;
      });

      await reorderProducts(updates);
      setInitialOrderIds(orderedItems.map((p) => p.id));
    } catch (err: any) {
      console.error('Failed to save product ordering:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Filter items for search display while preserving true index
  const visibleItemsWithIndex = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return orderedItems
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (!query) return true;
        return (
          item.name.toLowerCase().includes(query) ||
          (item.brand && item.brand.toLowerCase().includes(query)) ||
          (item.sku && item.sku.toLowerCase().includes(query)) ||
          (item.categoryName && item.categoryName.toLowerCase().includes(query))
        );
      });
  }, [orderedItems, searchQuery]);

  return (
    <div className="space-y-6">
      {/* 1. Header & Quick Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-orange-50 text-[#FF6A00] rounded-xl border border-orange-100">
              <Move className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#171717] font-heading">
              Product Display &amp; Drag-and-Drop Ordering
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Reorder where products appear on the customer website. Drag items, tap up/down arrows, or jump to exact positions.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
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
            <span>Cancel Changes</span>
          </button>

          <button
            onClick={handleSave}
            disabled={!hasChanges || isSaving}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white transition-all shadow-sm flex items-center gap-2 ${
              hasChanges && !isSaving
                ? 'bg-atharvay-gradient hover:shadow-md scale-100 active:scale-95'
                : 'bg-gray-300 cursor-not-allowed opacity-60'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {hasChanges
                ? `Save Order (${orderedItems.length} Products)`
                : 'Order Saved'}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Ordering Domain Selection Tabs */}
      <div className="bg-white p-3 rounded-2xl border border-gray-200 shadow-xs flex flex-wrap items-center gap-2">
        <button
          onClick={() => setActiveDomain('homepage')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'homepage'
              ? 'bg-[#171717] text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Homepage &amp; Master Order</span>
        </button>

        <button
          onClick={() => setActiveDomain('new_arrivals')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'new_arrivals'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-200" />
          <span>New Arrivals</span>
        </button>

        <button
          onClick={() => setActiveDomain('featured')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'featured'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Star className="w-3.5 h-3.5 text-blue-200" />
          <span>Featured Products</span>
        </button>

        <button
          onClick={() => setActiveDomain('best_sellers')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'best_sellers'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Award className="w-3.5 h-3.5 text-amber-200" />
          <span>Best Sellers</span>
        </button>

        <button
          onClick={() => setActiveDomain('trending')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'trending'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-rose-200" />
          <span>Trending</span>
        </button>

        <button
          onClick={() => setActiveDomain('category')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeDomain === 'category'
              ? 'bg-purple-600 text-white shadow-xs'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Package className="w-3.5 h-3.5 text-purple-200" />
          <span>Category Specific</span>
        </button>

        {activeDomain === 'category' && (
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="ml-auto text-xs font-bold bg-purple-50 border border-purple-200 text-purple-900 rounded-xl px-3 py-1.5 focus:ring-2 focus:ring-purple-400 outline-hidden"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                Category: {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 3. Search & Notice Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-orange-50/60 p-4 rounded-2xl border border-orange-100">
        <div className="flex items-center gap-2 text-xs text-orange-950 font-medium">
          <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
          <span>
            Showing <strong>{orderedItems.length} products</strong> in <strong>{activeDomain.replace('_', ' ').toUpperCase()}</strong>. Drag handle to reorder or use mobile controls.
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search items in order..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-200 rounded-xl focus:border-orange-500 outline-hidden"
          />
        </div>
      </div>

      {/* 4. Product Reordering List */}
      {orderedItems.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-gray-200">
          <Package className="w-10 h-10 text-gray-300 mx-auto mb-2" />
          <h3 className="text-base font-bold text-gray-900 font-heading">
            No products found for this section.
          </h3>
          <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
            {activeDomain === 'new_arrivals'
              ? 'No products are currently tagged as New Arrivals. Head over to the New Arrivals Manager to assign products.'
              : 'Add products to this collection to customize their display sequence.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleItemsWithIndex.map(({ item, originalIndex }) => {
            const isDragging = draggedIndex === originalIndex;
            const isDragTarget = dragOverIndex === originalIndex;

            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => handleDragStart(e, originalIndex)}
                onDragOver={(e) => handleDragOver(e, originalIndex)}
                onDrop={(e) => handleDrop(e, originalIndex)}
                onDragEnd={handleDragEnd}
                className={`flex items-center justify-between gap-3 p-3.5 sm:p-4 bg-white rounded-2xl border transition-all ${
                  isDragging
                    ? 'opacity-40 border-dashed border-orange-500 scale-[0.99]'
                    : isDragTarget
                    ? 'border-orange-500 bg-orange-50/40 ring-2 ring-orange-200'
                    : 'border-gray-200 hover:border-gray-300 shadow-xs'
                }`}
              >
                {/* Left: Position Indicator + Drag Handle */}
                <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                  <div
                    className="p-1.5 sm:p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-grab active:cursor-grabbing transition-colors"
                    title="Drag to reposition"
                  >
                    <GripVertical className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>

                  <span className="w-8 h-8 rounded-xl bg-gray-100 text-gray-900 font-extrabold text-xs flex items-center justify-center shrink-0 border border-gray-200">
                    #{originalIndex + 1}
                  </span>

                  {/* Thumbnail */}
                  <img
                    src={item.mainImage || (item.images && item.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.webp'}
                    alt={item.name}
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain bg-gray-50 border border-gray-100 p-1 shrink-0"
                    loading="lazy"
                  />
                </div>

                {/* Center: Product Information */}
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                      {item.brand || 'General'}
                    </span>
                    <span className="text-[10px] font-bold text-gray-500">
                      {item.categoryName || item.categoryId}
                    </span>
                    {item.isNewArrival && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                        New Arrival
                      </span>
                    )}
                    {item.isFeatured && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                        Featured
                      </span>
                    )}
                  </div>

                  <h4 className="text-xs sm:text-sm font-bold text-gray-900 truncate mt-1">
                    {item.name}
                  </h4>

                  <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                    <span className="font-bold text-[#171717]">
                      ₹{(item.sellingPrice || (item as any).price || 0).toLocaleString('en-IN')}
                    </span>
                    <span>SKU: {item.sku || 'N/A'}</span>
                    <span className={item.stock > 0 ? 'text-emerald-600 font-bold' : 'text-red-500 font-bold'}>
                      {item.stock > 0 ? `${item.stock} in stock` : 'Out of stock'}
                    </span>
                  </div>
                </div>

                {/* Right: Touch Reordering Buttons & Position Jump */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Position Jump Input (Desktop & Mobile) */}
                  <div className="hidden lg:flex items-center gap-1 bg-gray-50 p-1 rounded-xl border border-gray-200 text-xs">
                    <span className="text-[10px] font-bold text-gray-400 pl-1">Pos:</span>
                    <input
                      type="number"
                      min={1}
                      max={orderedItems.length}
                      defaultValue={originalIndex + 1}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handlePositionJump(originalIndex, (e.target as HTMLInputElement).value);
                        }
                      }}
                      onBlur={(e) => {
                        if (parseInt(e.target.value, 10) !== originalIndex + 1) {
                          handlePositionJump(originalIndex, e.target.value);
                        }
                      }}
                      className="w-12 text-center font-bold text-xs bg-white border border-gray-300 rounded-lg py-1 focus:border-orange-500 outline-hidden"
                      title="Type target position and press Enter"
                    />
                  </div>

                  {/* Move to Top */}
                  <button
                    onClick={() => moveItem(originalIndex, 0)}
                    disabled={originalIndex === 0}
                    className="p-1.5 sm:p-2 rounded-xl border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                    title="Move to Top (Position #1)"
                  >
                    <ChevronsUp className="w-4 h-4" />
                  </button>

                  {/* Move Up */}
                  <button
                    onClick={() => moveItem(originalIndex, originalIndex - 1)}
                    disabled={originalIndex === 0}
                    className="p-1.5 sm:p-2 rounded-xl border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                    title="Move Up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>

                  {/* Move Down */}
                  <button
                    onClick={() => moveItem(originalIndex, originalIndex + 1)}
                    disabled={originalIndex === orderedItems.length - 1}
                    className="p-1.5 sm:p-2 rounded-xl border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                    title="Move Down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>

                  {/* Move to Bottom */}
                  <button
                    onClick={() => moveItem(originalIndex, orderedItems.length - 1)}
                    disabled={originalIndex === orderedItems.length - 1}
                    className="p-1.5 sm:p-2 rounded-xl border border-gray-200 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed text-gray-700 transition-colors"
                    title="Move to Bottom"
                  >
                    <ChevronsDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
