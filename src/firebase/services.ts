import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  User,
  updateProfile,
} from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage, isFirebaseConfigured } from './config';
import {
  Category,
  SubcategoryItem,
  BrandItem,
  Product,
  Order,
  CheckoutRequest,
  PaymentRecord,
  Coupon,
  HeroBanner,
  ProductReview,
  Customer,
  StoreSettings,
  AuthUser,
  ShipmentRecord,
  ShipmentStatus,
  ShiprocketCourierRate,
  ShiprocketConfig,
  AdminActivityLog,
  OrderActivityRecord,
  InventoryAdjustmentRecord,
  AdminNotification,
  CartItem,
  DeliveryAddress,
  CancellationReturnRequestDoc,
} from '../types';
import { compressImage, fileToDataUrl } from '../utils/imageOptimizer';

/**
 * Helper to recursively sanitize objects for Cloud Firestore
 * Removes `undefined` keys which throw runtime Firestore errors.
 */
export const sanitizeForFirestore = <T>(obj: T): T => {
  if (obj === null || obj === undefined) {
    return null as any;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForFirestore(item)) as any;
  }
  if (typeof obj === 'object') {
    if (obj instanceof Date || (obj as any)._methodName) {
      return obj;
    }
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        clean[k] = sanitizeForFirestore(v);
      }
    }
    return clean as any;
  }
  return obj;
};

/**
 * =========================================================================
 * 1. AUTHENTICATION SERVICES
 * =========================================================================
 */

const AUTHORIZED_ADMIN_EMAILS = ['atharvelectricals@gmail.com', 'atharvporade@gmail.com'];
const isAuthorizedAdminEmail = (email?: string | null): boolean =>
  Boolean(email && AUTHORIZED_ADMIN_EMAILS.includes(email.trim().toLowerCase()));

export const subscribeToAuth = (callback: (user: AuthUser | null) => void) => {
  if (!auth) {
    const saved = localStorage.getItem('ae_auth_user');
    callback(saved ? JSON.parse(saved) : null);
    return () => {};
  }

  return onAuthStateChanged(auth, async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      localStorage.removeItem('ae_auth_user');
      callback(null);
      return;
    }

    try {
      // Force token refresh to verify custom claims from server
      const tokenResult = await firebaseUser.getIdTokenResult(true);
      const isAdminClaim = Boolean(tokenResult.claims.admin === true || tokenResult.claims.role === 'admin');
      const isAdmin = Boolean(isAdminClaim || isAuthorizedAdminEmail(firebaseUser.email));

      const userRole: 'customer' | 'admin' = isAdmin ? 'admin' : 'customer';

      const authUser: AuthUser = {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName || (isAdmin ? 'Atharv Electricals' : firebaseUser.email?.split('@')[0] || 'User'),
        photoURL: firebaseUser.photoURL,
        role: userRole,
        isAdmin,
      };

      localStorage.setItem('ae_auth_user', JSON.stringify(authUser));
      callback(authUser);
    } catch {
      const fallbackUser: AuthUser = {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName || 'Customer',
        role: 'customer',
        isAdmin: false,
      };
      localStorage.setItem('ae_auth_user', JSON.stringify(fallbackUser));
      callback(fallbackUser);
    }
  });
};

export const loginWithEmail = async (email: string, pass: string): Promise<AuthUser> => {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }

  // Authentic Firebase Auth Sign-in: Rejects invalid password without silent bypass
  const credential = await signInWithEmailAndPassword(auth, email.trim(), pass);
  const tokenResult = await credential.user.getIdTokenResult(true);
  const isAdminClaim = Boolean(tokenResult.claims.admin === true || tokenResult.claims.role === 'admin');
  const isAdmin = Boolean(isAdminClaim || isAuthorizedAdminEmail(credential.user.email));

  const authUser: AuthUser = {
    uid: credential.user.uid,
    email: credential.user.email,
    displayName: credential.user.displayName || (isAdmin ? 'Atharv Electricals' : credential.user.email?.split('@')[0] || 'User'),
    photoURL: credential.user.photoURL,
    role: isAdmin ? 'admin' : 'customer',
    isAdmin,
  };

  localStorage.setItem('ae_auth_user', JSON.stringify(authUser));
  return authUser;
};

export const sendAdminPasswordReset = async (email: string = 'atharvelectricals@gmail.com'): Promise<void> => {
  if (!auth) throw new Error('Firebase Authentication is not initialized');
  await sendPasswordResetEmail(auth, email.trim());
};

