import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { AdminPage } from './components/AdminPage';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { CompareModal } from './components/CompareModal';
import { Header } from './components/Header';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import {
  CATALOG_PRODUCTS,
  MATERIAL_FILTERS,
  PRODUCT_CATEGORIES,
  SEED_REVIEWS,
} from './data/catalog';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import { formatVnd } from './lib/format';
import type {
  CartEntry,
  OrderLineItem,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductReview,
  ProductVariant,
  UserProfileData,
} from './types/store';

const LS_CART_KEY = 'hien_studio_cart_v1';
const LS_WISHLIST_KEY = 'hien_studio_wishlist_v1';
const LS_RECENT_KEY = 'hien_studio_recent_v1';
const LS_GUEST_ORDERS_KEY = 'hien_studio_guest_orders_v1';
const ADMIN_EMAIL = 'traigautchin1983@gmail.com';

type PriceRangeKey = 'all' | 'under3m' | '3m_6m' | 'over6m';
type SortKey = 'featured' | 'price_asc' | 'price_desc' | 'rating_desc';

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'seconds' in val) {
    const secs = (val as { seconds: number }).seconds;
    return new Date(secs * 1000).toISOString();
  }
  return new Date().toISOString();
}

export default function App() {
  // Navigation Page Mode
  const [pageMode, setPageMode] = useState<'store' | 'admin'>('store');

  // Auth & User Profile State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);

  // Storefront Data State
  const [productOverrides, setProductOverrides] = useState<Record<string, Partial<Product>>>({});
  const [cart, setCart] = useState<CartEntry[]>(() => readLocalJson<CartEntry[]>(LS_CART_KEY, []));
  const [wishlist, setWishlist] = useState<string[]>(() =>
    readLocalJson<string[]>(LS_WISHLIST_KEY, []),
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    readLocalJson<string[]>(LS_RECENT_KEY, []),
  );
  const [guestOrders, setGuestOrders] = useState<OrderRecord[]>(() =>
    readLocalJson<OrderRecord[]>(LS_GUEST_ORDERS_KEY, []),
  );
  const [cloudOrders, setCloudOrders] = useState<OrderRecord[]>([]);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [cloudReviews, setCloudReviews] = useState<ProductReview[]>([]);

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('Tất cả');
  const [selectedMaterial, setSelectedMaterial] = useState<string>('Tất cả chất liệu');
  const [priceRange, setPriceRange] = useState<PriceRangeKey>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  // Cart & Promo State
  const [appliedVoucher, setAppliedVoucher] = useState('');
  const [shippingZone, setShippingZone] = useState<'urban' | 'province'>('urban');
  const [promoBannerVisible, setPromoBannerVisible] = useState(true);

  // Modal / Drawer State
  const [activeProduct, setActiveProduct] = useState<{
    product: Product;
    variantId?: string;
  } | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [accountModal, setAccountModal] = useState<{
    open: boolean;
    tab: 'profile' | 'wishlist' | 'orders';
  }>({ open: false, tab: 'profile' });

  // Newsletter & Toast
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterDone, setNewsletterDone] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist guest states locally
  useEffect(() => {
    localStorage.setItem(LS_CART_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem(LS_WISHLIST_KEY, JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    localStorage.setItem(LS_RECENT_KEY, JSON.stringify(recentIds));
  }, [recentIds]);

  useEffect(() => {
    localStorage.setItem(LS_GUEST_ORDERS_KEY, JSON.stringify(guestOrders));
  }, [guestOrders]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL,
  );

  // Public Catalog Overrides Listener
  useEffect(() => {
    const path = 'products';
    const q = query(collection(db, path), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, Partial<Product>> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          next[d.id] = {
            id: d.id,
            sku: String(data.sku || ''),
            name: String(data.name || ''),
            subtitle: data.subtitle ? String(data.subtitle) : undefined,
            category: data.category as Exclude<ProductCategory, 'Tất cả'>,
            price: Number(data.price || 0),
            compareAtPrice:
              data.compareAtPrice !== undefined ? Number(data.compareAtPrice) : undefined,
            editionNote: data.editionNote ? String(data.editionNote) : undefined,
            active: data.active !== false,
            variants: Array.isArray(data.variants)
              ? (data.variants as ProductVariant[])
              : undefined,
          };
        });
        setProductOverrides(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path),
    );
    return unsub;
  }, []);

  // Live Merged Catalog
  const allProducts = useMemo(() => {
    const mergedBase = CATALOG_PRODUCTS.map((base) => {
      const ov = productOverrides[base.id];
      if (!ov) return { ...base, active: true };
      const mergedVariants = base.variants.map((bv) => {
        const match = ov.variants?.find((v) => v.id === bv.id);
        return match ? { ...bv, ...match } : bv;
      });
      return {
        ...base,
        name: ov.name || base.name,
        sku: ov.sku || base.sku,
        subtitle: ov.subtitle ?? base.subtitle,
        category: ov.category || base.category,
        price: ov.price ?? base.price,
        editionNote: ov.editionNote ?? base.editionNote,
        active: ov.active ?? true,
        variants: mergedVariants,
      };
    });

    const customProducts: Product[] = Object.values(productOverrides)
      .filter((ov) => ov.id && !CATALOG_PRODUCTS.some((b) => b.id === ov.id))
      .map((ov, idx) => ({
        id: ov.id!,
        sku: ov.sku || `HS-CST-${idx + 1}`,
        name: ov.name || 'Sản phẩm xưởng mới',
        subtitle: ov.subtitle || 'Chế tác theo đơn tại HIÊN STUDIO',
        category: ov.category || 'Gốm thủ công',
        price: ov.price ?? 2500000,
        editionNote: ov.editionNote || 'Mới mở bán',
        active: ov.active ?? true,
        featuredRank: 100 + idx,
        materials: ['Gốm sa thạch'],
        dimensions: 'Theo tiêu chuẩn xưởng',
        weight: '2.0 kg',
        leadTime: 'Giao trong 2–4 ngày',
        careGuide: 'Lau khô bằng khăn mềm.',
        description: ov.subtitle || 'Sản phẩm chế tác giới hạn từ HIÊN STUDIO.',
        craftStory: 'Sản xuất thủ công trực tiếp tại xưởng gia đình.',
        blueprintCode: 'ARCH-07',
        variants:
          ov.variants && ov.variants.length > 0
            ? ov.variants
            : [
                {
                  id: `${ov.id}_v1`,
                  label: 'Phiên bản tiêu chuẩn',
                  material: 'Hoàn thiện tiêu chuẩn',
                  swatchHex: '#141413',
                  priceDelta: 0,
                  stock: 5,
                },
              ],
        specs: [{ label: 'Xuất xứ', value: 'HIÊN STUDIO' }],
        baseRating: 5.0,
        baseReviewCount: 0,
      }));

    return [...mergedBase, ...customProducts];
  }, [productOverrides]);

  const activeStoreProducts = useMemo(
    () => allProducts.filter((p) => p.active !== false),
    [allProducts],
  );

  // Public Reviews Listener
  useEffect(() => {
    const path = 'reviews';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ProductReview[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId || ''),
            userId: String(data.userId || ''),
            authorName: String(data.authorName || 'Khách hàng'),
            variantLabel: data.variantLabel ? String(data.variantLabel) : undefined,
            rating: Number(data.rating || 5),
            title: String(data.title || ''),
            comment: String(data.comment || ''),
            verifiedPurchase: Boolean(data.verifiedPurchase),
            createdAtIso: timestampToIso(data.createdAt),
          };
        });
        setCloudReviews(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, []);

  // Load/Create User Profile & Sync Wishlist + Cart on Sign-In
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      setCloudOrders([]);
      setAdminOrders([]);
      return;
    }

    const uid = user.uid;
    const userRef = doc(db, 'users', uid);

    const syncUser = async () => {
      try {
        const snap = await getDoc(userRef);
        const localWishlist = readLocalJson<string[]>(LS_WISHLIST_KEY, []);
        if (!snap.exists()) {
          const newProfile = {
            uid,
            displayName: (user.displayName || 'Khách hàng HIÊN').slice(0, 80),
            email: (user.email || '').slice(0, 160),
            phone: '',
            defaultAddress: '',
            defaultCity: '',
            wishlist: localWishlist.slice(0, 50),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          setProfile({
            uid,
            displayName: newProfile.displayName,
            email: newProfile.email,
            phone: '',
            defaultAddress: '',
            defaultCity: '',
            wishlist: newProfile.wishlist,
          });
          setWishlist(newProfile.wishlist);
        } else {
          const data = snap.data();
          const remoteWish = Array.isArray(data.wishlist)
            ? data.wishlist.map(String)
            : [];
          const mergedWish = Array.from(new Set([...remoteWish, ...localWishlist])).slice(0, 50);
          if (mergedWish.length !== remoteWish.length) {
            await updateDoc(userRef, {
              wishlist: mergedWish,
              updatedAt: serverTimestamp(),
            });
          }
          setProfile({
            uid,
            displayName: String(data.displayName || user.displayName || 'Khách hàng'),
            email: String(data.email || user.email || ''),
            phone: String(data.phone || ''),
            defaultAddress: String(data.defaultAddress || ''),
            defaultCity: String(data.defaultCity || ''),
            wishlist: mergedWish,
          });
          setWishlist(mergedWish);
        }

        // Merge local guest cart items into Firestore cart subcollection if needed
        const localCart = readLocalJson<CartEntry[]>(LS_CART_KEY, []);
        if (localCart.length > 0) {
          const cartSnap = await getDocs(query(collection(db, 'users', uid, 'cart'), limit(50)));
          const existingMap = new Map<string, number>();
          cartSnap.docs.forEach((d) => {
            existingMap.set(d.id, Number(d.data().quantity || 1));
          });
          const batch = writeBatch(db);
          let hasWrites = false;
          localCart.forEach((item) => {
            if (!existingMap.has(item.id)) {
              batch.set(doc(db, 'users', uid, 'cart', item.id), {
                userId: uid,
                productId: item.productId,
                variantId: item.variantId,
                quantity: Math.min(99, Math.max(1, item.quantity)),
                updatedAt: serverTimestamp(),
              });
              hasWrites = true;
            }
          });
          if (hasWrites) {
            await batch.commit();
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    };

    void syncUser();

    // Cart Listener
    const cartPath = `users/${uid}/cart`;
    const unsubCart = onSnapshot(
      query(collection(db, cartPath), limit(50)),
      (snap) => {
        const items: CartEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId),
            variantId: String(data.variantId),
            quantity: Number(data.quantity || 1),
          };
        });
        setCart(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, cartPath),
    );

    // User Orders Listener
    const ordersPath = 'orders';
    const unsubOrders = onSnapshot(
      query(
        collection(db, ordersPath),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => {
        const list: OrderRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            orderCode: String(data.orderCode),
            customerName: String(data.customerName),
            customerPhone: String(data.customerPhone),
            shippingAddress: String(data.shippingAddress),
            city: String(data.city),
            note: data.note ? String(data.note) : '',
            paymentMethod: data.paymentMethod as PaymentMethod,
            voucherCode: data.voucherCode ? String(data.voucherCode) : '',
            subtotal: Number(data.subtotal || 0),
            discountAmount: Number(data.discountAmount || 0),
            shippingFee: Number(data.shippingFee || 0),
            totalAmount: Number(data.totalAmount || 0),
            status: data.status as OrderStatus,
            items: Array.isArray(data.items) ? (data.items as OrderLineItem[]) : [],
            createdAtIso: timestampToIso(data.createdAt),
          };
        });
        setCloudOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ordersPath),
    );

    return () => {
      unsubCart();
      unsubOrders();
    };
  }, [authReady, user]);

  // Admin All-Orders Listener
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminOrders([]);
      return;
    }
    const ordersPath = 'orders';
    const unsub = onSnapshot(
      query(collection(db, ordersPath), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        const list: OrderRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
            orderCode: String(data.orderCode),
            customerName: String(data.customerName),
            customerPhone: String(data.customerPhone),
            shippingAddress: String(data.shippingAddress),
            city: String(data.city),
            note: data.note ? String(data.note) : '',
            paymentMethod: data.paymentMethod as PaymentMethod,
            subtotal: Number(data.subtotal || 0),
            discountAmount: Number(data.discountAmount || 0),
            shippingFee: Number(data.shippingFee || 0),
            totalAmount: Number(data.totalAmount || 0),
            status: data.status as OrderStatus,
            items: Array.isArray(data.items) ? (data.items as OrderLineItem[]) : [],
            createdAtIso: timestampToIso(data.createdAt),
          };
        });
        setAdminOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ordersPath),
    );
    return unsub;
  }, [authReady, isAdmin]);

  // Combined Reviews & Ratings
  const allReviews = useMemo(() => {
    const merged = [...cloudReviews, ...SEED_REVIEWS];
    return merged.sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime(),
    );
  }, [cloudReviews]);

  const reviewStatsByProduct = useMemo(() => {
    const map = new Map<string, { avg: number; count: number }>();
    activeStoreProducts.forEach((p) => {
      const custom = cloudReviews.filter((r) => r.productId === p.id);
      const count = p.baseReviewCount + custom.length;
      const sum =
        p.baseRating * p.baseReviewCount + custom.reduce((s, r) => s + r.rating, 0);
      map.set(p.id, { avg: count > 0 ? sum / count : p.baseRating, count });
    });
    return map;
  }, [activeStoreProducts, cloudReviews]);

  // Filtered & Sorted Products
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeStoreProducts.filter((p) => {
      if (selectedCategory !== 'Tất cả' && p.category !== selectedCategory) return false;
      if (
        selectedMaterial !== 'Tất cả chất liệu' &&
        !p.materials.includes(selectedMaterial)
      ) {
        return false;
      }
      if (priceRange === 'under3m' && p.price >= 3000000) return false;
      if (priceRange === '3m_6m' && (p.price < 3000000 || p.price > 6000000)) return false;
      if (priceRange === 'over6m' && p.price <= 6000000) return false;
      if (inStockOnly && p.variants.every((v) => v.stock === 0)) return false;
      if (q) {
        const haystack = [
          p.name,
          p.subtitle,
          p.sku,
          p.category,
          p.description,
          ...p.materials,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'price_asc') sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price_desc') sorted.sort((a, b) => b.price - a.price);
    else if (sortBy === 'rating_desc') {
      sorted.sort((a, b) => {
        const ra = reviewStatsByProduct.get(a.id)?.avg ?? a.baseRating;
        const rb = reviewStatsByProduct.get(b.id)?.avg ?? b.baseRating;
        return rb - ra;
      });
    } else {
      sorted.sort((a, b) => a.featuredRank - b.featuredRank);
    }
    return sorted;
  }, [
    activeStoreProducts,
    searchQuery,
    selectedCategory,
    selectedMaterial,
    priceRange,
    inStockOnly,
    sortBy,
    reviewStatsByProduct,
  ]);

  // Handlers
  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Đăng nhập thành công.');
    } catch {
      showToast('Đã hủy đăng nhập hoặc trình duyệt chặn cửa sổ bật lên.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Đã đăng xuất.');
  };

  const handleOpenDetail = (product: Product, variantId?: string) => {
    setActiveProduct({ product, variantId });
    setRecentIds((prev) => [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 4));
  };

  const handleAddToCart = async (product: Product, variantId: string, quantity = 1) => {
    const entryId = `${product.id}__${variantId}`;
    const existing = cart.find((c) => c.id === entryId);
    const nextQty = Math.min(99, (existing?.quantity ?? 0) + quantity);

    if (user) {
      const itemRef = doc(db, 'users', user.uid, 'cart', entryId);
      try {
        if (existing) {
          await updateDoc(itemRef, {
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(itemRef, {
            userId: user.uid,
            productId: product.id,
            variantId,
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/cart/${entryId}`);
      }
    } else {
      setCart((prev) => {
        if (existing) {
          return prev.map((c) => (c.id === entryId ? { ...c, quantity: nextQty } : c));
        }
        return [...prev, { id: entryId, productId: product.id, variantId, quantity: nextQty }];
      });
    }
    showToast(`Đã thêm "${product.name}" vào giỏ hàng.`);
  };

  const handleBuyNow = async (product: Product, variantId: string, quantity: number) => {
    await handleAddToCart(product, variantId, quantity);
    setActiveProduct(null);
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const handleUpdateCartQty = async (entryId: string, qty: number) => {
    if (qty <= 0) {
      await handleRemoveCartItem(entryId);
      return;
    }
    const clamped = Math.min(99, qty);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cart', entryId), {
          quantity: clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/cart/${entryId}`);
      }
    } else {
      setCart((prev) => prev.map((c) => (c.id === entryId ? { ...c, quantity: clamped } : c)));
    }
  };

  const handleRemoveCartItem = async (entryId: string) => {
    if (user) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'cart', entryId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cart/${entryId}`);
      }
    } else {
      setCart((prev) => prev.filter((c) => c.id !== entryId));
    }
  };

  const handleToggleWishlist = async (productId: string) => {
    const exists = wishlist.includes(productId);
    const next = exists
      ? wishlist.filter((id) => id !== productId)
      : [...wishlist, productId].slice(0, 50);
    setWishlist(next);
    showToast(exists ? 'Đã xóa khỏi danh sách yêu thích.' : 'Đã lưu vào danh sách yêu thích.');

    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          wishlist: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const handleToggleCompare = (productId: string) => {
    if (compareIds.includes(productId)) {
      setCompareIds((prev) => prev.filter((id) => id !== productId));
      return;
    }
    if (compareIds.length >= 3) {
      showToast('Chỉ so sánh tối đa 3 sản phẩm cùng lúc.');
      return;
    }
    setCompareIds((prev) => [...prev, productId]);
    showToast('Đã thêm vào bảng so sánh.');
  };

  const handleSaveProfile = async (data: {
    displayName: string;
    phone: string;
    defaultAddress: string;
    defaultCity: string;
  }) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: data.displayName.slice(0, 80),
        phone: data.phone.slice(0, 24),
        defaultAddress: data.defaultAddress.slice(0, 240),
        defaultCity: data.defaultCity.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              ...data,
            }
          : null,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handlePlaceOrder = async (payload: {
    orderCode: string;
    customerName: string;
    customerPhone: string;
    shippingAddress: string;
    city: string;
    note: string;
    paymentMethod: PaymentMethod;
    voucherCode: string;
    subtotal: number;
    discountAmount: number;
    shippingFee: number;
    totalAmount: number;
    items: OrderLineItem[];
    saveAsDefault: boolean;
  }): Promise<OrderRecord> => {
    const orderId = `ord_${Date.now()}_${Math.floor(100 + Math.random() * 899)}`;
    const nowIso = new Date().toISOString();

    if (user) {
      const path = `orders/${orderId}`;
      try {
        await setDoc(doc(db, 'orders', orderId), {
          userId: user.uid,
          orderCode: payload.orderCode,
          customerName: payload.customerName,
          customerPhone: payload.customerPhone,
          shippingAddress: payload.shippingAddress,
          city: payload.city,
          ...(payload.note ? { note: payload.note } : {}),
          paymentMethod: payload.paymentMethod,
          ...(payload.voucherCode ? { voucherCode: payload.voucherCode } : {}),
          subtotal: payload.subtotal,
          discountAmount: payload.discountAmount,
          shippingFee: payload.shippingFee,
          totalAmount: payload.totalAmount,
          status: 'CONFIRMED',
          items: payload.items,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (payload.saveAsDefault) {
          await updateDoc(doc(db, 'users', user.uid), {
            displayName: payload.customerName.slice(0, 80),
            phone: payload.customerPhone.slice(0, 24),
            defaultAddress: payload.shippingAddress.slice(0, 240),
            defaultCity: payload.city.slice(0, 80),
            updatedAt: serverTimestamp(),
          });
        }

        const batch = writeBatch(db);
        cart.forEach((c) => {
          batch.delete(doc(db, 'users', user.uid, 'cart', c.id));
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      setAppliedVoucher('');
      return {
        id: orderId,
        userId: user.uid,
        ...payload,
        status: 'CONFIRMED',
        createdAtIso: nowIso,
      };
    }

    const guestRecord: OrderRecord = {
      id: orderId,
      userId: 'guest',
      ...payload,
      status: 'CONFIRMED',
      createdAtIso: nowIso,
    };
    setGuestOrders((prev) => [guestRecord, ...prev]);
    setCart([]);
    setAppliedVoucher('');
    return guestRecord;
  };

  const handleCancelOrder = async (orderId: string) => {
    if (user && cloudOrders.some((o) => o.id === orderId)) {
      try {
        await updateDoc(doc(db, 'orders', orderId), {
          status: 'CANCELLED',
          updatedAt: serverTimestamp(),
        });
        showToast('Đã hủy đơn hàng.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
      }
      return;
    }
    setGuestOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'CANCELLED' } : o)),
    );
    showToast('Đã hủy đơn hàng.');
  };

  const handleAdminUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        updatedAt: serverTimestamp(),
      });
      showToast('Đã cập nhật trạng thái đơn hàng.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const handleSaveProductOverride = async (prod: Product) => {
    const path = `products/${prod.id}`;
    try {
      await setDoc(doc(db, 'products', prod.id), {
        id: prod.id,
        sku: prod.sku.slice(0, 32),
        name: prod.name.slice(0, 120),
        subtitle: (prod.subtitle || '').slice(0, 200),
        category: prod.category,
        price: Math.max(0, Number(prod.price) || 0),
        ...(prod.compareAtPrice !== undefined
          ? { compareAtPrice: Math.max(0, Number(prod.compareAtPrice) || 0) }
          : {}),
        ...(prod.editionNote ? { editionNote: prod.editionNote.slice(0, 40) } : {}),
        active: prod.active !== false,
        variants: prod.variants.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      showToast(`Đã lưu cập nhật "${prod.name}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    const path = `reviews/${reviewId}`;
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      showToast('Đã xóa đánh giá.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleSubmitReview = async (input: {
    productId: string;
    rating: number;
    title: string;
    comment: string;
    variantLabel: string;
  }) => {
    if (!user) return;
    const revId = `rev_${Date.now()}_${Math.floor(100 + Math.random() * 899)}`;
    const hasOrderedProduct = cloudOrders.some(
      (o) =>
        o.status !== 'CANCELLED' &&
        o.items.some((item) => item.productId === input.productId),
    );
    try {
      await setDoc(doc(db, 'reviews', revId), {
        productId: input.productId,
        userId: user.uid,
        authorName: (profile?.displayName || user.displayName || 'Khách hàng').slice(0, 80),
        variantLabel: input.variantLabel.slice(0, 80),
        rating: input.rating,
        title: input.title.slice(0, 120),
        comment: input.comment.slice(0, 800),
        verifiedPurchase: hasOrderedProduct,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reviews/${revId}`);
    }
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const displayedOrders = user ? cloudOrders : guestOrders;
  const recentProducts = recentIds
    .map((id) => activeStoreProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  const flagshipLamp = activeStoreProducts[0] ?? CATALOG_PRODUCTS[0];

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('Tất cả');
    setSelectedMaterial('Tất cả chất liệu');
    setPriceRange('all');
    setInStockOnly(false);
    setSortBy('featured');
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F4F4F1] text-[#141413]">
      {/* Slim Dismissible Top Promotional Banner */}
      {promoBannerVisible && pageMode === 'store' && (
        <div className="bg-[#141413] text-[#F4F4F1] text-xs px-4 py-2 flex items-center justify-between gap-4">
          <div className="mx-auto flex items-center gap-3 text-center">
            <span>
              Miễn phí vận chuyển toàn quốc cho đơn từ 3.000.000₫ · Nhập mã{' '}
              <strong className="font-mono-tabular font-medium text-white">HIEN10</strong> giảm 10%
            </span>
          </div>
          <button
            type="button"
            aria-label="Ẩn thông báo ưu đãi"
            onClick={() => setPromoBannerVisible(false)}
            className="text-[#A8A8A0] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Navigation Bar */}
      <Header
        cartCount={cartCount}
        compareCount={compareIds.length}
        isSignedIn={Boolean(user)}
        isAdminView={pageMode === 'admin'}
        onNavigateSection={(id) => {
          setPageMode('store');
          setTimeout(() => {
            document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
          }, 40);
        }}
        onOpenCompare={() => setCompareOpen(true)}
        onOpenAdmin={() => {
          setPageMode('admin');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAccount={(tab = 'profile') => setAccountModal({ open: true, tab })}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1">
        {pageMode === 'admin' ? (
          <AdminPage
            isSignedIn={Boolean(user)}
            isAdmin={isAdmin}
            userEmail={user?.email || ''}
            products={allProducts}
            orders={adminOrders}
            reviews={cloudReviews}
            onSignIn={() => void handleSignIn()}
            onBackToStore={() => setPageMode('store')}
            onUpdateOrderStatus={handleAdminUpdateOrderStatus}
            onSaveProductOverride={handleSaveProductOverride}
            onDeleteReview={handleDeleteReview}
          />
        ) : (
          <>
            {/* SECTION 1: Editorial Storefront Hero */}
            <section className="mx-auto max-w-[1320px] px-4 sm:px-8 pt-8 pb-12 sm:pt-12 sm:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#DCDCD6] bg-white items-stretch">
                <div className="lg:col-span-5 p-8 sm:p-12 flex flex-col justify-between gap-8 border-b lg:border-b-0 lg:border-r border-[#DCDCD6]">
                  <div>
                    <p className="text-xs font-medium tracking-wider text-[#5A5A54]">
                      Xưởng thiết kế Sài Gòn &amp; Gia Lâm · Phiên bản 2026
                    </p>
                    <h1 className="mt-4 font-display text-[clamp(2.25rem,4vw,3.75rem)] font-semibold leading-[1.06] tracking-tight text-[#141413] text-balance">
                      Ánh sáng, đất nung và cấu trúc tĩnh lặng cho không gian sống.
                    </h1>
                    <p className="mt-5 text-[15px] text-[#4A4A44] leading-relaxed max-w-md">
                      HIÊN STUDIO chế tác đèn kiến trúc, gốm sa thạch nung khử và nội thất gỗ mộng rời với số lượng có kiểm soát theo từng mẻ xưởng.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href="#catalog"
                      onClick={(e) => {
                        e.preventDefault();
                        document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="min-h-[44px] px-6 py-3 bg-[#141413] text-white text-sm font-medium hover:bg-[#1B43D6] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <span>Khám phá bộ sưu tập</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(flagshipLamp)}
                      className="min-h-[44px] px-5 py-3 border border-[#DCDCD6] bg-[#F4F4F1] text-sm font-medium text-[#141413] hover:border-[#141413] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Xem Đèn Nori 01 · {formatVnd(flagshipLamp.price)}
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7 relative bg-[#EAEAE5] min-h-[300px] sm:min-h-[420px]">
                  <img
                    src="/src/assets/images/hero_atelier_lamp_1796780157551.jpg"
                    alt="Đèn Bàn Nếp Gấp Nori 01 trong không gian trưng bày đá vôi"
                    referrerPolicy="no-referrer"
                    className="w-full h-full lg:h-full object-cover aspect-[16/9]"
                  />
                  <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-auto bg-[#141413]/85 backdrop-blur-xs text-white px-4 py-3 flex items-center justify-between gap-6">
                    <div>
                      <p className="font-mono-tabular text-[11px] text-[#CFCFC7]">HS-LMP-01</p>
                      <p className="text-sm font-medium">Đèn Bàn Nếp Gấp Nori 01</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(flagshipLamp)}
                      className="text-xs font-medium underline underline-offset-4 hover:text-[#9CB3FF] cursor-pointer whitespace-nowrap"
                    >
                      Chi tiết
                    </button>
                  </div>
                </div>
              </div>

              {/* Full-Width 4-Column Provenance Strip Below Hero */}
              <div className="grid grid-cols-2 lg:grid-cols-4 border-x border-b border-[#DCDCD6] bg-[#EAEAE5] divide-y sm:divide-y-0 sm:divide-x divide-[#DCDCD6]">
                {[
                  { code: '01', title: 'Chế tác thủ công', sub: 'Gốm Bát Tràng & gỗ Bắc Mỹ' },
                  { code: '02', title: 'Bảo hành 36–60 tháng', sub: 'Phần cứng & mạch chiếu sáng' },
                  { code: '03', title: 'Đóng gói an toàn', sub: 'Thùng gỗ & mút định hình 5 lớp' },
                  { code: '04', title: 'Đổi trả trong 14 ngày', sub: 'Hỗ trợ kiểm hàng trước khi nhận' },
                ].map((item) => (
                  <div key={item.code} className="p-4 sm:p-5">
                    <p className="font-mono-tabular text-xs text-[#1B43D6]">{item.code}</p>
                    <p className="mt-1 text-sm font-semibold text-[#141413]">{item.title}</p>
                    <p className="mt-0.5 text-xs text-[#5A5A54]">{item.sub}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* SECTION 2: Catalog & Interactive Studio Filter Workspace */}
            <section
              id="catalog"
              className="mx-auto max-w-[1320px] px-4 sm:px-8 pb-16 sm:pb-24 space-y-6"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DCDCD6] pb-5">
                <div>
                  <p className="text-xs font-medium text-[#5A5A54]">
                    Danh mục lưu trữ · {filteredProducts.length} / {activeStoreProducts.length} tác phẩm
                  </p>
                  <h2 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#141413]">
                    Bộ sưu tập hiện hành
                  </h2>
                </div>

                {/* Live Search + Sort */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-4 h-4 text-[#6B6B64] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm tên, mã SKU, chất liệu..."
                      aria-label="Tìm kiếm sản phẩm"
                      className="w-full h-11 pl-10 pr-4 bg-white border border-[#DCDCD6] text-sm focus:outline-none focus:border-[#141413]"
                    />
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    aria-label="Sắp xếp sản phẩm"
                    className="h-11 px-3.5 bg-white border border-[#DCDCD6] text-sm text-[#141413] focus:outline-none focus:border-[#141413] cursor-pointer"
                  >
                    <option value="featured">Sắp xếp: Nổi bật</option>
                    <option value="price_asc">Giá: Thấp đến Cao</option>
                    <option value="price_desc">Giá: Cao đến Thấp</option>
                    <option value="rating_desc">Đánh giá cao nhất</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setShowFiltersMobile((v) => !v)}
                    className="sm:hidden h-11 px-4 bg-white border border-[#DCDCD6] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Bộ lọc nâng cao</span>
                  </button>
                </div>
              </div>

              {/* Filter Toolbar: Category Tabs + Material + Price + Stock */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Danh mục sản phẩm">
                  {PRODUCT_CATEGORIES.map((category) => {
                    const active = selectedCategory === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedCategory(category)}
                        className={`min-h-[40px] px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#141413] text-white'
                            : 'bg-[#EAEAE5] text-[#4A4A44] hover:text-[#141413]'
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>

                <div
                  className={`${
                    showFiltersMobile ? 'flex' : 'hidden sm:flex'
                  } flex-wrap items-center gap-3 pt-1`}
                >
                  <select
                    value={selectedMaterial}
                    onChange={(e) => setSelectedMaterial(e.target.value)}
                    aria-label="Lọc theo chất liệu"
                    className="h-10 px-3 bg-white border border-[#DCDCD6] text-xs font-medium text-[#141413] cursor-pointer"
                  >
                    {MATERIAL_FILTERS.map((mat) => (
                      <option key={mat} value={mat}>
                        {mat}
                      </option>
                    ))}
                  </select>

                  <select
                    value={priceRange}
                    onChange={(e) => setPriceRange(e.target.value as PriceRangeKey)}
                    aria-label="Lọc theo mức giá"
                    className="h-10 px-3 bg-white border border-[#DCDCD6] text-xs font-medium text-[#141413] cursor-pointer"
                  >
                    <option value="all">Mức giá: Tất cả</option>
                    <option value="under3m">Dưới 3.000.000₫</option>
                    <option value="3m_6m">3.000.000₫ – 6.000.000₫</option>
                    <option value="over6m">Trên 6.000.000₫</option>
                  </select>

                  <label className="h-10 px-3 bg-white border border-[#DCDCD6] text-xs font-medium text-[#141413] inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inStockOnly}
                      onChange={(e) => setInStockOnly(e.target.checked)}
                      className="accent-[#1B43D6]"
                    />
                    <span>Chỉ hiện sản phẩm còn hàng</span>
                  </label>

                  {(searchQuery ||
                    selectedCategory !== 'Tất cả' ||
                    selectedMaterial !== 'Tất cả chất liệu' ||
                    priceRange !== 'all' ||
                    inStockOnly) && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="h-10 px-3 text-xs font-medium text-[#1B43D6] hover:underline cursor-pointer"
                    >
                      Đặt lại bộ lọc
                    </button>
                  )}
                </div>
              </div>

              {/* Active Compare Bar */}
              {compareIds.length > 0 && (
                <div className="p-4 bg-white border border-[#1B43D6] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#1B43D6]">
                      Đang chọn so sánh ({compareIds.length}/3):
                    </span>
                    {compareIds.map((id) => {
                      const p = activeStoreProducts.find((item) => item.id === id);
                      return p ? (
                        <span key={id} className="text-[#141413]">
                          {p.name}
                        </span>
                      ) : null;
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareOpen(true)}
                      className="px-4 py-2 bg-[#1B43D6] text-white text-xs font-medium hover:bg-[#141413] transition-colors cursor-pointer"
                    >
                      Mở bảng so sánh
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareIds([])}
                      className="px-3 py-2 text-xs text-[#5A5A54] hover:text-[#141413] cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
              )}

              {/* Product Grid */}
              {filteredProducts.length === 0 ? (
                <div className="p-14 bg-white border border-[#DCDCD6] text-center space-y-3">
                  <p className="font-display text-2xl text-[#141413]">
                    Không tìm thấy sản phẩm phù hợp
                  </p>
                  <p className="text-sm text-[#5A5A54]">
                    Thử thay đổi từ khóa hoặc xóa bớt bộ lọc chất liệu, khoảng giá.
                  </p>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-5 py-2.5 bg-[#141413] text-white text-xs font-medium hover:bg-[#1B43D6] cursor-pointer"
                  >
                    Xem toàn bộ {activeStoreProducts.length} sản phẩm
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isWishlisted={wishlist.includes(product.id)}
                      isCompared={compareIds.includes(product.id)}
                      reviewStats={
                        reviewStatsByProduct.get(product.id) ?? {
                          avg: product.baseRating,
                          count: product.baseReviewCount,
                        }
                      }
                      onOpenDetail={handleOpenDetail}
                      onQuickAdd={(p, vid) => void handleAddToCart(p, vid, 1)}
                      onToggleWishlist={(pid) => void handleToggleWishlist(pid)}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>
              )}

              {/* Recently Viewed Compact Strip */}
              {recentProducts.length > 0 && (
                <div className="pt-6 border-t border-[#DCDCD6]">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-medium text-[#5A5A54]">Sản phẩm bạn vừa xem</p>
                    <button
                      type="button"
                      onClick={() => setRecentIds([])}
                      className="text-xs text-[#6B6B64] hover:text-[#141413] cursor-pointer"
                    >
                      Xóa lịch sử
                    </button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {recentProducts.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenDetail(item)}
                        className="p-3 bg-white border border-[#DCDCD6] hover:border-[#141413] text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#141413] truncate">{item.name}</p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#5A5A54]">
                            {formatVnd(item.price)}
                          </p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#6B6B64] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* SECTION 3: Craftsmanship & Provenance Contrast Band */}
            <section className="bg-[#141413] text-[#F4F4F1] border-t border-[#2A2A27]">
              <div className="mx-auto max-w-[1320px] px-4 sm:px-8 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12">
                <div className="lg:col-span-5 space-y-5">
                  <p className="text-xs tracking-wider text-[#A8A8A0]">
                    Triết lý xưởng &amp; Vật liệu bản địa
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold leading-tight text-white text-balance">
                    Không chạy theo sản xuất đại trà. Mỗi vật phẩm mang dấu vết của nhiệt độ và bàn tay thợ.
                  </h2>
                  <p className="text-sm text-[#C8C8C0] leading-relaxed">
                    Từ mẻ đất sét sa thạch nung khử 1.280°C tại Gia Lâm đến thanh gỗ óc chó ghép mộng rời tại xưởng Thủ Đức, chúng tôi công khai toàn bộ thông số kỹ thuật, xuất xứ phôi và bảo hành kết cấu dài hạn.
                  </p>
                  <blockquote className="pt-5 border-t border-[#2D2D2A] text-sm text-[#E5E5DF] space-y-2">
                    <p className="italic font-display text-lg">
                      “Ánh sáng từ đèn gốm Nori 01 và tỷ lệ mộng gỗ của HIÊN STUDIO giúp phòng khách căn hộ hoàn thiện đúng tinh thần tĩnh tại mà không cần trang trí thừa thãi.”
                    </p>
                    <footer className="text-xs text-[#A8A8A0]">
                      Trần Minh Quân · Kiến trúc sư chủ trì, Atelier Mộc &amp; Đá TP.HCM
                    </footer>
                  </blockquote>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {[
                    {
                      num: '01.',
                      title: 'Gốm nung khử 1.280°C',
                      body: 'Đất sét cao lanh pha khoáng sắt được nung thiếu oxy trong 18 giờ, tạo bề mặt lì chống thấm tự nhiên không cần phủ sơn công nghiệp.',
                    },
                    {
                      num: '02.',
                      title: 'Mộng gỗ không đinh vít',
                      body: 'Toàn bộ bàn và đôn gỗ sử dụng liên kết mộng âm dương truyền thống giúp gỗ giãn nở tự nhiên theo độ ẩm khí hậu nhiệt đới.',
                    },
                    {
                      num: '03.',
                      title: 'Kiểm định ánh sáng CRI ≥ 95',
                      body: 'Mỗi bộ đèn kiến trúc đều được đo quang thông và lắp dimmer vô cấp, tái hiện trung thực sắc độ da người và vật liệu nội thất.',
                    },
                  ].map((pillar) => (
                    <div
                      key={pillar.num}
                      className="p-6 border border-[#2D2D2A] bg-[#1B1B19] flex flex-col justify-between gap-4"
                    >
                      <div>
                        <p className="font-mono-tabular text-xs text-[#7E9BFF]">{pillar.num}</p>
                        <h3 className="mt-2 text-base font-semibold text-white">{pillar.title}</h3>
                      </div>
                      <p className="text-xs text-[#B8B8B0] leading-relaxed">{pillar.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* SECTION 4: Quiet Architectural Footer */}
      <footer className="bg-[#ECECE7] border-t border-[#DCDCD6]">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <p className="font-display text-2xl font-semibold text-[#141413]">HIÊN STUDIO</p>
            <p className="text-xs text-[#5A5A54] leading-relaxed max-w-sm">
              Showroom Sài Gòn: 42 Xuân Thủy, Thảo Điền, TP. Thủ Đức (09:30 – 20:00)
              <br />
              Showroom Hà Nội: 18 Lý Đạo Thành, Hoàn Kiếm (10:00 – 19:30)
            </p>
            <p className="font-mono-tabular text-xs text-[#4A4A44]">
              Hotline xưởng: 028 3898 2026 · studio@hienatelier.vn
            </p>
          </div>

          <div className="md:col-span-3 space-y-2 text-xs">
            <p className="font-semibold text-[#141413]">Truy cập nhanh</p>
            <ul className="space-y-2 text-[#5A5A54]">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPageMode('store');
                    setTimeout(() => {
                      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                    }, 40);
                  }}
                  className="hover:text-[#141413] cursor-pointer"
                >
                  Bộ sưu tập hiện hành
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setCompareOpen(true)}
                  className="hover:text-[#141413] cursor-pointer"
                >
                  Bảng so sánh thông số
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setAccountModal({ open: true, tab: 'orders' })}
                  className="hover:text-[#141413] cursor-pointer"
                >
                  Tra cứu &amp; Theo dõi đơn hàng
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPageMode('admin');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-[#141413] cursor-pointer"
                >
                  Trang quản trị xưởng
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <p className="text-xs font-semibold text-[#141413]">
              Nhận lịch ra lò &amp; catalogue kiến trúc
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newsletterEmail.trim()) return;
                setNewsletterDone(true);
                setNewsletterEmail('');
              }}
              className="flex gap-2"
            >
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="email@cuaban.vn"
                className="flex-1 h-10 px-3 bg-white border border-[#DCDCD6] text-xs focus:outline-none focus:border-[#141413]"
              />
              <button
                type="submit"
                className="h-10 px-4 bg-[#141413] text-white text-xs font-medium hover:bg-[#1B43D6] transition-colors cursor-pointer whitespace-nowrap"
              >
                Đăng ký
              </button>
            </form>
            {newsletterDone && (
              <p className="text-xs text-[#1B43D6]">
                Đã ghi nhận email. Catalogue PDF sẽ được gửi vào đầu mỗi đợt ra lò mới.
              </p>
            )}
          </div>
        </div>

        <div className="border-t border-[#DCDCD6] px-4 sm:px-8 py-4 mx-auto max-w-[1320px] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64645E]">
          <span>© 2026 HIÊN STUDIO. Bảo lưu mọi quyền thiết kế.</span>
          <span>Thanh toán hỗ trợ: COD · VietQR · Thẻ quốc tế</span>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <ProductDetailModal
        product={activeProduct?.product ?? null}
        initialVariantId={activeProduct?.variantId}
        reviews={allReviews}
        isWishlisted={activeProduct ? wishlist.includes(activeProduct.product.id) : false}
        isCompared={activeProduct ? compareIds.includes(activeProduct.product.id) : false}
        isSignedIn={Boolean(user)}
        userDisplayName={profile?.displayName || user?.displayName || 'Khách hàng'}
        onClose={() => setActiveProduct(null)}
        onAddToCart={(p, vid, qty) => void handleAddToCart(p, vid, qty)}
        onBuyNow={(p, vid, qty) => void handleBuyNow(p, vid, qty)}
        onToggleWishlist={(pid) => void handleToggleWishlist(pid)}
        onToggleCompare={handleToggleCompare}
        onSubmitReview={handleSubmitReview}
        onRequireSignIn={() => void handleSignIn()}
      />

      <CartDrawer
        open={cartOpen}
        products={activeStoreProducts}
        items={cart}
        appliedVoucher={appliedVoucher}
        shippingZone={shippingZone}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(entryId, qty) => void handleUpdateCartQty(entryId, qty)}
        onRemoveItem={(entryId) => void handleRemoveCartItem(entryId)}
        onApplyVoucher={setAppliedVoucher}
        onChangeShippingZone={setShippingZone}
        onProceedCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        products={activeStoreProducts}
        items={cart}
        appliedVoucher={appliedVoucher}
        shippingZone={shippingZone}
        profile={profile}
        isSignedIn={Boolean(user)}
        onClose={() => setCheckoutOpen(false)}
        onPlaceOrder={handlePlaceOrder}
        onSignIn={() => void handleSignIn()}
        onViewOrders={() => setAccountModal({ open: true, tab: 'orders' })}
      />

      <CompareModal
        open={compareOpen}
        allProducts={activeStoreProducts}
        compareIds={compareIds}
        onClose={() => setCompareOpen(false)}
        onRemoveCompare={(pid) => setCompareIds((prev) => prev.filter((id) => id !== pid))}
        onClearCompare={() => setCompareIds([])}
        onAddToCart={(p, vid) => void handleAddToCart(p, vid, 1)}
        onOpenDetail={(p) => handleOpenDetail(p)}
      />

      <AccountModal
        open={accountModal.open}
        initialTab={accountModal.tab}
        isSignedIn={Boolean(user)}
        isAdmin={isAdmin}
        userEmail={user?.email || ''}
        products={activeStoreProducts}
        profile={profile}
        wishlistIds={wishlist}
        orders={displayedOrders}
        onClose={() => setAccountModal((prev) => ({ ...prev, open: false }))}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onOpenAdminPage={() => {
          setPageMode('admin');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSaveProfile={handleSaveProfile}
        onCancelOrder={handleCancelOrder}
        onToggleWishlist={(pid) => void handleToggleWishlist(pid)}
        onAddToCart={(p, vid) => void handleAddToCart(p, vid, 1)}
        onOpenDetail={(p) => handleOpenDetail(p)}
      />

      {/* Non-intrusive Action Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-[#141413] text-white px-4 py-3 text-xs font-medium shadow-lg border border-[#2D2D2A] flex items-center gap-3"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Đóng thông báo"
            className="text-[#A8A8A0] hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
