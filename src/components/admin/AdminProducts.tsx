import React, { useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Copy,
  Eye,
  X,
  Upload,
  Check,
  Package,
  Layers,
  Sparkles,
  Percent,
  AlertTriangle,
  Palette,
  ArrowLeft,
  ArrowRight,
  Move,
  RefreshCw,
  Star,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product, Brand, ProductVariant } from '../../types';
import { uploadToStorage } from '../../firebase/services';

export const AdminProducts: React.FC = () => {
  const {
    products,
    categories,
    subcategories,
    brands,
    addProduct,
    updateProduct,
    deleteProduct,
    duplicateProduct,
    showToast,
  } = useApp();

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [selectedSubcategoryFilter, setSelectedSubcategoryFilter] = useState('ALL');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState('ALL');
  const [selectedStockFilter, setSelectedStockFilter] = useState('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [activeFormSection, setActiveFormSection] = useState<number>(1);
  const [isUploading, setIsUploading] = useState(false);

  // Form State (Sections 1-9)
  const [form, setForm] = useState<{
    // 1. Basic Info
    name: string;
    sku: string;
    brand: Brand;
    categoryId: string;
    subcategory: string;
    // 2. Pricing
    mrp: number;
    sellingPrice: number;
    purchasePrice: number;
    discountPercentage: number;
    gst: number;
    // 3. Inventory
    stock: number;
    lowStockThreshold: number;
    // 4. Images
    mainImage: string;
    images: string[];
    // 5. Description
    shortDescription: string;
    description: string;
    // 6. Specifications
    specifications: { key: string; value: string }[];
    warranty: string;
    // Shipping & Packaging dimensions
    weight: number;
    length: number;
    breadth: number;
    height: number;
    packagingWeight: number;
    isFragile: boolean;
    specialHandlingNotes: string;
    shippingEligibility: string;
    // 7. Variants
    enableVariants: boolean;
    variants: ProductVariant[];
    // 8. SEO
    slug: string;
    seoTitle: string;
    seoDescription: string;
    // 9. Status
    status: 'active' | 'draft' | 'out_of_stock';
  }>({
    name: '',
    sku: '',
    brand: 'ORIENT',
    categoryId: categories[0]?.id || 'fans',
    subcategory: 'BLDC Fans',
    mrp: 5990,
    sellingPrice: 4490,
    purchasePrice: 3200,
    discountPercentage: 25,
    gst: 18,
    stock: 25,
    lowStockThreshold: 5,
    mainImage: '',
    images: [],
    shortDescription: '',
    description: '',
    specifications: [
      { key: 'Motor Technology', value: 'BLDC Inverter High Torque' },
      { key: 'Power Consumption', value: '28W at Highest Speed' },
    ],
    warranty: '2 Years Comprehensive On-Site Warranty',
    weight: 0.5,
    length: 15,
    breadth: 15,
    height: 10,
    packagingWeight: 0.05,
    isFragile: false,
    specialHandlingNotes: '',
    shippingEligibility: 'Standard',
    enableVariants: false,
    variants: [],
    slug: '',
    seoTitle: '',
    seoDescription: '',
    status: 'active',
  });

  // Calculate discount dynamically
  const handlePriceChange = (mrpVal: number, sellVal: number) => {
    const disc = mrpVal > 0 ? Math.max(0, Math.round(((mrpVal - sellVal) / mrpVal) * 100)) : 0;
    setForm((prev) => ({
      ...prev,
      mrp: mrpVal,
      sellingPrice: sellVal,
      discountPercentage: disc,
    }));
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setActiveFormSection(1);
    setForm({
      name: '',
      sku: `AE-${Math.floor(1000 + Math.random() * 9000)}`,
      brand: 'ORIENT',
      categoryId: categories[0]?.id || 'fans',
      subcategory: 'BLDC Fans',
      mrp: 4999,
      sellingPrice: 3799,
      purchasePrice: 2800,
      discountPercentage: 24,
      gst: 18,
      stock: 20,
      lowStockThreshold: 5,
      mainImage: '',
      images: [],
      shortDescription: '',
      description: '',
      specifications: [
        { key: 'Warranty', value: '2 Years Manufacturer' },
        { key: 'Certification', value: 'ISI & BEE Star Rated' },
      ],
      warranty: '2 Years Manufacturer Warranty',
      weight: 0.5,
      length: 15,
      breadth: 15,
      height: 10,
      packagingWeight: 0.05,
      isFragile: false,
      specialHandlingNotes: '',
      shippingEligibility: 'Standard',
      enableVariants: false,
      variants: [],
      slug: '',
      seoTitle: '',
      seoDescription: '',
      status: 'active',
    });
    setIsFormOpen(true);
  };

  const handleOpenEdit = (prod: Product) => {
    setEditingProduct(prod);
    setActiveFormSection(1);
    const specsArray = prod.specifications
      ? Object.entries(prod.specifications).map(([key, value]) => ({ key, value }))
      : [];

    setForm({
      name: prod.name,
      sku: prod.sku,
      brand: prod.brand,
      categoryId: prod.categoryId,
      subcategory: prod.subcategory,
      mrp: prod.mrp,
      sellingPrice: prod.sellingPrice,
      purchasePrice: prod.purchasePrice || Math.round(prod.sellingPrice * 0.72),
      discountPercentage: prod.discountPercentage,
      gst: prod.gst || 18,
      stock: prod.stock,
      lowStockThreshold: prod.lowStockThreshold || 5,
      mainImage: prod.mainImage || prod.images[0] || '',
      images: prod.images || [],
      shortDescription: prod.shortDescription || '',
      description: prod.description || '',
      specifications: specsArray,
      warranty: prod.warranty || '2 Years',
      weight: prod.weight !== undefined ? prod.weight : 0.5,
      length: prod.length !== undefined ? prod.length : 15,
      breadth: prod.breadth !== undefined ? prod.breadth : 15,
      height: prod.height !== undefined ? prod.height : 10,
      packagingWeight: prod.packagingWeight !== undefined ? prod.packagingWeight : 0.05,
      isFragile: Boolean(prod.isFragile),
      specialHandlingNotes: prod.specialHandlingNotes || '',
      shippingEligibility: prod.shippingEligibility || 'Standard',
      enableVariants: Boolean(prod.variants && prod.variants.length > 0),
      variants: (prod.variants || []).map((v) => ({
        ...v,
        colorName: v.colorName || v.value || 'Color',
        colorCode: v.colorCode || '#4A2E18',
        sku: v.sku || `${prod.sku}-${(v.value || 'V').substring(0, 3).toUpperCase()}`,
        stock: v.stock !== undefined ? v.stock : prod.stock,
        image: v.image || prod.mainImage || '',
      })),
      slug: prod.slug,
      seoTitle: prod.seoTitle || prod.name,
      seoDescription: prod.seoDescription || prod.shortDescription,
      status: (prod.status?.toLowerCase() as any) || 'active',
    });
    setIsFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, isMain: boolean = true) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const targetFolder = editingProduct ? `products/${editingProduct.id}` : 'products';
    const url = await uploadToStorage(file, targetFolder);
      if (isMain) {
        setForm((prev) => ({
          ...prev,
          mainImage: url,
          images: [url, ...prev.images.filter((img) => img !== url)],
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          images: [...prev.images, url],
        }));
      }
      showToast('Image compressed & uploaded successfully!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Image upload failed', 'error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const uploadMultipleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    let successCount = 0;
    try {
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;
        const targetFolder = editingProduct ? `products/${editingProduct.id}` : 'products';
    const url = await uploadToStorage(file, targetFolder);
        urls.push(url);
        successCount++;
      }

      setForm((prev) => {
        const isPlaceholder = (img: string) =>
          img.includes('hero_fan_bldc') ||
          img.includes('hero_led') ||
          img.includes('hero_switches');
        const cleanExisting = prev.images.filter((img) => !isPlaceholder(img));
        const newImages = [...cleanExisting, ...urls];
        const newMain = urls[0] || (prev.mainImage && !isPlaceholder(prev.mainImage) ? prev.mainImage : newImages[0]) || '';
        return {
          ...prev,
          mainImage: newMain,
          images: Array.from(new Set(newImages)),
        };
      });

      showToast(`${successCount} product image(s) compressed & uploaded!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Image upload failed', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  // Image Drag & Drop Reordering State & Handlers
  const [draggedImageIndex, setDraggedImageIndex] = useState<number | null>(null);
  const [dragOverImageIndex, setDragOverImageIndex] = useState<number | null>(null);

  const handleImageReorder = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= form.images.length ||
      toIndex >= form.images.length
    ) {
      return;
    }
    setForm((prev) => {
      const nextImages = [...prev.images];
      const [movedItem] = nextImages.splice(fromIndex, 1);
      nextImages.splice(toIndex, 0, movedItem);

      // Rule: The first image in the saved sequence is default main product image unless explicitly selected
      const currentMain = prev.mainImage;
      const isMovedItemMain = currentMain === movedItem;
      const wasFirstImageMain = currentMain === prev.images[0];

      let nextMain = currentMain;
      if (wasFirstImageMain || isMovedItemMain || !nextImages.includes(currentMain)) {
        nextMain = nextImages[0] || '';
      }

      return {
        ...prev,
        images: nextImages,
        mainImage: nextMain,
      };
    });
  };

  const handleMoveImage = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    handleImageReorder(index, targetIndex);
  };

  const handleReplaceImage = async (index: number, file?: File) => {
    if (!file) return;
    setIsUploading(true);
    try {
      const targetFolder = editingProduct ? `products/${editingProduct.id}` : 'products';
      const url = await uploadToStorage(file, targetFolder);
      setForm((prev) => {
        const nextImages = [...prev.images];
        const oldUrl = nextImages[index];
        nextImages[index] = url;
        const nextMain = prev.mainImage === oldUrl || index === 0 ? url : prev.mainImage;
        return {
          ...prev,
          images: nextImages,
          mainImage: nextMain,
        };
      });
      showToast(`Image #${index + 1} replaced successfully!`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Image replacement failed', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSetMainImage = (index: number) => {
    setForm((prev) => {
      const targetUrl = prev.images[index];
      if (!targetUrl) return prev;
      return {
        ...prev,
        mainImage: targetUrl,
      };
    });
    showToast(`Image #${index + 1} set as Main Product Image!`, 'info');
  };

  const handleDeleteImage = (index: number) => {
    setForm((prev) => {
      const targetUrl = prev.images[index];
      const nextImages = prev.images.filter((_, i) => i !== index);
      const isMain = prev.mainImage === targetUrl;
      const nextMain = isMain ? nextImages[0] || '' : prev.mainImage;
      return {
        ...prev,
        mainImage: nextMain,
        images: nextImages,
      };
    });
    showToast(`Image #${index + 1} removed from gallery`, 'info');
  };

  const COLOR_PRESETS = [
    { name: 'Pearl White', code: '#FFFFFF', delta: 0 },
    { name: 'Matt Brown', code: '#4A2E18', delta: 0 },
    { name: 'Smoke Grey', code: '#708090', delta: 0 },
    { name: 'Glossy Black', code: '#1A1A1A', delta: 0 },
    { name: 'Rose Gold', code: '#B76E79', delta: 250 },
    { name: 'Golden Antique', code: '#D4AF37', delta: 350 },
    { name: 'Metallic Silver', code: '#C0C0C0', delta: 150 },
    { name: 'Ivory', code: '#FFFFF0', delta: 0 },
  ];

  const handleVariantImageUpload = async (file: File, vIdx: number) => {
    if (!file) return;
    setIsUploading(true);
    try {
      const targetFolder = editingProduct ? `products/${editingProduct.id}/variants` : 'products/variants';
      const url = await uploadToStorage(file, targetFolder);
      setForm((prev) => {
        const newV = [...prev.variants];
        newV[vIdx] = {
          ...newV[vIdx],
          image: url,
          images: [url, ...(newV[vIdx].images || []).filter((x) => x !== url)],
        };
        return { ...prev, variants: newV };
      });
      showToast('Variant color image uploaded successfully!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Variant image upload failed', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim()) {
      showToast('Please enter Product Name and SKU', 'error');
      return;
    }

    const catObj = categories.find((c) => c.id === form.categoryId);
    const subObj = subcategories.find(
      (s) =>
        s.name.toLowerCase() === form.subcategory.toLowerCase() ||
        (s.categoryId === form.categoryId && s.name.toLowerCase().includes(form.subcategory.toLowerCase()))
    );
    const brandObj = brands.find(
      (b) => b.name.toLowerCase() === form.brand.toLowerCase() || b.slug === form.brand.toLowerCase()
    );

    const specRecord: Record<string, string> = {};
    form.specifications.forEach((s) => {
      if (s.key.trim()) specRecord[s.key.trim()] = s.value;
    });

    const slug = form.slug.trim() || form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const finalMain = form.mainImage || (form.images && form.images[0]) || '';
    let defaultFallback = '/assets/images/hero_fan_bldc_1790620359971.jpg';
    if (form.categoryId === 'lights') defaultFallback = '/assets/images/hero_led_lighting_1790620372663.jpg';
    else if (form.categoryId === 'switches' || form.categoryId === 'wires' || form.categoryId === 'mcb') defaultFallback = '/assets/images/hero_switches_modular_1790620386276.jpg';

    const finalMainImage = finalMain || defaultFallback;
    const finalImages = form.images.length > 0 ? form.images : [finalMainImage];

    const isProductActive = form.status === 'active' && Number(form.stock) > 0;

    const productPayload = {
      name: form.name,
      slug,
      sku: form.sku,
      brand: form.brand,
      brandId: brandObj ? brandObj.id : form.brand.toLowerCase(),
      categoryId: form.categoryId,
      categoryName: catObj ? catObj.name : 'General',
      subcategory: form.subcategory,
      subcategoryId: subObj ? subObj.id : form.subcategory.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: form.description || form.shortDescription,
      shortDescription: form.shortDescription,
      mrp: Number(form.mrp),
      sellingPrice: Number(form.sellingPrice),
      purchasePrice: Number(form.purchasePrice),
      discountPercentage: Number(form.discountPercentage),
      gst: Number(form.gst),
      stock: Number(form.stock),
      lowStockThreshold: Number(form.lowStockThreshold),
      status: (Number(form.stock) === 0 ? 'out_of_stock' : form.status) as any,
      isActive: isProductActive,
      mainImage: finalMainImage,
      images: finalImages,
      specifications: specRecord,
      warranty: form.warranty,
      // Shipping & Packaging dimensions
      weight: Number(form.weight) || 0.5,
      length: Number(form.length) || 15,
      breadth: Number(form.breadth) || 15,
      height: Number(form.height) || 10,
      packagingWeight: Number(form.packagingWeight) || 0.05,
      isFragile: Boolean(form.isFragile),
      specialHandlingNotes: form.specialHandlingNotes || '',
      shippingEligibility: form.shippingEligibility || 'Standard',
      variants: form.enableVariants ? form.variants : [],
      seoTitle: form.seoTitle || form.name,
      seoDescription: form.seoDescription || form.shortDescription,
      rating: editingProduct?.rating || 4.8,
      reviewCount: editingProduct?.reviewCount || 1,
      tags: [form.brand, form.subcategory, catObj?.name || ''].filter(Boolean),
    };

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          ...productPayload,
          productId: editingProduct.productId || editingProduct.id,
        });
      } else {
        await addProduct(productPayload);
      }
      setIsFormOpen(false);
    } catch (saveErr: any) {
      console.error('Error saving product in AdminProducts:', saveErr);
      showToast(saveErr.message || 'Failed to save product to Firebase Firestore', 'error');
    }
  };

  // Filtered Products
  const filteredProducts = products.filter((p) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = p.name?.toLowerCase().includes(q);
      const matchSku = p.sku?.toLowerCase().includes(q);
      const matchBrand = p.brand?.toLowerCase().includes(q);
      const matchSub = p.subcategory?.toLowerCase().includes(q);
      if (!matchName && !matchSku && !matchBrand && !matchSub) return false;
    }
    if (selectedCategoryFilter !== 'ALL' && p.categoryId !== selectedCategoryFilter) return false;
    if (
      selectedSubcategoryFilter !== 'ALL' &&
      p.subcategory?.toLowerCase() !== selectedSubcategoryFilter.toLowerCase()
    )
      return false;
    if (selectedBrandFilter !== 'ALL' && p.brand !== selectedBrandFilter) return false;
    if (selectedStockFilter === 'IN_STOCK' && p.stock <= p.lowStockThreshold) return false;
    if (selectedStockFilter === 'LOW_STOCK' && (p.stock > p.lowStockThreshold || p.stock === 0))
      return false;
    if (selectedStockFilter === 'OUT_OF_STOCK' && p.stock > 0) return false;
    if (selectedStatusFilter !== 'ALL') {
      const pStatus = p.status?.toLowerCase();
      if (pStatus !== selectedStatusFilter.toLowerCase()) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Product Management
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Manage full catalog, pricing, variants, specifications and inventory stock.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-atharvay-gradient shadow-xs hover:shadow"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs space-y-3">
        {/* Search */}
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by Name, SKU, Brand, or Subcategory..."
            className="w-full text-xs pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>

        {/* 5 Dropdown Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          {/* Category */}
          <select
            value={selectedCategoryFilter}
            onChange={(e) => setSelectedCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-200 font-semibold text-gray-700 focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Subcategory */}
          <select
            value={selectedSubcategoryFilter}
            onChange={(e) => setSelectedSubcategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-200 font-semibold text-gray-700 focus:outline-none"
          >
            <option value="ALL">All Subcategories</option>
            {subcategories.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Brand */}
          <select
            value={selectedBrandFilter}
            onChange={(e) => setSelectedBrandFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-200 font-semibold text-gray-700 focus:outline-none"
          >
            <option value="ALL">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>

          {/* Stock */}
          <select
            value={selectedStockFilter}
            onChange={(e) => setSelectedStockFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-200 font-semibold text-gray-700 focus:outline-none"
          >
            <option value="ALL">All Stock Levels</option>
            <option value="IN_STOCK">In Stock</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
          </select>

          {/* Status */}
          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-gray-200 font-semibold text-gray-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
              <tr>
                <th className="py-3 px-4">Image</th>
                <th className="py-3 px-4">Product Name & SKU</th>
                <th className="py-3 px-4">Brand</th>
                <th className="py-3 px-4">Category / Subcategory</th>
                <th className="py-3 px-4">Selling Price</th>
                <th className="py-3 px-4">Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-500">
                    No products match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isLow = p.stock <= p.lowStockThreshold && p.stock > 0;
                  const isOut = p.stock === 0;

                  return (
                    <tr key={p.id} className="hover:bg-gray-50/60 transition-colors">
                      <td className="py-3 px-4">
                        <img
                          src={p.mainImage || (p.images && p.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.jpg'}
                          alt={p.name}
                          className="w-12 h-12 object-contain rounded-xl border border-gray-200 p-1 bg-white shrink-0"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/assets/images/hero_fan_bldc_1790620359971.jpg';
                          }}
                        />
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="font-bold text-gray-900 line-clamp-1">{p.name}</p>
                        <span className="text-[11px] font-mono text-gray-400 block">{p.sku}</span>
                        {p.variants && p.variants.length > 0 && (
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-[10px] font-bold text-[#FF6A00] bg-[#FFF3E6] border border-[#FFE0B2] px-1.5 py-0.5 rounded">
                              {p.variants.length} Colors
                            </span>
                            <div className="flex items-center -space-x-1">
                              {p.variants.slice(0, 5).map((vr) => (
                                <span
                                  key={vr.id}
                                  className="w-3 h-3 rounded-full border border-white shadow-xs inline-block"
                                  style={{ backgroundColor: vr.colorCode || '#D1D5DB' }}
                                  title={`${vr.colorName || vr.value || 'Color'}${vr.stock !== undefined ? ` (${vr.stock} in stock)` : ''}`}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded">
                          {p.brand}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-gray-800">{p.categoryName || p.categoryId}</p>
                        <p className="text-[11px] text-gray-500">{p.subcategory}</p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-gray-900">₹{p.sellingPrice.toLocaleString('en-IN')}</div>
                        {p.mrp > p.sellingPrice && (
                          <div className="text-[11px] text-gray-400 line-through">
                            ₹{p.mrp.toLocaleString('en-IN')} ({p.discountPercentage}% off)
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-bold">
                          <span
                            className={
                              isOut
                                ? 'text-red-600'
                                : isLow
                                ? 'text-amber-600'
                                : 'text-gray-900'
                            }
                          >
                            {p.stock}
                          </span>
                          {isLow && (
                            <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 rounded-full font-bold">
                              Low
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'out_of_stock' || isOut
                              ? 'bg-red-100 text-red-700'
                              : p.status === 'draft'
                              ? 'bg-gray-100 text-gray-600'
                              : 'bg-green-100 text-[#168A45]'
                          }`}
                        >
                          {isOut ? 'Out of Stock' : p.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingProduct(p)}
                            className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
                            title="View Product Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(p)}
                            className="p-1.5 text-gray-500 hover:text-[#FF6A00] hover:bg-orange-50 rounded-lg"
                            title="Edit Product"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => duplicateProduct(p.id)}
                            className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="Duplicate Product"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Delete product "${p.name}"?`)) {
                                deleteProduct(p.id);
                              }
                            }}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            title="Delete Product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 9-Section Comprehensive Add / Edit Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl border border-gray-200 my-auto max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 shrink-0">
              <div>
                <h3 className="font-bold text-base text-gray-900">
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h3>
                <span className="text-[11px] text-gray-400">
                  Fill in standard product fields. Synced with Cloud Firestore.
                </span>
              </div>
              <button
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs (Sections 1-9) */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-2.5 border-b border-gray-100 shrink-0 text-xs font-bold text-gray-500">
              {[
                { id: 1, label: '1. Basic Info' },
                { id: 2, label: '2. Pricing' },
                { id: 3, label: '3. Inventory' },
                { id: 4, label: '4. Images' },
                { id: 5, label: '5. Descriptions' },
                { id: 6, label: '6. Specifications' },
                { id: 7, label: '7. Variants' },
                { id: 8, label: '8. SEO' },
                { id: 9, label: '9. Status' },
              ].map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveFormSection(sec.id)}
                  className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors ${
                    activeFormSection === sec.id
                      ? 'bg-atharvay-gradient text-white'
                      : 'hover:bg-gray-100 text-gray-600'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveProduct} className="flex-1 overflow-y-auto py-4 text-xs space-y-4">
              {/* SECTION 1: Basic Information */}
              {activeFormSection === 1 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 1: Basic Information</h4>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Product Name *</label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="e.g. ORIENT Aeroquiet BLDC 1200mm Ceiling Fan"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">SKU *</label>
                      <input
                        type="text"
                        required
                        value={form.sku}
                        onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))}
                        className="w-full font-mono px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Brand *</label>
                      <select
                        value={form.brand}
                        onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value as Brand }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      >
                        {brands.map((b) => (
                          <option key={b.id} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Category *</label>
                      <select
                        value={form.categoryId}
                        onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Subcategory *</label>
                      <input
                        type="text"
                        value={form.subcategory}
                        onChange={(e) => setForm((prev) => ({ ...prev, subcategory: e.target.value }))}
                        placeholder="e.g. BLDC Fans"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 2: Pricing */}
              {activeFormSection === 2 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 2: Pricing & Taxation</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">MRP (₹) *</label>
                      <input
                        type="number"
                        required
                        value={form.mrp}
                        onChange={(e) => handlePriceChange(Number(e.target.value), form.sellingPrice)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Selling Price (₹) *</label>
                      <input
                        type="number"
                        required
                        value={form.sellingPrice}
                        onChange={(e) => handlePriceChange(form.mrp, Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Purchase Cost Price (₹)</label>
                      <input
                        type="number"
                        value={form.purchasePrice}
                        onChange={(e) => setForm((prev) => ({ ...prev, purchasePrice: Number(e.target.value) }))}
                        placeholder="Cost of goods"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                      <span className="text-[10px] text-emerald-600 font-bold mt-1 block">
                        Est. Margin: ₹{Math.max(0, form.sellingPrice - form.purchasePrice)} ({form.sellingPrice > 0 ? (((form.sellingPrice - form.purchasePrice) / form.sellingPrice) * 100).toFixed(1) : 0}%)
                      </span>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Calculated Discount Percentage (%)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          readOnly
                          value={form.discountPercentage}
                          className="w-full bg-gray-50 px-3 py-2 rounded-xl border border-gray-200 text-gray-600 font-bold"
                        />
                        <span className="font-bold text-[#168A45] whitespace-nowrap">
                          {form.discountPercentage}% OFF
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">GST Rate (%)</label>
                    <select
                      value={form.gst}
                      onChange={(e) => setForm((prev) => ({ ...prev, gst: Number(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                    >
                      <option value={18}>18% (Standard Electricals)</option>
                      <option value={12}>12% (LED Fixtures)</option>
                      <option value={28}>28% (Luxury Fittings)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* SECTION 3: Inventory */}
              {activeFormSection === 3 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 3: Inventory & Thresholds</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Stock Quantity (Units) *</label>
                      <input
                        type="number"
                        required
                        value={form.stock}
                        onChange={(e) => setForm((prev) => ({ ...prev, stock: Number(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Low Stock Alert Threshold</label>
                      <input
                        type="number"
                        value={form.lowStockThreshold}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, lowStockThreshold: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:outline-none focus:border-[#FF6A00]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 4: Images */}
              {activeFormSection === 4 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sm text-gray-900">Section 4: Product Images</h4>
                      <p className="text-xs text-gray-500">
                        Upload high-res product photos. Auto-compressed in browser for ultra-fast loading.
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-orange-600 bg-orange-50 border border-orange-200/60 px-2 py-0.5 rounded-full">
                      ⚡ 50x Fast Upload
                    </span>
                  </div>

                  {/* Drag and Drop / Upload Zone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer.files) {
                        uploadMultipleFiles(e.dataTransfer.files);
                      }
                    }}
                    className="border-2 border-dashed border-gray-200 hover:border-[#FF6A00] rounded-2xl p-5 text-center bg-gray-50/60 hover:bg-orange-50/20 transition-all cursor-pointer relative"
                  >
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        if (e.target.files) {
                          uploadMultipleFiles(e.target.files);
                        }
                        e.target.value = '';
                      }}
                      disabled={isUploading}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center text-[#FF6A00] mb-2">
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="font-bold text-xs text-gray-800">
                        {isUploading ? 'Optimizing & Uploading...' : 'Click or Drag & Drop Photos Here'}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        JPEG, PNG, WEBP · Auto-compressed to ~100KB · Select multiple files at once
                      </p>
                    </div>
                  </div>

                  {/* Direct URL input option */}
                  <div>
                    <label className="block font-bold text-gray-700 text-xs mb-1">Or Add Image by Direct URL</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Paste image link https://..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = (e.target as HTMLInputElement).value.trim();
                            if (val) {
                              setForm((prev) => ({
                                ...prev,
                                mainImage: prev.mainImage || val,
                                images: [...prev.images, val],
                              }));
                              (e.target as HTMLInputElement).value = '';
                            }
                          }
                        }}
                        className="flex-1 px-3 py-2 text-xs rounded-xl border border-gray-200"
                        id="directProductUrlInput"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const el = document.getElementById('directProductUrlInput') as HTMLInputElement;
                          if (el && el.value.trim()) {
                            const val = el.value.trim();
                            setForm((prev) => ({
                              ...prev,
                              mainImage: prev.mainImage || val,
                              images: [...prev.images, val],
                            }));
                            el.value = '';
                          }
                        }}
                        className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl text-xs shrink-0"
                      >
                        Add URL
                      </button>
                    </div>
                  </div>

                  {/* Image Gallery Grid with Drag & Drop Reordering */}
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                      <label className="block font-bold text-gray-700 text-xs">
                        Product Gallery ({form.images.length} {form.images.length === 1 ? 'image' : 'images'})
                      </label>
                      <span className="text-[11px] text-gray-500">
                        Drag & Drop cards or use <strong>← / →</strong> arrows to set sequence. Image <strong>#1</strong> is the storefront main photo.
                      </span>
                    </div>

                    {form.images.length === 0 ? (
                      <div className="text-center py-6 bg-white border border-gray-200 rounded-xl text-xs text-gray-400">
                        No images uploaded yet. Upload at least one image above.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {form.images.map((imgUrl, i) => {
                          const isMain = form.mainImage === imgUrl || (!form.mainImage && i === 0);
                          const isDragged = draggedImageIndex === i;
                          const isDragOver = dragOverImageIndex === i;

                          return (
                            <div
                              key={`${imgUrl}-${i}`}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', String(i));
                                setDraggedImageIndex(i);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (dragOverImageIndex !== i) setDragOverImageIndex(i);
                              }}
                              onDragLeave={() => {
                                if (dragOverImageIndex === i) setDragOverImageIndex(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const from =
                                  draggedImageIndex ?? Number(e.dataTransfer.getData('text/plain'));
                                handleImageReorder(from, i);
                                setDraggedImageIndex(null);
                                setDragOverImageIndex(null);
                              }}
                              onDragEnd={() => {
                                setDraggedImageIndex(null);
                                setDragOverImageIndex(null);
                              }}
                              className={`relative rounded-2xl border-2 p-2 bg-white flex flex-col justify-between transition-all select-none cursor-grab active:cursor-grabbing ${
                                isDragOver
                                  ? 'border-[#FF6A00] ring-2 ring-orange-300 scale-[1.02]'
                                  : isMain
                                  ? 'border-[#FF6A00] shadow-sm'
                                  : 'border-gray-200 hover:border-gray-300'
                              } ${isDragged ? 'opacity-40' : 'opacity-100'}`}
                            >
                              {/* Top Bar: Position Badge & Main Indicator */}
                              <div className="flex items-center justify-between mb-1.5 z-10">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-gray-900 text-white shadow-2xs">
                                  #{i + 1}
                                </span>
                                {isMain ? (
                                  <span className="bg-[#FF6A00] text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-2xs flex items-center gap-1">
                                    <Star className="w-2.5 h-2.5 fill-current" />
                                    Main Image
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleSetMainImage(i)}
                                    className="bg-gray-100 hover:bg-orange-50 hover:text-[#FF6A00] text-gray-700 text-[9px] font-bold px-2 py-0.5 rounded-full transition-colors border border-gray-200"
                                  >
                                    Set Main
                                  </button>
                                )}
                              </div>

                              {/* Image Preview Container */}
                              <div className="aspect-square w-full rounded-xl bg-gray-50 overflow-hidden flex items-center justify-center relative p-1">
                                <img
                                  src={imgUrl}
                                  alt={`Product photo ${i + 1}`}
                                  className="w-full h-full object-contain pointer-events-none"
                                />
                              </div>

                              {/* Card Action Controls */}
                              <div className="mt-2 pt-1.5 border-t border-gray-100 flex items-center justify-between gap-1 text-xs">
                                <div className="flex items-center gap-1">
                                  {/* Move Left Button */}
                                  <button
                                    type="button"
                                    disabled={i === 0}
                                    onClick={() => handleMoveImage(i, 'left')}
                                    className="p-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                                    title="Move earlier in sequence"
                                  >
                                    <ArrowLeft className="w-3 h-3" />
                                  </button>
                                  {/* Move Right Button */}
                                  <button
                                    type="button"
                                    disabled={i === form.images.length - 1}
                                    onClick={() => handleMoveImage(i, 'right')}
                                    className="p-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                                    title="Move later in sequence"
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                </div>

                                <div className="flex items-center gap-1">
                                  {/* Inline Image Replacement */}
                                  <label
                                    className="cursor-pointer p-1 rounded bg-gray-100 hover:bg-orange-50 hover:text-[#FF6A00] text-gray-700 transition-colors flex items-center gap-0.5 text-[10px] font-bold"
                                    title="Replace this image with a new photo"
                                  >
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => {
                                        if (e.target.files?.[0]) {
                                          handleReplaceImage(i, e.target.files[0]);
                                        }
                                        e.target.value = '';
                                      }}
                                      hidden
                                    />
                                    <RefreshCw className="w-3 h-3" />
                                    <span>Replace</span>
                                  </label>

                                  {/* Delete Image */}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteImage(i)}
                                    className="p-1 rounded bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                                    title="Delete image"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION 5: Description */}
              {activeFormSection === 5 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 5: Descriptions</h4>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Short Description (for listing cards)</label>
                    <input
                      type="text"
                      value={form.shortDescription}
                      onChange={(e) => setForm((prev) => ({ ...prev, shortDescription: e.target.value }))}
                      placeholder="e.g. 5-Star BLDC energy saver with silent operation"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Full Detailed Description</label>
                    <textarea
                      rows={4}
                      value={form.description}
                      onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="Full product overview, features, warranty guidelines..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>
                </div>
              )}

              {/* SECTION 6: Specifications */}
              {activeFormSection === 6 && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-gray-900">Section 6: Specifications</h4>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          specifications: [...prev.specifications, { key: '', value: '' }],
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-bold text-[#FF6A00] bg-orange-50 rounded-lg hover:bg-orange-100"
                    >
                      + Add Row
                    </button>
                  </div>

                  <div className="space-y-2">
                    {form.specifications.map((spec, idx) => (
                      <div key={idx} className="flex gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Specification Key (e.g. Sweep Size)"
                          value={spec.key}
                          onChange={(e) => {
                            const newSpecs = [...form.specifications];
                            newSpecs[idx].key = e.target.value;
                            setForm((prev) => ({ ...prev, specifications: newSpecs }));
                          }}
                          className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200"
                        />
                        <input
                          type="text"
                          placeholder="Value (e.g. 1200 mm)"
                          value={spec.value}
                          onChange={(e) => {
                            const newSpecs = [...form.specifications];
                            newSpecs[idx].value = e.target.value;
                            setForm((prev) => ({ ...prev, specifications: newSpecs }));
                          }}
                          className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setForm((prev) => ({
                              ...prev,
                              specifications: prev.specifications.filter((_, i) => i !== idx),
                            }));
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Warranty Term</label>
                    <input
                      type="text"
                      value={form.warranty}
                      onChange={(e) => setForm((prev) => ({ ...prev, warranty: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>

                  {/* Packaging & Logistics Specifications */}
                  <div className="pt-4 border-t border-gray-100 space-y-3 bg-orange-50/40 p-3.5 rounded-2xl border border-orange-100">
                    <h5 className="font-bold text-xs text-gray-900 flex items-center gap-1.5 text-[#FF6A00]">
                      <Truck className="w-3.5 h-3.5" />
                      <span>Shiprocket Logistics & Packaging Dimensions</span>
                    </h5>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Dead Weight (kg) *</label>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          value={form.weight}
                          onChange={(e) => setForm((prev) => ({ ...prev, weight: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                          placeholder="e.g. 0.5"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Length (cm) *</label>
                        <input
                          type="number"
                          min="1"
                          value={form.length}
                          onChange={(e) => setForm((prev) => ({ ...prev, length: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                          placeholder="e.g. 15"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Breadth (cm) *</label>
                        <input
                          type="number"
                          min="1"
                          value={form.breadth}
                          onChange={(e) => setForm((prev) => ({ ...prev, breadth: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                          placeholder="e.g. 15"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Height (cm) *</label>
                        <input
                          type="number"
                          min="1"
                          value={form.height}
                          onChange={(e) => setForm((prev) => ({ ...prev, height: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                          placeholder="e.g. 10"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Packaging Tare (kg)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={form.packagingWeight}
                          onChange={(e) => setForm((prev) => ({ ...prev, packagingWeight: parseFloat(e.target.value) || 0 }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                          placeholder="e.g. 0.05"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Shipping Eligibility</label>
                        <select
                          value={form.shippingEligibility}
                          onChange={(e) => setForm((prev) => ({ ...prev, shippingEligibility: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                        >
                          <option value="Standard">Standard Courier</option>
                          <option value="Heavy / Bulky">Heavy / Bulky Cargo</option>
                          <option value="Fragile">Fragile Handling Required</option>
                          <option value="Express Available">Express Available</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2 pt-6">
                        <label className="flex items-center gap-2 cursor-pointer font-bold text-gray-700">
                          <input
                            type="checkbox"
                            checked={form.isFragile}
                            onChange={(e) => setForm((prev) => ({ ...prev, isFragile: e.target.checked }))}
                            className="w-4 h-4 rounded text-[#FF6A00] focus:ring-[#FF6A00]"
                          />
                          <span>Fragile Item (Glass/Ceramic/Delicate)</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Special Handling Notes</label>
                      <input
                        type="text"
                        value={form.specialHandlingNotes}
                        onChange={(e) => setForm((prev) => ({ ...prev, specialHandlingNotes: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                        placeholder="e.g. Handle with care, this side up, do not stack over 3 units"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 7: Amazon/Flipkart Color Variants */}
              {activeFormSection === 7 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <div>
                      <h4 className="font-bold text-sm text-gray-900 flex items-center gap-2">
                        <Palette className="w-4 h-4 text-[#FF6A00]" />
                        <span>Section 7: Color Variants (Amazon / Flipkart Style)</span>
                      </h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Manage swatches, variant-specific images, SKUs, and stock per color. Products without variants remain unaffected.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer bg-gray-50 hover:bg-gray-100 px-3 py-1.5 rounded-xl border border-gray-200 transition-colors">
                      <input
                        type="checkbox"
                        checked={form.enableVariants}
                        onChange={(e) => setForm((prev) => ({ ...prev, enableVariants: e.target.checked }))}
                        className="rounded text-[#FF6A00] focus:ring-[#FF6A00]"
                      />
                      <span className="font-bold text-xs text-gray-800">Enable Color Variants</span>
                    </label>
                  </div>

                  {form.enableVariants && (
                    <div className="space-y-4 pt-1">
                      {/* 1-Click Quick Color Presets */}
                      <div className="bg-[#FFF8F2] border border-[#FFE0B2] p-3 rounded-2xl">
                        <span className="text-[11px] font-bold text-gray-700 block mb-2">
                          Quick-Add Standard Indian Electrical Colors:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {COLOR_PRESETS.map((preset) => {
                            const isAdded = form.variants.some(
                              (v) => (v.colorName || v.value)?.toLowerCase() === preset.name.toLowerCase()
                            );
                            return (
                              <button
                                key={preset.name}
                                type="button"
                                disabled={isAdded}
                                onClick={() => {
                                  const shortCode = preset.name.split(' ').map((n) => n[0]).join('').toUpperCase();
                                  setForm((prev) => ({
                                    ...prev,
                                    variants: [
                                      ...prev.variants,
                                      {
                                        id: `v-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                                        name: 'Color',
                                        value: preset.name,
                                        colorName: preset.name,
                                        colorCode: preset.code,
                                        priceDelta: preset.delta,
                                        sku: `${prev.sku || 'PROD'}-${shortCode}`,
                                        stock: Number(prev.stock) || 10,
                                        isDefault: prev.variants.length === 0,
                                        image: prev.mainImage || '',
                                        images: prev.mainImage ? [prev.mainImage] : [],
                                      },
                                    ],
                                  }));
                                }}
                                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition-all ${
                                  isAdded
                                    ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60'
                                    : 'bg-white hover:bg-orange-50 text-gray-800 border-gray-300 hover:border-[#FF6A00] shadow-2xs'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full border border-gray-300 shadow-2xs shrink-0"
                                  style={{ backgroundColor: preset.code }}
                                />
                                <span>{preset.name}</span>
                                {preset.delta > 0 && (
                                  <span className="text-[10px] text-gray-500 font-mono">+₹{preset.delta}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              variants: [
                                ...prev.variants,
                                {
                                  id: `v-${Date.now()}`,
                                  name: 'Color',
                                  value: 'Custom Color',
                                  colorName: 'Custom Color',
                                  colorCode: '#FF6A00',
                                  priceDelta: 0,
                                  sku: `${prev.sku || 'PROD'}-CLR`,
                                  stock: Number(prev.stock) || 10,
                                  isDefault: prev.variants.length === 0,
                                  image: prev.mainImage || '',
                                  images: prev.mainImage ? [prev.mainImage] : [],
                                },
                              ],
                            }))
                          }
                          className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-[#171717] hover:bg-black flex items-center gap-1.5 shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Add Custom Color Variant</span>
                        </button>
                        <span className="text-xs text-gray-500 font-medium">
                          {form.variants.length} variant{form.variants.length === 1 ? '' : 's'} configured
                        </span>
                      </div>

                      {/* Variant Cards List */}
                      <div className="space-y-3">
                        {form.variants.map((vr, vIdx) => (
                          <div
                            key={vr.id}
                            className={`p-3.5 rounded-2xl border transition-all ${
                              vr.isDefault
                                ? 'bg-[#FFFDF9] border-[#FF8A00] shadow-xs'
                                : 'bg-gray-50/80 border-gray-200'
                            }`}
                          >
                            {/* Row 1: Swatch, Color Name, Default Badge, and Delete */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-200/80">
                              <div className="flex items-center gap-2.5">
                                {/* Visual Swatch Preview & Color Picker */}
                                <div className="relative group">
                                  <input
                                    type="color"
                                    value={vr.colorCode || '#4A2E18'}
                                    onChange={(e) => {
                                      const newV = [...form.variants];
                                      newV[vIdx].colorCode = e.target.value;
                                      setForm((prev) => ({ ...prev, variants: newV }));
                                    }}
                                    className="opacity-0 absolute inset-0 w-8 h-8 cursor-pointer z-10"
                                    title="Click to pick swatch color"
                                  />
                                  <div
                                    className="w-8 h-8 rounded-full border-2 border-white shadow-sm flex items-center justify-center ring-2 ring-gray-200 group-hover:ring-[#FF6A00] transition-all cursor-pointer"
                                    style={{ backgroundColor: vr.colorCode || '#4A2E18' }}
                                  >
                                    <Palette className="w-3 h-3 text-white mix-blend-difference opacity-70" />
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="Color Name (e.g. Matt Brown)"
                                    value={vr.colorName || vr.value || ''}
                                    onChange={(e) => {
                                      const newV = [...form.variants];
                                      newV[vIdx].colorName = e.target.value;
                                      newV[vIdx].value = e.target.value;
                                      setForm((prev) => ({ ...prev, variants: newV }));
                                    }}
                                    className="font-bold text-xs text-gray-900 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white w-44"
                                  />
                                  <input
                                    type="text"
                                    placeholder="#Hex"
                                    value={vr.colorCode || ''}
                                    onChange={(e) => {
                                      const newV = [...form.variants];
                                      newV[vIdx].colorCode = e.target.value;
                                      setForm((prev) => ({ ...prev, variants: newV }));
                                    }}
                                    className="font-mono text-xs text-gray-600 px-2 py-1.5 rounded-lg border border-gray-300 bg-white w-24"
                                  />
                                </div>
                              </div>

                              <div className="flex items-center gap-3">
                                <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-gray-700">
                                  <input
                                    type="radio"
                                    name="defaultColorVariant"
                                    checked={Boolean(vr.isDefault)}
                                    onChange={() => {
                                      const newV = form.variants.map((v, i) => ({
                                        ...v,
                                        isDefault: i === vIdx,
                                      }));
                                      setForm((prev) => ({ ...prev, variants: newV }));
                                    }}
                                    className="text-[#FF6A00] focus:ring-[#FF6A00]"
                                  />
                                  <span className={vr.isDefault ? 'text-[#FF6A00] font-bold' : ''}>
                                    {vr.isDefault ? 'Default Color' : 'Set as Default'}
                                  </span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setForm((prev) => ({
                                      ...prev,
                                      variants: prev.variants.filter((_, i) => i !== vIdx),
                                    }));
                                  }}
                                  className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Delete Variant"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Row 2: SKU, Stock, Price Delta (+/-) */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 text-xs">
                              <div>
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                  Variant SKU
                                </label>
                                <input
                                  type="text"
                                  placeholder="e.g. ORI-AERO-MB"
                                  value={vr.sku || ''}
                                  onChange={(e) => {
                                    const newV = [...form.variants];
                                    newV[vIdx].sku = e.target.value;
                                    setForm((prev) => ({ ...prev, variants: newV }));
                                  }}
                                  className="w-full font-mono px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                  Stock (Units)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  placeholder="Stock"
                                  value={vr.stock !== undefined ? vr.stock : form.stock}
                                  onChange={(e) => {
                                    const newV = [...form.variants];
                                    newV[vIdx].stock = Number(e.target.value);
                                    setForm((prev) => ({ ...prev, variants: newV }));
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                                  Price Delta (+/- ₹)
                                </label>
                                <input
                                  type="number"
                                  placeholder="0"
                                  value={vr.priceDelta || 0}
                                  onChange={(e) => {
                                    const newV = [...form.variants];
                                    newV[vIdx].priceDelta = Number(e.target.value);
                                    setForm((prev) => ({ ...prev, variants: newV }));
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                                />
                              </div>
                            </div>

                            {/* Row 3: Color-Specific Image Upload & URL */}
                            <div className="pt-2.5 flex flex-col sm:flex-row sm:items-center gap-3">
                              <div className="w-12 h-12 rounded-xl border border-gray-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                                <img
                                  src={vr.image || form.mainImage || '/assets/images/hero_fan_bldc_1790620359971.jpg'}
                                  alt=""
                                  className="w-full h-full object-contain"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).src = '/assets/images/hero_fan_bldc_1790620359971.jpg';
                                  }}
                                />
                              </div>

                              <div className="flex-1 flex items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Color Variant Image URL (or upload below)"
                                  value={vr.image || ''}
                                  onChange={(e) => {
                                    const newV = [...form.variants];
                                    newV[vIdx].image = e.target.value;
                                    newV[vIdx].images = [e.target.value];
                                    setForm((prev) => ({ ...prev, variants: newV }));
                                  }}
                                  className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                                />

                                <label className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-100 border border-gray-300 flex items-center gap-1.5 shrink-0 transition-colors">
                                  <Upload className="w-3.5 h-3.5 text-[#FF6A00]" />
                                  <span>Upload Image</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleVariantImageUpload(file, vIdx);
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SECTION 8: SEO */}
              {activeFormSection === 8 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 8: Search Engine Optimization</h4>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Slug (URL)</label>
                    <input
                      type="text"
                      value={form.slug}
                      onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                      placeholder="e.g. orient-aeroquiet-bldc-fan"
                      className="w-full font-mono px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">SEO Title</label>
                    <input
                      type="text"
                      value={form.seoTitle}
                      onChange={(e) => setForm((prev) => ({ ...prev, seoTitle: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">SEO Description</label>
                    <textarea
                      rows={2}
                      value={form.seoDescription}
                      onChange={(e) => setForm((prev) => ({ ...prev, seoDescription: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200"
                    />
                  </div>
                </div>
              )}

              {/* SECTION 9: Status */}
              {activeFormSection === 9 && (
                <div className="space-y-3.5">
                  <h4 className="font-bold text-sm text-gray-900">Section 9: Product Visibility & Status</h4>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Status</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as any }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                    >
                      <option value="active">Active (Visible on Customer Store)</option>
                      <option value="draft">Draft (Hidden in Catalog)</option>
                      <option value="out_of_stock">Out of Stock</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Modal Footer Controls */}
              <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {activeFormSection > 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveFormSection((prev) => prev - 1)}
                      className="px-3.5 py-1.5 rounded-xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-50"
                    >
                      ← Back
                    </button>
                  )}
                  {activeFormSection < 9 && (
                    <button
                      type="button"
                      onClick={() => setActiveFormSection((prev) => prev + 1)}
                      className="px-3.5 py-1.5 rounded-xl bg-gray-100 text-gray-800 font-bold hover:bg-gray-200"
                    >
                      Next →
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl text-white font-bold bg-atharvay-gradient shadow-xs hover:shadow"
                  >
                    {editingProduct ? 'Save Changes' : 'Create Product'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Quick View Modal */}
      {viewingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <span className="text-xs font-mono font-bold text-gray-400">{viewingProduct.sku}</span>
              <button onClick={() => setViewingProduct(null)} className="p-1 text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <img
                src={viewingProduct.mainImage || (viewingProduct.images && viewingProduct.images[0]) || '/assets/images/hero_fan_bldc_1790620359971.jpg'}
                alt={viewingProduct.name}
                className="w-20 h-20 object-contain rounded-2xl border p-1 bg-white shrink-0"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/assets/images/hero_fan_bldc_1790620359971.jpg';
                }}
              />
              <div>
                <span className="text-[10px] uppercase font-bold text-[#FF6A00] bg-orange-50 px-2 py-0.5 rounded">
                  {viewingProduct.brand}
                </span>
                <h3 className="font-bold text-base text-gray-900 mt-1">{viewingProduct.name}</h3>
                <p className="text-xs font-bold text-gray-900 mt-1">
                  ₹{viewingProduct.sellingPrice.toLocaleString('en-IN')}{' '}
                  <span className="text-gray-400 line-through text-[11px]">
                    ₹{viewingProduct.mrp.toLocaleString('en-IN')}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2 text-xs bg-gray-50 p-4 rounded-2xl border border-gray-200">
              <p>
                <strong>Category:</strong> {viewingProduct.categoryName || viewingProduct.categoryId}
              </p>
              <p>
                <strong>Subcategory:</strong> {viewingProduct.subcategory}
              </p>
              <p>
                <strong>Stock:</strong> {viewingProduct.stock} units
              </p>
              <p>
                <strong>Status:</strong> {viewingProduct.status}
              </p>
              <p>
                <strong>Warranty:</strong> {viewingProduct.warranty}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