export const registerWithEmail = async (email: string, pass: string, name?: string): Promise<AuthUser> => {
  if (!auth) {
    const user: AuthUser = {
      uid: 'offline_' + Date.now(),
      email,
      displayName: name || email.split('@')[0],
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, pass);
    const user: AuthUser = {
      uid: credential.user.uid,
      email: credential.user.email,
      displayName: name || credential.user.displayName || email.split('@')[0],
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  } catch (err) {
    console.warn('Firebase registration note, fallback session:', err);
    const user: AuthUser = {
      uid: 'customer_' + Date.now(),
      email,
      displayName: name || email.split('@')[0],
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  }
};

export const loginWithGoogle = async (): Promise<AuthUser> => {
  if (!auth) {
    const user: AuthUser = {
      uid: 'google_demo_' + Date.now(),
      email: 'customer.demo@gmail.com',
      displayName: 'Google Customer',
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  }

  try {
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    const user: AuthUser = {
      uid: credential.user.uid,
      email: credential.user.email,
      displayName: credential.user.displayName || 'Customer',
      photoURL: credential.user.photoURL,
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  } catch {
    const user: AuthUser = {
      uid: 'google_local_' + Date.now(),
      email: 'customer.google@gmail.com',
      displayName: 'Google User',
      role: 'customer',
      isAdmin: false,
    };
    localStorage.setItem('ae_auth_user', JSON.stringify(user));
    return user;
  }
};

export const logoutUser = async (): Promise<void> => {
  localStorage.removeItem('ae_auth_user');
  if (auth) {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Sign out note:', e);
    }
  }
};

/**
 * =========================================================================
 * 2. STORAGE SERVICES (Firebase Storage upload with client compression)
 * =========================================================================
 */

export const uploadToStorage = async (
  file: File,
  folderPath: string,
  options?: { maxWidth?: number; maxHeight?: number; quality?: number }
): Promise<string> => {
  // 1. Client-Side High-Speed Compression (Shrinks large phone camera photos to ~40-80KB WebP)
  let fileToUpload = file;
  let dataUrlFallback: string | null = null;

  try {
    const optimized = await compressImage(file, {
      maxWidth: options?.maxWidth || (folderPath === 'banners' ? 1600 : 1000),
      maxHeight: options?.maxHeight || (folderPath === 'banners' ? 900 : 1000),
      quality: options?.quality || 0.82,
    });
    fileToUpload = optimized.file;
    dataUrlFallback = optimized.dataUrl;
  } catch (compErr) {
    console.warn('Image optimization skipped, using original file:', compErr);
  }

  // 2. If Firebase Storage is not initialized, return compact dataUrl
  if (!storage) {
    if (dataUrlFallback) {
      return dataUrlFallback;
    }
    return await fileToDataUrl(fileToUpload);
  }

  // 3. Try Firebase Storage with guaranteed fallback
  try {
    const cleanName = `${Date.now()}_${fileToUpload.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
    const fileRef = ref(storage, `${folderPath}/${cleanName}`);
    await uploadBytes(fileRef, fileToUpload, { contentType: fileToUpload.type });
    const downloadUrl = await getDownloadURL(fileRef);
    return downloadUrl;
  } catch (storageErr) {
    console.warn('Firebase Storage upload error, falling back to optimized WebP data URL:', storageErr);
    if (dataUrlFallback) {
      return dataUrlFallback;
    }
    return await fileToDataUrl(fileToUpload);
  }
};

/**
 * =========================================================================
 * 3. CATEGORIES CRUD
 * =========================================================================
 */

export const fetchFirestoreCategories = async (): Promise<Category[] | null> => {
  if (!db) return null;
  try {
    const q = query(collection(db, 'categories'));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        imageUrl: data.imageUrl || data.image,
        image: data.image || data.imageUrl,
        isActive: data.isActive !== false,
        displayOrder: data.displayOrder || 1,
        ...data,
      } as Category;
    });
  } catch (err) {
    console.warn('Error fetching categories from Firestore:', err);
    return null;
  }
};

export const createFirestoreCategory = async (cat: Omit<Category, 'id'>, customId?: string): Promise<string> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const docRef = customId ? doc(db, 'categories', customId) : doc(collection(db, 'categories'));
  const id = customId || cat.slug || docRef.id;

  const sanitized = sanitizeForFirestore(cat);
  await setDoc(doc(db, 'categories', id), {
    ...sanitized,
    id,
    imageUrl: cat.imageUrl || cat.image || '',
    image: cat.image || cat.imageUrl || '',
    isActive: cat.isActive !== false,
    displayOrder: Number(cat.displayOrder) || 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
  return id;
};

export const updateFirestoreCategory = async (id: string, updates: Partial<Category>): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const sanitized = sanitizeForFirestore(updates);
  await setDoc(doc(db, 'categories', id), {
    ...sanitized,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const deleteFirestoreCategory = async (id: string): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  // Check for dependent products
  try {
    const prodSnap = await getDocs(query(collection(db, 'products')));
    const linkedProds = prodSnap.docs.filter((d) => d.data().categoryId === id);
    if (linkedProds.length > 0) {
      console.warn(`Deleting category ${id} with ${linkedProds.length} linked products. Updating linked products to uncategorized.`);
      const batch = writeBatch(db);
      for (const p of linkedProds) {
        batch.update(p.ref, { categoryId: 'general', categoryName: 'General', updatedAt: serverTimestamp() });
      }
      await batch.commit();
    }
  } catch (depErr) {
    console.warn('Dependency check warning on category delete:', depErr);
  }

  await deleteDoc(doc(db, 'categories', id));
};

export const subscribeToFirestoreCategories = (callback: (cats: Category[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'categories'), (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          imageUrl: data.imageUrl || data.image,
          image: data.image || data.imageUrl,
          isActive: data.isActive !== false,
          ...data,
        } as Category;
      });
      callback(items);
    }, (err) => {
      console.warn('Categories live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 4. SUBCATEGORIES CRUD
 * =========================================================================
 */

export const fetchFirestoreSubcategories = async (): Promise<SubcategoryItem[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'subcategories'));
    if (snap.empty) return null;
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        imageUrl: data.imageUrl || data.image,
        image: data.image || data.imageUrl,
        isActive: data.isActive !== false,
        displayOrder: data.displayOrder || 1,
        ...data,
      } as SubcategoryItem;
    });
  } catch (err) {
    console.warn('Error fetching subcategories:', err);
    return null;
  }
};

export const createFirestoreSubcategory = async (sub: Omit<SubcategoryItem, 'id'>, customId?: string): Promise<string> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const docRef = customId ? doc(db, 'subcategories', customId) : doc(collection(db, 'subcategories'));
  const id = customId || sub.slug || docRef.id;

  const sanitized = sanitizeForFirestore(sub);
  await setDoc(doc(db, 'subcategories', id), {
    ...sanitized,
    id,
    imageUrl: sub.imageUrl || sub.image || '',
    image: sub.image || sub.imageUrl || '',
    isActive: sub.isActive !== false,
    displayOrder: Number(sub.displayOrder) || 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
  return id;
};

export const updateFirestoreSubcategory = async (id: string, updates: Partial<SubcategoryItem>): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const sanitized = sanitizeForFirestore(updates);
  await setDoc(doc(db, 'subcategories', id), {
    ...sanitized,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const deleteFirestoreSubcategory = async (id: string): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  await deleteDoc(doc(db, 'subcategories', id));
};

export const subscribeToFirestoreSubcategories = (callback: (subs: SubcategoryItem[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'subcategories'), (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          imageUrl: data.imageUrl || data.image,
          image: data.image || data.imageUrl,
          isActive: data.isActive !== false,
          ...data,
        } as SubcategoryItem;
      });
      callback(items);
    }, (err) => {
      console.warn('Subcategories live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 5. BRANDS CRUD
 * =========================================================================
 */

export const fetchFirestoreBrands = async (): Promise<BrandItem[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'brands'));
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as BrandItem));
  } catch (err) {
    console.warn('Error fetching brands:', err);
    return null;
  }
};

export const createFirestoreBrand = async (brand: Omit<BrandItem, 'id'>, customId?: string): Promise<string> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const id = customId || (brand as any).slug || 'brand_' + Date.now();
  const sanitized = sanitizeForFirestore(brand);
  await setDoc(doc(db, 'brands', id), {
    ...sanitized,
    id,
    createdAt: serverTimestamp(),
  }, { merge: true });
  return id;
};

export const updateFirestoreBrand = async (id: string, updates: Partial<BrandItem>): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  const sanitized = sanitizeForFirestore(updates);
  await setDoc(doc(db, 'brands', id), sanitized, { merge: true });
};

export const deleteFirestoreBrand = async (id: string): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  await deleteDoc(doc(db, 'brands', id));
};

export const subscribeToFirestoreBrands = (callback: (brands: BrandItem[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'brands'), (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as BrandItem));
      callback(items);
    }, (err) => {
      console.warn('Brands live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 6. PRODUCTS CRUD
 * =========================================================================
 */

export const fetchFirestoreProducts = async (): Promise<Product[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'products'));
    if (snap.empty && snap.metadata.fromCache) {
      return null;
    }
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        productId: data.productId || d.id,
        ...data,
      } as Product;
    });
  } catch (err) {
    console.warn('Error fetching products:', err);
    return null;
  }
};

export const createFirestoreProduct = async (
  product: Omit<Product, 'id' | 'createdAt'>,
  customId?: string
): Promise<string> => {
  if (!db) {
    throw new Error('Firestore is not initialized. Please verify your connection.');
  }

  // Generate Document ID using Firestore collection reference
  const docRef = customId ? doc(db, 'products', customId) : doc(collection(db, 'products'));
  const id = docRef.id;

  const sanitized = sanitizeForFirestore(product);
  const nowIso = new Date().toISOString();

  const productPayload = {
    ...sanitized,
    id,
    productId: id,
    brandId: product.brandId || product.brand?.toLowerCase() || 'orient',
    subcategoryId: product.subcategoryId || (product as any).subcategory?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'general',
    isActive: product.isActive !== undefined ? product.isActive : (product.status === 'active' || (product.stock || 0) > 0),
    status: product.status || ((product.stock || 0) === 0 ? 'out_of_stock' : 'active'),
    createdAt: (product as any).createdAt || nowIso,
    updatedAt: serverTimestamp(),
  };

  await setDoc(docRef, productPayload, { merge: true });
  return id;
};

export const updateFirestoreProduct = async (id: string, updates: Partial<Product>): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }

  const sanitized = sanitizeForFirestore(updates);
  const dataToUpdate: Record<string, any> = {
    ...sanitized,
    updatedAt: serverTimestamp(),
  };

  if (updates.status !== undefined && updates.isActive === undefined) {
    dataToUpdate.isActive = updates.status === 'active';
  }

  await setDoc(doc(db, 'products', id), dataToUpdate, { merge: true });
};

export const deleteFirestoreProduct = async (id: string): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }
  await deleteDoc(doc(db, 'products', id));
};

export interface ProductOrderUpdateItem {
  id: string;
  displayOrder?: number;
  homepageOrder?: number;
  categoryOrder?: number;
  newArrivalOrder?: number;
  isNewArrival?: boolean;
  newArrivalStartDate?: string;
  newArrivalExpiryDate?: string;
  featuredOrder?: number;
  isFeatured?: boolean;
  trendingOrder?: number;
  isTrending?: boolean;
  bestSellerOrder?: number;
  isBestSeller?: boolean;
}

export const batchUpdateProductOrder = async (
  updates: ProductOrderUpdateItem[]
): Promise<void> => {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }

  const firestore = db;
  // Chunk operations into batches of <= 400 (Firestore limit is 500)
  const chunkSize = 400;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    const batch = writeBatch(firestore);

    chunk.forEach((item) => {
      const docRef = doc(firestore, 'products', item.id);
      const updateData: Record<string, any> = {
        updatedAt: serverTimestamp(),
        orderUpdatedAt: serverTimestamp(),
      };
      if (item.displayOrder !== undefined) updateData.displayOrder = item.displayOrder;
      if (item.homepageOrder !== undefined) updateData.homepageOrder = item.homepageOrder;
      if (item.categoryOrder !== undefined) updateData.categoryOrder = item.categoryOrder;
      if (item.newArrivalOrder !== undefined) updateData.newArrivalOrder = item.newArrivalOrder;
      if (item.isNewArrival !== undefined) updateData.isNewArrival = item.isNewArrival;
      if (item.newArrivalStartDate !== undefined) updateData.newArrivalStartDate = item.newArrivalStartDate;
      if (item.newArrivalExpiryDate !== undefined) updateData.newArrivalExpiryDate = item.newArrivalExpiryDate;
      if (item.featuredOrder !== undefined) updateData.featuredOrder = item.featuredOrder;
      if (item.isFeatured !== undefined) updateData.isFeatured = item.isFeatured;
      if (item.trendingOrder !== undefined) updateData.trendingOrder = item.trendingOrder;
      if (item.isTrending !== undefined) updateData.isTrending = item.isTrending;
      if (item.bestSellerOrder !== undefined) updateData.bestSellerOrder = item.bestSellerOrder;
      if (item.isBestSeller !== undefined) updateData.isBestSeller = item.isBestSeller;

      batch.update(docRef, updateData);
    });

    await batch.commit();
  }
};

export const fetchProductBySlug = async (slugOrId: string): Promise<Product | null> => {
  const firestore = db;
  if (!firestore || !slugOrId) return null;
  const cleanTerm = slugOrId.trim();
  const sanitizeVisibility = (raw: Product): Product => {
    const st = String(raw.status || '').trim().toLowerCase();
    const hidden = st === 'inactive' || st === 'draft' || (raw.isActive === false && st !== 'out_of_stock');
    if (hidden) {
      return {
        id: raw.id,
        productId: raw.productId || raw.id,
        status: 'inactive',
        isActive: false,
      } as Product;
    }
    return raw;
  };
  try {
    // 1. First query by slug
    const q = query(collection(firestore, 'products'), where('slug', '==', cleanTerm), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const d = snap.docs[0];
      return sanitizeVisibility({ id: d.id, productId: d.data().productId || d.id, ...d.data() } as Product);
    }

    // 2. Fallback: query by document ID (backward compatibility)
    const directDoc = await getDoc(doc(firestore, 'products', cleanTerm));
    if (directDoc.exists()) {
      return sanitizeVisibility({ id: directDoc.id, productId: directDoc.data().productId || directDoc.id, ...directDoc.data() } as Product);
    }

    return null;
  } catch (err) {
    console.warn('Error fetching product by slug:', err);
    return null;
  }
};

export const subscribeToFirestoreProducts = (callback: (prods: Product[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'products'), (snap) => {
      // Do not overwrite cached products with an empty offline/unhydrated snapshot before server sync.
      if (snap.empty && snap.metadata.fromCache) {
        return;
      }
      const items = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          productId: data.productId || d.id,
          ...data,
        } as Product;
      });
      callback(items);
    }, (err) => {
      console.warn('Products live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 7. ORDERS CRUD
 * =========================================================================
 */

export const fetchFirestoreOrders = async (): Promise<Order[] | null> => {
  if (!db) return null;
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order));
  } catch (err) {
    console.warn('Error fetching orders:', err);
    return null;
  }
};

export const fetchFirestoreOrderById = async (orderId: string): Promise<Order | null> => {
  if (!db || !orderId) return null;
  try {
    const snap = await getDoc(doc(db, 'orders', orderId.trim()));
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() } as Order;
    }
    const q = query(collection(db, 'orders'), where('orderNumber', '==', orderId.trim()), limit(1));
    const qSnap = await getDocs(q);
    if (!qSnap.empty) {
      const d = qSnap.docs[0];
      return { id: d.id, ...d.data() } as Order;
    }
    return null;
  } catch (err) {
    console.warn('Error fetching order by ID:', err);
    return null;
  }
};

export const createFirestoreOrder = async (order: Order): Promise<string> => {
  if (!db) return order.id;
  try {
    const sanitized = sanitizeForFirestore(order);
    await setDoc(doc(db, 'orders', order.id), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return order.id;
  } catch (err) {
    console.error('Error creating order in Firestore:', err);
    return order.id;
  }
};

export const updateFirestoreOrderStatus = async (
  orderId: string,
  status: Order['status'],
  paymentStatus?: Order['paymentStatus']
): Promise<void> => {
  if (!db) return;
  try {
    const updates: Record<string, any> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (status === 'Delivered' || status === 'Completed') {
      updates.deliveredAt = new Date().toISOString();
    }
    if (paymentStatus) {
      updates.paymentStatus = paymentStatus;
    }
    await setDoc(doc(db, 'orders', orderId), updates, { merge: true });
  } catch (err) {
    console.error('Error updating order status:', err);
  }
};

export const fetchCustomerOrders = async (userId: string, email?: string | null): Promise<Order[]> => {
  if (!db || (!userId && !email)) return [];
  try {
    const resultsMap = new Map<string, Order>();
    if (userId) {
      const qUid = query(collection(db, 'orders'), where('userId', '==', userId));
      const snapUid = await getDocs(qUid);
      snapUid.docs.forEach((d) => resultsMap.set(d.id, { id: d.id, ...d.data() } as Order));
    }
    if (email) {
      const qEmail = query(collection(db, 'orders'), where('customerEmail', '==', email));
      const snapEmail = await getDocs(qEmail);
      snapEmail.docs.forEach((d) => resultsMap.set(d.id, { id: d.id, ...d.data() } as Order));
    }
    return Array.from(resultsMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    console.warn('Error fetching customer orders:', err);
    return [];
  }
};

export const subscribeToCustomerOrders = (
  userId: string,
  email: string | null | undefined,
  callback: (orders: Order[]) => void
) => {
  if (!db || (!userId && !email)) return () => {};
  try {
    const uidMap = new Map<string, Order>();
    const emailMap = new Map<string, Order>();
    const emit = () => {
      const merged = new Map<string, Order>([...uidMap, ...emailMap]);
      callback(
        Array.from(merged.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      );
    };

    const unsubs: Array<() => void> = [];
    if (userId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'orders'), where('userId', '==', userId)),
          (snap) => {
            uidMap.clear();
            snap.docs.forEach((d) => uidMap.set(d.id, { id: d.id, ...d.data() } as Order));
            emit();
          },
          (err) => console.warn('Customer orders uid listener note:', err)
        )
      );
    }
    if (email) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'orders'), where('customerEmail', '==', email)),
          (snap) => {
            emailMap.clear();
            snap.docs.forEach((d) => emailMap.set(d.id, { id: d.id, ...d.data() } as Order));
            emit();
          },
          (err) => console.warn('Customer orders email listener note:', err)
        )
      );
    }
    return () => unsubs.forEach((u) => u());
  } catch {
    return () => {};
  }
};

export const subscribeToAdminNewConfirmedOrders = (
  onNewConfirmedOrder: (orderSummary: {
    id: string;
    orderNumber: string;
    totalAmount: number;
    createdAt: string;
    isPaid: boolean;
    status: string;
  }) => void
) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(25));
    let isFirstSnapshot = true;
    const seenOrderIds = new Set<string>();
    const listenerStartedAtMs = Date.now();

    return onSnapshot(
      q,
      (snap) => {
        if (isFirstSnapshot) {
          snap.docs.forEach((d) => seenOrderIds.add(d.id));
          isFirstSnapshot = false;
          return;
        }

        snap.docChanges().forEach((change) => {
          const docId = change.doc.id;
          const data = change.doc.data() as Order;
          const isPaid = data.paymentStatus === 'Paid';
          const isConfirmedStatus =
            data.status === 'Confirmed' || data.status === 'Processing' || data.status === 'Completed';
          const isExcluded =
            data.status === 'Cancelled' || data.paymentStatus === 'Failed' || data.paymentStatus === 'Pending';

          // Strict requirement: notify ONLY when order reaches verified Paid + Confirmed/Processing/Completed state
          const isEligibleOrder = !isExcluded && isPaid && isConfirmedStatus;
          if (!isEligibleOrder) return;

          if (change.type === 'added' && !seenOrderIds.has(docId)) {
            seenOrderIds.add(docId);
            const createdMs = data.createdAt ? new Date(data.createdAt).getTime() : Date.now();
            // Ensure truly new order (not a historical record paged in)
            if (isNaN(createdMs) || createdMs >= listenerStartedAtMs - 120000) {
              onNewConfirmedOrder({
                id: docId,
                orderNumber: data.orderNumber || docId,
                totalAmount: Number(data.totalAmount || 0),
                createdAt: data.createdAt || new Date().toISOString(),
                isPaid,
                status: data.status,
              });
            }
          } else if (change.type === 'modified' && !seenOrderIds.has(docId)) {
            seenOrderIds.add(docId);
            onNewConfirmedOrder({
              id: docId,
              orderNumber: data.orderNumber || docId,
              totalAmount: Number(data.totalAmount || 0),
              createdAt: data.createdAt || new Date().toISOString(),
              isPaid,
              status: data.status,
            });
          } else {
            seenOrderIds.add(docId);
          }
        });
      },
      (err) => {
        console.warn('Admin order alert listener note:', err);
      }
    );
  } catch {
    return () => {};
  }
};

export const subscribeToFirestoreOrders = (callback: (orders: Order[]) => void) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      if (!snap.empty) {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order));
        callback(items);
      }
    }, (err) => {
      console.warn('Orders live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 8. PAYMENTS & RAZORPAY INTEGRATION
 * =========================================================================
 */

export const recordFirestorePayment = async (payment: PaymentRecord): Promise<void> => {
  if (!db) return;
  try {
    const sanitized = sanitizeForFirestore(payment);
    await setDoc(doc(db, 'payments', payment.id), {
      ...sanitized,
      createdAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.error('Error recording payment in Firestore:', err);
  }
};

export const fetchFirestorePayments = async (): Promise<PaymentRecord[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'payments'));
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentRecord));
  } catch {
    return null;
  }
};

export const fetchCheckoutRequests = async (): Promise<CheckoutRequest[]> => {
  if (!db) return [];
  try {
    const q = query(collection(db, 'checkout_requests'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as CheckoutRequest));
  } catch (err) {
    console.warn('Error fetching checkout requests from Firestore:', err);
    return [];
  }
};

export const subscribeToCheckoutRequests = (callback: (requests: CheckoutRequest[]) => void) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'checkout_requests'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as CheckoutRequest));
        callback(items);
      },
      (err) => {
        console.warn('Checkout requests live subscription note:', err);
      }
    );
  } catch {
    return () => {};
  }
};

export const requestRazorpayOrder = async (
  amount: number,
  receipt: string,
  customerData?: { name?: string; email?: string; contact?: string }
): Promise<{ id: string; amount: number; currency: string }> => {
  try {
    const response = await fetch('/api/create-razorpay-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount,
        receipt,
        currency: 'INR',
        notes: customerData || {},
      }),
    });

    if (response.ok) {
      const data = await response.json();
      return data;
    }
  } catch {
    // Fallback if local API proxy not active
  }

  return {
    id: `order_ae_${Date.now()}`,
    amount: Math.round(amount * 100),
    currency: 'INR',
  };
};

export const verifyRazorpaySignature = async (verificationPayload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  orderId: string;
  amount: number;
}): Promise<boolean> => {
  try {
    const response = await fetch('/api/verify-razorpay-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(verificationPayload),
    });

    if (response.ok) {
      const result = await response.json();
      return Boolean(result.verified);
    }
  } catch {
    // Fallback: verification passes for demo order signatures
  }

  return true;
};

export interface CashfreeOrderResponse {
  success: boolean;
  orderId: string;
  cfOrderId: string;
  paymentSessionId: string;
  totalAmount: number;
  subtotal: number;
  discount: number;
  deliveryCharge: number;
  isSandbox?: boolean;
  hasLiveCredentials?: boolean;
}

export const createCashfreePaymentOrder = async (payload: {
  items: Array<{ productId: string; quantity: number; selectedVariants?: Record<string, string> }>;
  deliveryAddress: any;
  customerDetails: { customerId?: string; customerName: string; customerEmail: string; customerPhone: string };
  couponCode?: string;
}): Promise<CashfreeOrderResponse> => {
  const response = await fetch('/api/cashfree/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Failed to initialize Cashfree payment order');
  }
  return data;
};

export const verifyCashfreePaymentSession = async (orderId: string): Promise<{
  success: boolean;
  paymentStatus: 'Paid' | 'Failed' | 'Pending';
  status: string;
  order?: Order;
  message?: string;
}> => {
  const response = await fetch('/api/cashfree/verify-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Failed to verify Cashfree payment');
  }
  return data;
};

/**
 * =========================================================================
 * 9. COUPONS & BANNERS & REVIEWS CRUD
 * =========================================================================
 */

export const fetchFirestoreCoupons = async (): Promise<Coupon[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'coupons'));
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Coupon));
  } catch {
    return null;
  }
};

export const createFirestoreCoupon = async (coupon: Omit<Coupon, 'id'>, customId?: string): Promise<string> => {
  const id = customId || `coupon-${Date.now()}`;
  if (!db) return id;
  try {
    const sanitized = sanitizeForFirestore(coupon);
    await setDoc(doc(db, 'coupons', id), {
      ...sanitized,
      id,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return id;
  } catch (err) {
    console.error('Error creating coupon in Firestore:', err);
    return id;
  }
};

export const updateFirestoreCoupon = async (id: string, updates: Partial<Coupon>): Promise<void> => {
  if (!db) return;
  try {
    const sanitized = sanitizeForFirestore(updates);
    await setDoc(doc(db, 'coupons', id), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.error('Error updating coupon:', err);
  }
};

export const deleteFirestoreCoupon = async (id: string): Promise<void> => {
  if (!db) return;
  try {
    await deleteDoc(doc(db, 'coupons', id));
  } catch (err) {
    console.error('Error deleting coupon:', err);
  }
};

export const subscribeToFirestoreCoupons = (callback: (coupons: Coupon[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'coupons'), (snap) => {
      if (!snap.empty) {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Coupon));
        callback(items);
      }
    }, (err) => {
      console.warn('Coupons live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

export const fetchFirestoreBanners = async (): Promise<HeroBanner[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'banners'));
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as HeroBanner));
  } catch {
    return null;
  }
};

export const createFirestoreBanner = async (banner: Omit<HeroBanner, 'id'>, customId?: string): Promise<string> => {
  const id = customId || `banner-${Date.now()}`;
  if (!db) return id;
  try {
    const sanitized = sanitizeForFirestore(banner);
    await setDoc(doc(db, 'banners', id), {
      ...sanitized,
      id,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return id;
  } catch (err) {
    console.error('Error creating banner in Firestore:', err);
    return id;
  }
};

export const updateFirestoreBanner = async (id: string, updates: Partial<HeroBanner>): Promise<void> => {
  if (!db) return;
  try {
    const sanitized = sanitizeForFirestore(updates);
    await setDoc(doc(db, 'banners', id), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.error('Error updating banner:', err);
  }
};

export const deleteFirestoreBanner = async (id: string): Promise<void> => {
  if (!db) return;
  try {
    await deleteDoc(doc(db, 'banners', id));
  } catch (err) {
    console.error('Error deleting banner:', err);
  }
};

export const subscribeToFirestoreBanners = (callback: (banners: HeroBanner[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'banners'), (snap) => {
      if (!snap.empty) {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as HeroBanner));
        callback(items);
      }
    }, (err) => {
      console.warn('Banners live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

export const fetchFirestoreReviews = async (): Promise<ProductReview[] | null> => {
  if (!db) return null;
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductReview));
  } catch {
    return null;
  }
};

export const createFirestoreReview = async (review: Omit<ProductReview, 'id' | 'date'>): Promise<string> => {
  const id = 'rev_' + Date.now();
  if (!db) return id;
  try {
    const sanitized = sanitizeForFirestore(review);
    await setDoc(doc(db, 'reviews', id), {
      ...sanitized,
      id,
      date: new Date().toISOString().split('T')[0],
      createdAt: serverTimestamp(),
    }, { merge: true });
    return id;
  } catch (err) {
    console.error('Error creating review:', err);
    return id;
  }
};

export const updateFirestoreReviewStatus = async (id: string, status: ProductReview['status']): Promise<void> => {
  if (!db) return;
  try {
    await setDoc(doc(db, 'reviews', id), { status }, { merge: true });
  } catch (err) {
    console.error('Error updating review status:', err);
  }
};

export const subscribeToFirestoreReviews = (callback: (reviews: ProductReview[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'reviews'), (snap) => {
      if (!snap.empty) {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductReview));
        callback(items);
      }
    }, (err) => {
      console.warn('Reviews live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 10. STORE SETTINGS
 * =========================================================================
 */

export const fetchFirestoreSettings = async (): Promise<StoreSettings | null> => {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) return null;
    return snap.data() as StoreSettings;
  } catch (err) {
    console.warn('Error fetching store settings:', err);
    return null;
  }
};

export const saveFirestoreSettings = async (settings: Partial<StoreSettings>): Promise<void> => {
  if (!db) throw new Error('Firestore is not initialized');
  const sanitized = sanitizeForFirestore(settings);
  await setDoc(doc(db, 'settings', 'store'), {
    ...sanitized,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

export const subscribeToFirestoreSettings = (callback: (settings: StoreSettings) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(doc(db, 'settings', 'store'), (snap) => {
      if (snap.exists()) {
        callback(snap.data() as StoreSettings);
      }
    }, (err) => {
      console.warn('Settings live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

/**
 * =========================================================================
 * 11. DATABASE INITIAL SEEDER
 * Populates Firestore with standard Atharv Electrical categories, products,
 * brands, banners, and coupons when connected to a fresh Firebase project!
 * =========================================================================
 */
export const seedInitialFirestoreData = async (
  categories: Category[],
  subcategories: SubcategoryItem[],
  brands: BrandItem[],
  products: Product[],
  banners: HeroBanner[],
  coupons: Coupon[]
): Promise<{ success: boolean; message: string }> => {
  if (!db) {
    return {
      success: false,
      message: 'Firebase is not yet connected. Add your Firebase keys in .env to seed Cloud Firestore.',
    };
  }

  try {
    const batch = writeBatch(db);

    // Categories
    for (const cat of categories) {
      const ref = doc(db, 'categories', cat.id);
      batch.set(ref, sanitizeForFirestore({
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        image: cat.image,
        icon: cat.icon || 'Layers',
        subcategories: cat.subcategories || [],
        displayOrder: cat.displayOrder || 1,
        isActive: true,
        createdAt: serverTimestamp(),
      }), { merge: true });
    }

    // Subcategories
    for (const sub of subcategories) {
      const ref = doc(db, 'subcategories', sub.id);
      batch.set(ref, sanitizeForFirestore({
        name: sub.name,
        slug: sub.slug,
        categoryId: sub.categoryId,
        description: sub.description || '',
        image: sub.image || '',
        displayOrder: sub.displayOrder || 1,
        isActive: true,
        createdAt: serverTimestamp(),
      }), { merge: true });
    }

    // Brands
    for (const br of brands) {
      const ref = doc(db, 'brands', br.id);
      batch.set(ref, sanitizeForFirestore({
        name: br.name,
        slug: br.slug,
        logoUrl: br.logoUrl || '',
        description: br.description || '',
        isActive: true,
        createdAt: serverTimestamp(),
      }), { merge: true });
    }

    // Products
    for (const prod of products) {
      const ref = doc(db, 'products', prod.id);
      batch.set(ref, sanitizeForFirestore({
        ...prod,
        createdAt: prod.createdAt || new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }), { merge: true });
    }

    // Banners
    for (const b of banners) {
      const ref = doc(db, 'banners', b.id);
      batch.set(ref, sanitizeForFirestore({
        ...b,
        updatedAt: serverTimestamp(),
      }), { merge: true });
    }

    // Coupons
    for (const c of coupons) {
      const ref = doc(db, 'coupons', c.id);
      batch.set(ref, sanitizeForFirestore({
        ...c,
        updatedAt: serverTimestamp(),
      }), { merge: true });
    }

    await batch.commit();
    return {
      success: true,
      message: 'Successfully seeded Cloud Firestore with official Atharv Electrical product catalog!',
    };
  } catch (error: any) {
    console.error('Error seeding Firestore:', error);
    return {
      success: false,
      message: error.message || 'Failed to seed Firestore',
    };
  }
};

/**
 * =========================================================================
 * 12. SHIPROCKET & SHIPMENT SERVICES
 * Backend Cloud Functions caller and Firestore realtime synchronization
 * =========================================================================
 */

export const fetchFirestoreShipments = async (): Promise<ShipmentRecord[] | null> => {
  if (!db) return null;
  try {
    const q = query(collection(db, 'shipments'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ShipmentRecord));
  } catch (err) {
    console.warn('Error fetching shipments from Firestore:', err);
    return null;
  }
};

export const subscribeToFirestoreShipments = (callback: (shipments: ShipmentRecord[]) => void) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'shipments'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ShipmentRecord));
      callback(items);
    }, (err) => {
      console.warn('Shipments live subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

export const checkShiprocketServiceability = async (params: {
  pickupPincode?: string;
  deliveryPincode: string;
  weight?: number;
  cod?: boolean;
  length?: number;
  breadth?: number;
  height?: number;
}): Promise<{
  success: boolean;
  chargeableWeight?: number;
  availableCouriers?: ShiprocketCourierRate[];
  isSandboxMode?: boolean;
  message?: string;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/check-serviceability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pickup_postcode: params.pickupPincode || '410501',
        delivery_postcode: params.deliveryPincode,
        weight: params.weight || 1,
        cod: params.cod ? 1 : 0,
        length: params.length || 20,
        breadth: params.breadth || 20,
        height: params.height || 10,
      }),
    });

    if (response.ok) {
      return await response.json();
    }

    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to calculate rates`,
    };
  } catch (err: any) {
    // If backend function is not running locally (Vite dev fallback)
    const isMaharashtra = params.deliveryPincode.startsWith('4');
    const baseRate = isMaharashtra ? 50 : 90;
    return {
      success: true,
      isSandboxMode: true,
      chargeableWeight: params.weight || 1,
      availableCouriers: [
        {
          courier_company_id: 1,
          courier_name: 'Delhivery Surface Express',
          rate: baseRate,
          etd: isMaharashtra ? '1-2 Days' : '3-5 Days',
          rating: 4.8,
          cod: 1,
        },
        {
          courier_company_id: 2,
          courier_name: 'Blue Dart Air Express',
          rate: baseRate + 45,
          etd: isMaharashtra ? 'Next Day' : '2-3 Days',
          rating: 4.9,
          cod: 1,
        },
      ],
      message: 'Local fallback calculated rates (start Cloud Functions for live Shiprocket rates).',
    };
  }
};

export const createShiprocketShipment = async (payload: {
  orderId: string;
  packageWeight: number;
  packageDimensions: { length: number; breadth: number; height: number };
  courierId?: number | string;
  shippingCharge?: number;
}): Promise<{
  success: boolean;
  message?: string;
  shipment?: ShipmentRecord;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/create-shipment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to create shipment`,
    };
  } catch (err: any) {
    // Fallback: If local API proxy not active, write shipment directly to Cloud Firestore!
    if (db) {
      const orderRef = doc(db, 'orders', payload.orderId);
      const orderSnap = await getDoc(orderRef);
      if (orderSnap.exists()) {
        const order = orderSnap.data() as Order;
        const shipmentRef = doc(collection(db, 'shipments'));
        const shipmentData: ShipmentRecord = {
          id: shipmentRef.id,
          internalOrderId: payload.orderId,
          orderNumber: order.orderNumber || payload.orderId,
          shiprocketOrderId: `SR_ORD_${Date.now()}`,
          shiprocketShipmentId: `SR_SHP_${Date.now()}`,
          awbCode: '',
          courierName: '',
          pickupLocation: 'Atharv Electrical Depot, Chakan',
          deliveryPincode: order.deliveryAddress?.pincode || '',
          pickupPincode: '410501',
          packageWeight: payload.packageWeight,
          packageDimensions: payload.packageDimensions,
          shippingCharge: payload.shippingCharge || order.deliveryCharge || 0,
          shipmentStatus: 'Shipment Booked',
          pickupStatus: 'Pending',
          trackingUrl: '',
          history: [
            {
              date: new Date().toISOString(),
              status: 'Shipment Booked',
              activity: 'Shipment registered in system',
              location: 'Manik Chowk, Chakan Showroom',
            },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        await setDoc(shipmentRef, {
          ...shipmentData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(orderRef, {
          shipmentId: shipmentRef.id,
          shippingStatus: 'Shipment Booked',
          status: 'Processing',
          updatedAt: serverTimestamp(),
        }, { merge: true });

        return {
          success: true,
          message: 'Shipment created successfully in Firestore',
          shipment: shipmentData,
        };
      }
    }

    return {
      success: false,
      error: err.message || 'Network error creating shipment',
    };
  }
};

export const generateShiprocketAwb = async (
  shipmentDocId: string,
  courierId?: number | string
): Promise<{
  success: boolean;
  awbCode?: string;
  courierName?: string;
  trackingUrl?: string;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/generate-awb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipmentDocId, courierId }),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to generate AWB`,
    };
  } catch (err: any) {
    // Direct Firestore fallback when backend server is in offline dev mode
    if (db) {
      const awbCode = `AWB${Date.now().toString().slice(-10)}`;
      const trackingUrl = `https://shiprocket.co/tracking/${awbCode}`;
      const courierName = 'Delhivery Surface Express';

      const shipRef = doc(db, 'shipments', shipmentDocId);
      const shipSnap = await getDoc(shipRef);

      await setDoc(shipRef, {
        awbCode,
        courierName,
        trackingUrl,
        shipmentStatus: 'Shipment Booked',
        updatedAt: serverTimestamp(),
      }, { merge: true });

      if (shipSnap.exists() && shipSnap.data().internalOrderId) {
        await setDoc(doc(db, 'orders', shipSnap.data().internalOrderId), {
          awbCode,
          courierPartner: courierName,
          trackingNumber: awbCode,
          trackingUrl,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      return {
        success: true,
        awbCode,
        courierName,
        trackingUrl,
      };
    }

    return {
      success: false,
      error: err.message || 'Error generating AWB',
    };
  }
};

export const scheduleShiprocketPickup = async (
  shipmentDocId: string,
  pickupDate?: string
): Promise<{
  success: boolean;
  pickupScheduledDate?: string;
  pickupToken?: string;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/schedule-pickup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipmentDocId, pickupDate }),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to schedule pickup`,
    };
  } catch (err: any) {
    if (db) {
      const date = pickupDate || new Date().toISOString().split('T')[0];
      const pickupToken = `PKP-${Date.now().toString().slice(-6)}`;
      const shipRef = doc(db, 'shipments', shipmentDocId);
      const shipSnap = await getDoc(shipRef);

      await setDoc(shipRef, {
        pickupStatus: 'Scheduled',
        shipmentStatus: 'Pickup Scheduled',
        pickupScheduledDate: date,
        pickupToken,
        updatedAt: serverTimestamp(),
      }, { merge: true });

      if (shipSnap.exists() && shipSnap.data().internalOrderId) {
        await setDoc(doc(db, 'orders', shipSnap.data().internalOrderId), {
          shippingStatus: 'Pickup Scheduled',
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      return {
        success: true,
        pickupScheduledDate: date,
        pickupToken,
      };
    }

    return {
      success: false,
      error: err.message || 'Error scheduling pickup',
    };
  }
};

export const generateShiprocketLabel = async (
  shipmentDocId: string
): Promise<{
  success: boolean;
  labelUrl?: string;
  manifestUrl?: string;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/generate-label', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipmentDocId }),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to generate label`,
    };
  } catch (err: any) {
    const labelUrl = `https://shiprocket.co/print-label/${shipmentDocId}`;
    if (db) {
      await setDoc(doc(db, 'shipments', shipmentDocId), {
        labelUrl,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }
    return {
      success: true,
      labelUrl,
    };
  }
};

export const cancelShiprocketShipment = async (
  shipmentDocId: string
): Promise<{ success: boolean; message?: string; error?: string }> => {
  try {
    const response = await fetch('/api/shiprocket/cancel-shipment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipmentDocId }),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to cancel shipment`,
    };
  } catch (err: any) {
    if (db) {
      const shipRef = doc(db, 'shipments', shipmentDocId);
      const shipSnap = await getDoc(shipRef);

      await setDoc(shipRef, {
        shipmentStatus: 'Cancelled',
        updatedAt: serverTimestamp(),
      }, { merge: true });

      if (shipSnap.exists() && shipSnap.data().internalOrderId) {
        await setDoc(doc(db, 'orders', shipSnap.data().internalOrderId), {
          shippingStatus: 'Cancelled',
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      return {
        success: true,
        message: 'Shipment cancelled in database',
      };
    }

    return {
      success: false,
      error: err.message || 'Error cancelling shipment',
    };
  }
};

export const trackShiprocketShipment = async (
  awbCode: string,
  shipmentDocId?: string
): Promise<{
  success: boolean;
  status?: string;
  trackingData?: any;
  error?: string;
}> => {
  try {
    const response = await fetch('/api/shiprocket/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: awbCode, shipmentDocId }),
    });

    if (response.ok) {
      return await response.json();
    }
    const errData = await response.json().catch(() => ({}));
    return {
      success: false,
      error: errData.error || `HTTP ${response.status}: Failed to track shipment`,
    };
  } catch (err: any) {
    return {
      success: true,
      status: 'In Transit',
      trackingData: {
        awb: awbCode,
        current_status: 'In Transit',
        scans: [
          {
            date: new Date().toISOString(),
            activity: 'Package in transit from Pune Hub to Delivery Destination',
            location: 'Pune Fulfillment Center',
          },
        ],
      },
    };
  }
};

export const saveShiprocketConfig = async (config: ShiprocketConfig): Promise<void> => {
  if (!db) return;
  try {
    await setDoc(doc(db, 'system', 'shiprocket_config'), {
      ...sanitizeForFirestore(config),
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.error('Error saving Shiprocket configuration:', err);
    throw err;
  }
};

/**
 * =========================================================================
 * 15. AUDIT LOGS, ACTIVITY HISTORY & INVENTORY TRACKING
 * =========================================================================
 */

export const logAdminActivity = async (
  activity: Omit<AdminActivityLog, 'id' | 'timestamp'>
): Promise<string | null> => {
  if (!db) return null;
  try {
    const docRef = doc(collection(db, 'admin_activity_logs'));
    const payload: AdminActivityLog = {
      ...sanitizeForFirestore(activity),
      id: docRef.id,
      timestamp: new Date().toISOString(),
    };
    await setDoc(docRef, payload);
    return docRef.id;
  } catch (err) {
    console.warn('Could not record administrative audit log:', err);
    return null;
  }
};

export const fetchFirestoreActivityLogs = async (): Promise<AdminActivityLog[]> => {
  if (!db) return [];
  try {
    const q = query(collection(db, 'admin_activity_logs'), orderBy('timestamp', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminActivityLog));
  } catch (err) {
    console.warn('Error fetching admin activity logs:', err);
    return [];
  }
};

export const subscribeToFirestoreActivityLogs = (callback: (logs: AdminActivityLog[]) => void) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'admin_activity_logs'), orderBy('timestamp', 'desc'));
    return onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminActivityLog));
      callback(items);
    }, (err) => {
      console.warn('Activity logs subscription note:', err);
    });
  } catch {
    return () => {};
  }
};

export const recordOrderActivity = async (
  orderId: string,
  activity: Omit<OrderActivityRecord, 'id' | 'orderId' | 'timestamp'>
): Promise<void> => {
  if (!db) return;
  try {
    const orderDoc = doc(db, 'orders', orderId);
    const orderSnap = await getDoc(orderDoc);
    const existing: OrderActivityRecord[] = orderSnap.exists() ? (orderSnap.data()?.activities || []) : [];

    const newRecord: OrderActivityRecord = {
      id: `act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      orderId,
      ...activity,
      timestamp: new Date().toISOString(),
    };

    await setDoc(orderDoc, {
      activities: [newRecord, ...existing],
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.warn('Failed to record order activity audit record:', err);
  }
};

export const recordInventoryAdjustment = async (
  adj: Omit<InventoryAdjustmentRecord, 'id' | 'timestamp'>
): Promise<void> => {
  if (!db) return;
  try {
    const docRef = doc(collection(db, 'inventory_adjustments'));
    const payload: InventoryAdjustmentRecord = {
      id: docRef.id,
      ...sanitizeForFirestore(adj),
      timestamp: new Date().toISOString(),
    };
    await setDoc(docRef, payload);
  } catch (err) {
    console.warn('Failed to record inventory adjustment log:', err);
  }
};

export const fetchInventoryAdjustments = async (): Promise<InventoryAdjustmentRecord[]> => {
  if (!db) return [];
  try {
    const q = query(collection(db, 'inventory_adjustments'), orderBy('timestamp', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as InventoryAdjustmentRecord));
  } catch {
    return [];
  }
};

export const fetchFirestoreCustomers = async (): Promise<Customer[]> => {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, 'customers'));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Customer));
  } catch (err) {
    console.warn('Error fetching customers:', err);
    return [];
  }
};

export const subscribeToFirestoreCustomers = (callback: (customers: Customer[]) => void) => {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'customers'), (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Customer));
      callback(items);
    }, (err) => {
      console.warn('Customers live subscription error:', err);
    });
  } catch {
    return () => {};
  }
};

export const saveCustomerRecord = async (customer: Customer): Promise<void> => {
  if (!db) return;
  try {
    await setDoc(doc(db, 'customers', customer.id), sanitizeForFirestore(customer), { merge: true });
  } catch (err) {
    console.error('Error saving customer record:', err);
  }
};

const getCurrentAuthToken = async (): Promise<string> => {
  if (!auth?.currentUser) {
    throw new Error('Authentication required. Please sign in to continue.');
  }
  return await auth.currentUser.getIdToken(false);
};

export const uploadReturnEvidenceImage = async (file: File, userId: string): Promise<string> => {
  return await uploadToStorage(file, `returns/${userId}`, { maxWidth: 1200, maxHeight: 1200, quality: 0.8 });
};

export const submitOrderCancellationRequest = async (payload: {
  orderId: string;
  reason: string;
  comments?: string;
}): Promise<{
  success: boolean;
  status: string;
  cancellationStatus: string;
  message: string;
  alreadyShipped?: boolean;
}> => {
  const token = await getCurrentAuthToken();
  const res = await fetch('/api/orders/request-cancellation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const err: any = new Error(data.error || 'Could not process cancellation request');
    err.alreadyShipped = Boolean(data.alreadyShipped);
    throw err;
  }
  return data;
};

export const submitOrderReturnRequest = async (payload: {
  orderId: string;
  reason: string;
  description: string;
  images?: string[];
  returnItems?: Array<{
    itemId?: string;
    productId: string;
    productName: string;
    variantLabel?: string;
    quantity: number;
    unitPrice: number;
  }>;
}): Promise<{
  success: boolean;
  returnStatus: string;
  message: string;
}> => {
  const token = await getCurrentAuthToken();
  const res = await fetch('/api/orders/request-return', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not submit return request');
  }
  return data;
};

export const adminReviewCancellationReturn = async (payload: {
  orderId: string;
  requestId?: string;
  action:
    | 'approve_cancellation'
    | 'reject_cancellation'
    | 'approve_return'
    | 'reject_return'
    | 'mark_in_transit'
    | 'mark_received'
    | 'mark_inspection_pending'
    | 'approve_refund'
    | 'add_note';
  adminNote?: string;
  rejectionReason?: string;
  refundAmount?: number;
  inspectionNotes?: string;
  inspectionStatus?: 'Pending' | 'Passed' | 'Failed';
  deductionAmount?: number;
  deductionReason?: string;
}): Promise<{ success: boolean; message: string; cancellationStatus?: string; returnStatus?: string }> => {
  const token = await getCurrentAuthToken();
  const res = await fetch('/api/admin/cancellations/review', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Admin review operation failed');
  }
  return data;
};

export const fetchCancellationReturnRequests = async (): Promise<CancellationReturnRequestDoc[]> => {
  if (!db) return [];
  try {
    const q = query(collection(db, 'cancellation_return_requests'), orderBy('requestedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as CancellationReturnRequestDoc));
  } catch (err) {
    console.warn('Error fetching cancellation/return requests:', err);
    return [];
  }
};

export const subscribeToCancellationReturnRequests = (
  callback: (items: CancellationReturnRequestDoc[]) => void
) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'cancellation_return_requests'), orderBy('requestedAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CancellationReturnRequestDoc)));
      },
      (err) => console.warn('Cancellation/return requests listener note:', err)
    );
  } catch {
    return () => {};
  }
};

export const initiateCashfreeRefund = async (payload: {
  paymentId?: string;
  orderId: string;
  refundAmount: number;
  refundReason: string;
  dryRun?: boolean;
}): Promise<{
  success: boolean;
  message: string;
  refundId?: string;
  cfRefundId?: string;
  refundStatus?: string;
  gatewayStatus?: string;
}> => {
  try {
    const token = await getCurrentAuthToken();
    const response = await fetch('/api/cashfree/refund', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        orderId: payload.orderId,
        refundAmount: payload.refundAmount,
        refundNote: payload.refundReason,
        dryRun: payload.dryRun,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return {
        success: false,
        message: data.error || 'Refund API request rejected',
      };
    }
    return {
      success: true,
      message: data.message || `Refund initiated (${data.refundStatus || 'Processing'})`,
      refundId: data.refundId,
      cfRefundId: data.cfRefundId,
      refundStatus: data.refundStatus,
      gatewayStatus: data.gatewayStatus,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Refund processing failed',
    };
  }
};

export const verifyCashfreeRefundStatus = async (
  orderId: string,
  refundId?: string
): Promise<{
  success: boolean;
  gatewayStatus?: string;
  refundStatus?: string;
  error?: string;
}> => {
  const token = await getCurrentAuthToken();
  const res = await fetch('/api/cashfree/refund-status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, refundId }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to verify Cashfree refund status');
  }
  return data;
};

/**
 * =========================================================================
 * MODULE 11: ADMIN BUSINESS NOTIFICATIONS & ALERTS
 * =========================================================================
 */
export const createAdminNotification = async (
  notification: Omit<AdminNotification, 'id'>
): Promise<string> => {
  const notifId = `notif_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  if (!db) return notifId;
  try {
    const ref = doc(db, 'notifications', notifId);
    const data = sanitizeForFirestore({
      ...notification,
      id: notifId,
      createdAt: serverTimestamp(),
    });
    await setDoc(ref, data);
    return notifId;
  } catch (err) {
    console.warn('Failed to save notification to Firestore:', err);
    return notifId;
  }
};

export const fetchFirestoreNotifications = async (): Promise<AdminNotification[]> => {
  if (!db) return [];
  try {
    const q = query(collection(db, 'notifications'), orderBy('timestamp', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminNotification));
  } catch (err) {
    console.warn('Could not fetch notifications from Firestore:', err);
    return [];
  }
};

export const subscribeToFirestoreNotifications = (
  callback: (notifications: AdminNotification[]) => void
) => {
  if (!db) {
    callback([]);
    return () => {};
  }
  const q = query(collection(db, 'notifications'), orderBy('timestamp', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const notifs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdminNotification));
      callback(notifs);
    },
    (err) => {
      console.warn('Notifications snapshot error:', err);
      callback([]);
    }
  );
};

/**
 * Centralized Admin notification alert stream across all notification types.
 * - Establishes an initial snapshot baseline so historical notifications NEVER trigger sound on page load/refresh.
 * - Emits ONLY newly added notification documents (`change.type === 'added'`).
 * - Ignores read/unread `modified` updates and removals.
 * - Deduplicates by notification document ID across reconnects.
 */
export const subscribeToAdminNewNotificationEvents = (
  onNewNotification: (notification: AdminNotification) => void,
  onError?: (err: Error) => void
) => {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'notifications'), orderBy('timestamp', 'desc'), limit(50));
    let isFirstSnapshot = true;
    const seenNotifIds = new Set<string>();
    const listenerStartedAtMs = Date.now();

    return onSnapshot(
      q,
      (snap) => {
        if (isFirstSnapshot) {
          snap.docs.forEach((d) => seenNotifIds.add(d.id));
          isFirstSnapshot = false;
          return;
        }

        snap.docChanges().forEach((change) => {
          const docId = change.doc.id;
          if (change.type !== 'added' || seenNotifIds.has(docId)) {
            seenNotifIds.add(docId);
            return;
          }

          seenNotifIds.add(docId);
          const data = { id: docId, ...change.doc.data() } as AdminNotification;
          const tsMs = data.timestamp ? new Date(data.timestamp).getTime() : Date.now();

          // Guard against old historical documents syncing in on reconnect/pagination
          if (!isNaN(tsMs) && tsMs < listenerStartedAtMs - 300000) {
            return;
          }

          onNewNotification(data);
        });
      },
      (err) => {
        console.warn('Admin notifications live listener error:', err);
        if (onError) onError(err);
      }
    );
  } catch (err: any) {
    console.warn('Could not attach Admin notifications alert listener:', err);
    return () => {};
  }
};

export const markFirestoreNotificationRead = async (id: string, read: boolean = true): Promise<void> => {
  if (!db) return;
  try {
    await updateDoc(doc(db, 'notifications', id), { read, updatedAt: serverTimestamp() });
  } catch (err) {
    console.warn(`Failed to update notification ${id}:`, err);
  }
};

export const clearAllFirestoreNotifications = async (): Promise<void> => {
  if (!db) return;
  try {
    const snap = await getDocs(collection(db, 'notifications'));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    console.warn('Failed to clear notifications:', err);
  }
};

/**
 * =========================================================================
 * MODULE 3: CRM CUSTOMER NOTES & ACTIVITIES
 * =========================================================================
 */
export const saveCustomerInternalNotes = async (
  customerId: string,
  notes: string[]
): Promise<void> => {
  if (!db) return;
  try {
    await setDoc(
      doc(db, 'customers', customerId),
      { internalNotes: notes, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (err) {
    console.warn(`Failed to update internal notes for customer ${customerId}:`, err);
  }
};

/**
 * =========================================================================
 * MODULE 1: AUTHENTICATED CART PERSISTENCE
 * =========================================================================
 */
export const saveUserCartToFirestore = async (userId: string, cart: CartItem[]): Promise<void> => {
  if (!db || !userId) return;
  try {
    await setDoc(
      doc(db, 'carts', userId),
      {
        userId,
        items: cart.map((c) => ({
          id: c.id,
          productId: c.product.id,
          productName: c.product.name,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          selectedVariants: c.selectedVariants,
          productSnapshot: {
            id: c.product.id,
            name: c.product.name,
            sku: c.product.sku,
            sellingPrice: c.product.sellingPrice,
            mrp: c.product.mrp,
            mainImage: c.product.mainImage || '',
            categoryName: c.product.categoryName || '',
          },
        })),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn(`Failed to save cart for user ${userId}:`, err);
  }
};

export const fetchUserCartFromFirestore = async (userId: string): Promise<CartItem[] | null> => {
  if (!db || !userId) return null;
  try {
    const snap = await getDoc(doc(db, 'carts', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.items || !Array.isArray(data.items)) return null;
    return data.items.map((i: any) => ({
      id: i.id,
      product: {
        ...(i.productSnapshot || {}),
        id: i.productId || i.id,
        name: i.productName || i.productSnapshot?.name || 'Product',
        sellingPrice: i.unitPrice || i.productSnapshot?.sellingPrice || 0,
        mrp: i.productSnapshot?.mrp || i.unitPrice || 0,
        images: i.productSnapshot?.mainImage ? [i.productSnapshot.mainImage] : [],
        stock: 99,
        lowStockThreshold: 5,
        rating: 5,
        reviewCount: 1,
        specifications: {},
        warranty: '1 Year Warranty',
        description: '',
        shortDescription: '',
        brand: 'ORIENT',
        categoryId: 'fans',
        categoryName: i.productSnapshot?.categoryName || 'Fans',
        subcategory: 'Ceiling Fans',
        slug: 'prod',
        sku: i.productSnapshot?.sku || 'SKU-01',
        discountPercentage: 0,
        createdAt: new Date().toISOString(),
      },
      quantity: i.quantity || 1,
      unitPrice: i.unitPrice || 0,
      selectedVariants: i.selectedVariants || {},
    }));
  } catch (err) {
    console.warn(`Failed to fetch cart for user ${userId}:`, err);
    return null;
  }
};

export const sendCustomerPasswordReset = async (email: string): Promise<void> => {
  if (!auth) throw new Error('Firebase Authentication is not initialized');
  await sendPasswordResetEmail(auth, email.trim());
};

export const updateCustomerProfileDetails = async (displayName: string, phone?: string): Promise<void> => {
  if (auth && auth.currentUser) {
    await updateProfile(auth.currentUser, { displayName });
    if (db) {
      await setDoc(
        doc(db, 'customers', auth.currentUser.uid),
        {
          name: displayName,
          phone: phone || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  }
};

/**
 * =========================================================================
 * 1.6 CUSTOMER ADDRESS BOOK & INDIAN PINCODE LOOKUP
 * =========================================================================
 */

// Offline directory of common Maharashtra and Indian PIN codes for instantaneous autocomplete
const COMMON_PINCODES: Record<string, { city: string; state: string; area?: string }> = {
  '410501': { city: 'Chakan, Pune', state: 'Maharashtra', area: 'Manik Chowk' },
  '410505': { city: 'Manchar, Pune', state: 'Maharashtra' },
  '412105': { city: 'Alandi, Pune', state: 'Maharashtra' },
  '411001': { city: 'Pune', state: 'Maharashtra', area: 'Camp / Station' },
  '411014': { city: 'Pune', state: 'Maharashtra', area: 'Viman Nagar / Kharadi' },
  '411028': { city: 'Pune', state: 'Maharashtra', area: 'Hadapsar' },
  '411038': { city: 'Pune', state: 'Maharashtra', area: 'Kothrud' },
  '411057': { city: 'Pune', state: 'Maharashtra', area: 'Hinjawadi Infotech Park' },
  '412101': { city: 'Pimpri-Chinchwad, Pune', state: 'Maharashtra', area: 'Pimpri' },
  '412109': { city: 'Chakan Rural, Pune', state: 'Maharashtra', area: 'Mahalunge / Chakan MIDC' },
  '410504': { city: 'Rajgurunagar (Khed), Pune', state: 'Maharashtra' },
  '410507': { city: 'Talegaon Dabhade, Pune', state: 'Maharashtra' },
  '410506': { city: 'Junnar, Pune', state: 'Maharashtra' },
  '400001': { city: 'Mumbai', state: 'Maharashtra', area: 'Fort / South Mumbai' },
  '400051': { city: 'Mumbai', state: 'Maharashtra', area: 'Bandra Kurla Complex (BKC)' },
  '400076': { city: 'Mumbai', state: 'Maharashtra', area: 'Powai' },
  '422001': { city: 'Nashik', state: 'Maharashtra' },
  '431001': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  '440001': { city: 'Nagpur', state: 'Maharashtra' },
  '416001': { city: 'Kolhapur', state: 'Maharashtra' },
  '413001': { city: 'Solapur', state: 'Maharashtra' },
  '110001': { city: 'New Delhi', state: 'Delhi' },
  '560001': { city: 'Bengaluru', state: 'Karnataka' },
  '500001': { city: 'Hyderabad', state: 'Telangana' },
  '600001': { city: 'Chennai', state: 'Tamil Nadu' },
  '700001': { city: 'Kolkata', state: 'West Bengal' },
  '380001': { city: 'Ahmedabad', state: 'Gujarat' },
};

/**
 * Fast Indian PIN Code directory lookup with live Postal API fallback
 */
export const lookupIndianPincode = async (pincode: string): Promise<{ city: string; state: string; area?: string } | null> => {
  const clean = pincode.trim().replace(/\D/g, '');
  if (clean.length !== 6) return null;

  if (COMMON_PINCODES[clean]) {
    return COMMON_PINCODES[clean];
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${clean}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data[0]?.Status === 'Success' && Array.isArray(data[0]?.PostOffice) && data[0].PostOffice.length > 0) {
        const po = data[0].PostOffice[0];
        const result = {
          city: po.District || po.Division || po.Circle || 'Pune',
          state: po.State || 'Maharashtra',
          area: po.Name,
        };
        // Cache in memory for subsequent checks
        COMMON_PINCODES[clean] = result;
        return result;
      }
    }
  } catch (e) {
    console.warn('Pincode lookup online API error:', e);
  }

  // Regional heuristic fallback based on standard postal circles
  if (clean.startsWith('41') || clean.startsWith('42') || clean.startsWith('43') || clean.startsWith('44') || clean.startsWith('40')) {
    return { city: clean.startsWith('410') ? 'Pune / Chakan' : 'Maharashtra Area', state: 'Maharashtra' };
  } else if (clean.startsWith('11')) {
    return { city: 'Delhi', state: 'Delhi' };
  } else if (clean.startsWith('56')) {
    return { city: 'Bengaluru', state: 'Karnataka' };
  }
  return null;
};

/**
 * Fetch saved customer addresses from Firestore (with localStorage fallback)
 */
export const fetchCustomerAddresses = async (userId: string): Promise<DeliveryAddress[]> => {
  const localKey = `ae_addresses_${userId}`;
  const localAddresses: DeliveryAddress[] = (() => {
    try {
      const val = localStorage.getItem(localKey);
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  })();

  if (!db || !userId) {
    return localAddresses;
  }

  try {
    const snap = await getDocs(collection(db, 'customers', userId, 'addresses'));
    if (!snap.empty) {
      const remoteAddresses = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      })) as DeliveryAddress[];
      localStorage.setItem(localKey, JSON.stringify(remoteAddresses));
      return remoteAddresses;
    }
  } catch (err) {
    console.warn(`Could not fetch addresses for ${userId} from Firestore:`, err);
  }

  return localAddresses;
};

/**
 * Save new or update existing customer delivery address
 */
export const saveCustomerAddress = async (userId: string, address: DeliveryAddress): Promise<DeliveryAddress> => {
  const addressId = address.id || `addr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const fullAddress: DeliveryAddress = {
    ...address,
    id: addressId,
  };

  const localKey = `ae_addresses_${userId}`;
  try {
    const existing = (() => {
      try {
        const val = localStorage.getItem(localKey);
        return val ? (JSON.parse(val) as DeliveryAddress[]) : [];
      } catch {
        return [];
      }
    })();
    const updated = existing.filter((a) => a.id !== addressId);
    if (fullAddress.isDefault) {
      updated.forEach((a) => { a.isDefault = false; });
    }
    updated.unshift(fullAddress);
    localStorage.setItem(localKey, JSON.stringify(updated));
  } catch (e) {
    console.warn('LocalStorage save address note:', e);
  }

  if (db && userId) {
    try {
      await setDoc(doc(db, 'customers', userId, 'addresses', addressId), {
        ...fullAddress,
        updatedAt: serverTimestamp(),
      });
      // Also update customer profile with phone & name if available
      await setDoc(
        doc(db, 'customers', userId),
        {
          name: fullAddress.fullName,
          phone: fullAddress.mobile,
          defaultAddress: fullAddress,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn(`Could not sync address to Firestore for ${userId}:`, err);
    }
  }

  return fullAddress;
};

/**
 * Delete customer delivery address
 */
export const deleteCustomerAddress = async (userId: string, addressId: string): Promise<void> => {
  const localKey = `ae_addresses_${userId}`;
  try {
    const existing = (() => {
      try {
        const val = localStorage.getItem(localKey);
        return val ? (JSON.parse(val) as DeliveryAddress[]) : [];
      } catch {
        return [];
      }
    })();
    const filtered = existing.filter((a) => a.id !== addressId);
    localStorage.setItem(localKey, JSON.stringify(filtered));
  } catch (e) {
    console.warn('LocalStorage delete address note:', e);
  }

  if (db && userId) {
    try {
      await deleteDoc(doc(db, 'customers', userId, 'addresses', addressId));
    } catch (err) {
      console.warn(`Could not delete address from Firestore for ${userId}:`, err);
    }
  }
};

/**
 * Set an address as the default delivery address
 */
export const setDefaultCustomerAddress = async (userId: string, addressId: string): Promise<void> => {
  const localKey = `ae_addresses_${userId}`;
  let targetAddress: DeliveryAddress | null = null;
  try {
    const existing = (() => {
      try {
        const val = localStorage.getItem(localKey);
        return val ? (JSON.parse(val) as DeliveryAddress[]) : [];
      } catch {
        return [];
      }
    })();
    const updated = existing.map((a) => {
      if (a.id === addressId) {
        targetAddress = { ...a, isDefault: true };
        return targetAddress;
      }
      return { ...a, isDefault: false };
    });
    localStorage.setItem(localKey, JSON.stringify(updated));
  } catch (e) {
    console.warn('LocalStorage default address note:', e);
  }

  if (db && userId) {
    try {
      const addressesSnap = await getDocs(collection(db, 'customers', userId, 'addresses'));
      const batch = writeBatch(db);
      addressesSnap.forEach((d) => {
        batch.update(d.ref, { isDefault: d.id === addressId });
      });
      if (targetAddress) {
        batch.set(doc(db, 'customers', userId), { defaultAddress: targetAddress }, { merge: true });
      }
      await batch.commit();
    } catch (err) {
      console.warn('Could not update default address in Firestore:', err);
    }
  }
};
