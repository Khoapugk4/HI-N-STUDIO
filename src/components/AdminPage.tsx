import { ArrowLeft, Check, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatShortDate, formatVnd } from '../lib/format';
import type {
  OrderRecord,
  OrderStatus,
  Product,
  ProductCategory,
  ProductReview,
  ProductVariant,
} from '../types/store';

interface AdminPageProps {
  isSignedIn: boolean;
  isAdmin: boolean;
  userEmail: string;
  products: Product[];
  orders: OrderRecord[];
  reviews: ProductReview[];
  onSignIn: () => void;
  onBackToStore: () => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onSaveProductOverride: (product: Product) => Promise<void>;
  onDeleteReview: (reviewId: string) => Promise<void>;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chuẩn bị',
  SHIPPING: 'Đang giao hàng',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

export function AdminPage({
  isSignedIn,
  isAdmin,
  userEmail,
  products,
  orders,
  reviews,
  onSignIn,
  onBackToStore,
  onUpdateOrderStatus,
  onSaveProductOverride,
  onDeleteReview,
}: AdminPageProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'products' | 'reviews'>('orders');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Product editor state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [draftProduct, setDraftProduct] = useState<Product | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productNotice, setProductNotice] = useState<string | null>(null);

  // Create new product state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newCategory, setNewCategory] =
    useState<Exclude<ProductCategory, 'Tất cả'>>('Gốm thủ công');
  const [newPrice, setNewPrice] = useState('2500000');
  const [newVariantLabel, setNewVariantLabel] = useState('Phiên bản tiêu chuẩn');
  const [newVariantStock, setNewVariantStock] = useState('5');

  const kpis = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'CANCELLED');
    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const pendingCount = orders.filter(
      (o) => o.status === 'CONFIRMED' || o.status === 'PREPARING',
    ).length;
    const totalStock = products.reduce(
      (s, p) => s + p.variants.reduce((vs, v) => vs + v.stock, 0),
      0,
    );
    const lowStockVariants = products.reduce(
      (s, p) => s + p.variants.filter((v) => v.stock <= 3).length,
      0,
    );
    const avgRating =
      reviews.length > 0
        ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
        : 4.9;
    return {
      totalRevenue,
      totalOrders: orders.length,
      pendingCount,
      totalStock,
      lowStockVariants,
      reviewCount: reviews.length,
      avgRating,
    };
  }, [orders, products, reviews]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((ord) => {
      if (orderStatusFilter !== 'ALL' && ord.status !== orderStatusFilter) return false;
      if (q) {
        const hay = `${ord.orderCode} ${ord.customerName} ${ord.customerPhone} ${ord.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const startEditProduct = (product: Product) => {
    setEditingProductId(product.id);
    setDraftProduct(JSON.parse(JSON.stringify(product)) as Product);
    setProductNotice(null);
  };

  const handleSaveDraftProduct = async () => {
    if (!draftProduct) return;
    setSavingProduct(true);
    setProductNotice(null);
    try {
      await onSaveProductOverride(draftProduct);
      setEditingProductId(null);
      setDraftProduct(null);
      setProductNotice(`Đã cập nhật "${draftProduct.name}" lên Firestore.`);
    } catch {
      setProductNotice('Không thể lưu thay đổi sản phẩm. Vui lòng thử lại.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanSku = newSku.trim().toUpperCase();
    const numericPrice = Math.max(0, Number(newPrice) || 0);
    const numericStock = Math.max(0, Math.min(999, Math.round(Number(newVariantStock) || 0)));
    if (cleanName.length < 2 || cleanSku.length < 2) {
      setProductNotice('Vui lòng nhập đầy đủ mã SKU và tên sản phẩm.');
      return;
    }

    const id = `custom_${Date.now()}`;
    const created: Product = {
      id,
      sku: cleanSku,
      name: cleanName,
      subtitle: newSubtitle.trim() || 'Chế tác giới hạn tại xưởng HIÊN STUDIO',
      category: newCategory,
      price: numericPrice,
      editionNote: 'Mới mở bán',
      active: true,
      featuredRank: products.length + 1,
      materials: ['Gốm sa thạch'],
      dimensions: 'Theo tiêu chuẩn xưởng',
      weight: '2.0 kg',
      leadTime: 'Giao trong 2–4 ngày',
      careGuide: 'Lau khô bằng khăn mềm.',
      description: newSubtitle.trim() || 'Sản phẩm mới từ xưởng chế tác HIÊN STUDIO.',
      craftStory: 'Sản xuất thủ công theo đơn đặt hàng tại xưởng.',
      blueprintCode: 'ARCH-07',
      variants: [
        {
          id: `${id}_v1`,
          label: newVariantLabel.trim() || 'Phiên bản tiêu chuẩn',
          material: 'Hoàn thiện tiêu chuẩn',
          swatchHex: '#141413',
          priceDelta: 0,
          stock: numericStock,
        },
      ],
      specs: [{ label: 'Xuất xứ', value: 'HIÊN STUDIO' }],
      baseRating: 5.0,
      baseReviewCount: 0,
    };

    setSavingProduct(true);
    setProductNotice(null);
    try {
      await onSaveProductOverride(created);
      setShowCreateForm(false);
      setNewSku('');
      setNewName('');
      setNewSubtitle('');
      setProductNotice(`Đã thêm sản phẩm mới "${created.name}".`);
    } catch {
      setProductNotice('Không thể tạo sản phẩm mới.');
    } finally {
      setSavingProduct(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1320px] px-4 sm:px-8 py-8 sm:py-12 space-y-8">
      {/* Top Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCDCD6] pb-6">
        <div>
          <p className="font-mono-tabular text-xs text-[#1B43D6]">
            TRUNG TÂM ĐIỀU HÀNH XƯỞNG · QUẢN TRỊ VIÊN
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#141413]">
            Trang Quản Trị HIÊN STUDIO
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackToStore}
          className="h-10 px-4 border border-[#141413] bg-white text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-white transition-colors inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại cửa hàng</span>
        </button>
      </div>

      {/* Auth / Role Gate */}
      {!isAdmin ? (
        <div className="bg-white border border-[#DCDCD6] p-8 sm:p-12 max-w-2xl space-y-4">
          <div className="flex items-center gap-3 text-[#1B43D6]">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h2 className="font-display text-2xl font-semibold text-[#141413]">
              Yêu cầu quyền Quản trị viên
            </h2>
          </div>
          {!isSignedIn ? (
            <p className="text-sm text-[#5A5A54] leading-relaxed">
              Vui lòng đăng nhập bằng tài khoản Google quản trị (
              <span className="font-mono-tabular text-[#141413]">traigautchin1983@gmail.com</span>
              ) để truy cập doanh thu, điều phối đơn hàng, cập nhật tồn kho và kiểm duyệt đánh giá.
            </p>
          ) : (
            <p className="text-sm text-[#5A5A54] leading-relaxed">
              Tài khoản hiện tại (<span className="font-mono-tabular">{userEmail}</span>) không có quyền quản trị xưởng. Vui lòng chuyển sang tài khoản{' '}
              <span className="font-mono-tabular text-[#141413]">traigautchin1983@gmail.com</span>.
            </p>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 bg-[#141413] text-white text-xs font-medium hover:bg-[#1B43D6] transition-colors cursor-pointer"
            >
              Đăng nhập tài khoản Quản trị
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="px-5 py-2.5 border border-[#DCDCD6] bg-[#F4F4F1] text-xs font-medium text-[#141413] cursor-pointer"
            >
              Về trang bán hàng
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DCDCD6] bg-white divide-y lg:divide-y-0 sm:divide-x divide-[#DCDCD6]">
            <div className="p-5">
              <p className="text-xs text-[#5A5A54]">Doanh thu ghi nhận</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413]">
                {formatVnd(kpis.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-[#5A5A54]">Loại trừ đơn đã hủy</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#5A5A54]">Tổng đơn hàng</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413]">
                {kpis.totalOrders}
              </p>
              <p className="mt-1 text-xs text-[#1B43D6]">
                {kpis.pendingCount} đơn đang chờ xử lý
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#5A5A54]">Tồn kho toàn xưởng</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413]">
                {kpis.totalStock} sản phẩm
              </p>
              <p className="mt-1 text-xs text-[#5A5A54]">
                {kpis.lowStockVariants} phiên bản sắp hết (≤ 3)
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#5A5A54]">Đánh giá khách hàng</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-[#141413]">
                ★ {kpis.avgRating.toFixed(1)}
              </p>
              <p className="mt-1 text-xs text-[#5A5A54]">
                {kpis.reviewCount} nhận xét công khai
              </p>
            </div>
          </div>

          {/* Admin Section Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#DCDCD6] pb-3">
            {(
              [
                { id: 'orders', label: `Quản lý đơn hàng (${orders.length})` },
                { id: 'products', label: `Sản phẩm & Tồn kho (${products.length})` },
                { id: 'reviews', label: `Kiểm duyệt đánh giá (${reviews.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-[#141413] text-white'
                    : 'bg-[#EAEAE5] text-[#4A4A44] hover:text-[#141413]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-[#6B6B64] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Tìm mã đơn, tên khách, SĐT..."
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#DCDCD6] text-xs focus:outline-none focus:border-[#141413]"
                  />
                </div>
                <select
                  value={orderStatusFilter}
                  onChange={(e) =>
                    setOrderStatusFilter(e.target.value as 'ALL' | OrderStatus)
                  }
                  className="h-10 px-3 bg-white border border-[#DCDCD6] text-xs font-medium cursor-pointer"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="CONFIRMED">Đã xác nhận</option>
                  <option value="PREPARING">Đang chuẩn bị</option>
                  <option value="SHIPPING">Đang giao hàng</option>
                  <option value="DELIVERED">Đã giao</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="bg-white border border-[#DCDCD6] p-10 text-center text-sm text-[#5A5A54]">
                  Chưa có đơn hàng phù hợp với bộ lọc.
                </div>
              ) : (
                <div className="bg-white border border-[#DCDCD6] divide-y divide-[#ECECE7]">
                  {filteredOrders.map((ord) => {
                    const expanded = expandedOrderId === ord.id;
                    return (
                      <div key={ord.id} className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono-tabular font-semibold text-[#141413]">
                                #{ord.orderCode}
                              </span>
                              <span className="text-[#8A8A82]">·</span>
                              <span className="text-[#5A5A54]">
                                {formatShortDate(ord.createdAtIso)}
                              </span>
                              <span className="text-[#8A8A82]">·</span>
                              <span className="text-[#5A5A54]">{ord.paymentMethod}</span>
                            </div>
                            <p className="text-sm font-medium text-[#141413]">
                              {ord.customerName} —{' '}
                              <span className="font-mono-tabular text-[#5A5A54]">
                                {ord.customerPhone}
                              </span>
                            </p>
                            <p className="text-xs text-[#5A5A54]">
                              {ord.shippingAddress}, {ord.city}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <span className="font-mono-tabular text-base font-semibold text-[#141413]">
                              {formatVnd(ord.totalAmount)}
                            </span>
                            <select
                              value={ord.status}
                              onChange={(e) =>
                                void onUpdateOrderStatus(ord.id, e.target.value as OrderStatus)
                              }
                              className="h-9 px-3 border border-[#141413] bg-[#F4F4F1] text-xs font-medium cursor-pointer"
                            >
                              {Object.entries(STATUS_LABELS).map(([k, label]) => (
                                <option key={k} value={k}>
                                  {label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId(expanded ? null : ord.id)
                              }
                              className="h-9 px-3 border border-[#DCDCD6] text-xs font-medium hover:border-[#141413] cursor-pointer"
                            >
                              {expanded ? 'Thu gọn' : `Chi tiết (${ord.items.length})`}
                            </button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="pt-3 border-t border-[#ECECE7] space-y-2 text-xs bg-[#F9F9F7] p-4">
                            {ord.items.map((item) => (
                              <div
                                key={`${item.productId}-${item.variantId}`}
                                className="flex justify-between gap-4"
                              >
                                <span>
                                  {item.sku} · {item.name} ({item.variantLabel}) ×{' '}
                                  {item.quantity}
                                </span>
                                <span className="font-mono-tabular">
                                  {formatVnd(item.unitPrice * item.quantity)}
                                </span>
                              </div>
                            ))}
                            {ord.note && (
                              <p className="text-[#5A5A54] pt-2 border-t border-[#E5E5DF]">
                                Ghi chú: {ord.note}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PRODUCTS & INVENTORY */}
          {activeTab === 'products' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#5A5A54]">
                  Chỉnh sửa giá bán, tồn kho từng phiên bản hoặc thêm sản phẩm mới trực tiếp vào cửa hàng.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateForm((v) => !v)}
                  className="h-10 px-4 bg-[#1B43D6] text-white text-xs font-medium hover:bg-[#141413] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showCreateForm ? 'Đóng biểu mẫu' : 'Thêm sản phẩm mới'}</span>
                </button>
              </div>

              {productNotice && (
                <div className="p-3 bg-white border border-[#1B43D6] text-xs text-[#1B43D6]">
                  {productNotice}
                </div>
              )}

              {showCreateForm && (
                <form
                  onSubmit={handleCreateProduct}
                  className="bg-white border border-[#141413] p-6 space-y-4"
                >
                  <h3 className="font-display text-2xl font-semibold text-[#141413]">
                    Thêm tác phẩm mới vào danh mục
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Mã SKU *
                      </label>
                      <input
                        type="text"
                        required
                        value={newSku}
                        onChange={(e) => setNewSku(e.target.value)}
                        maxLength={32}
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Tên sản phẩm *
                      </label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        maxLength={120}
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Danh mục
                      </label>
                      <select
                        value={newCategory}
                        onChange={(e) =>
                          setNewCategory(
                            e.target.value as Exclude<ProductCategory, 'Tất cả'>,
                          )
                        }
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm bg-white"
                      >
                        <option value="Đèn kiến trúc">Đèn kiến trúc</option>
                        <option value="Gốm thủ công">Gốm thủ công</option>
                        <option value="Nội thất gỗ">Nội thất gỗ</option>
                        <option value="Vật phẩm bàn trà">Vật phẩm bàn trà</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Giá bán (VND) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Tên phiên bản mặc định
                      </label>
                      <input
                        type="text"
                        value={newVariantLabel}
                        onChange={(e) => setNewVariantLabel(e.target.value)}
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                        Tồn kho ban đầu
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newVariantStock}
                        onChange={(e) => setNewVariantStock(e.target.value)}
                        className="w-full h-10 px-3 border border-[#DCDCD6] text-sm font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5A5A54] mb-1">
                      Mô tả ngắn
                    </label>
                    <input
                      type="text"
                      value={newSubtitle}
                      onChange={(e) => setNewSubtitle(e.target.value)}
                      maxLength={200}
                      className="w-full h-10 px-3 border border-[#DCDCD6] text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="h-10 px-5 bg-[#141413] text-white text-xs font-medium hover:bg-[#1B43D6] cursor-pointer disabled:opacity-50"
                  >
                    {savingProduct ? 'Đang lưu...' : 'Tạo sản phẩm'}
                  </button>
                </form>
              )}

              <div className="bg-white border border-[#DCDCD6] divide-y divide-[#ECECE7]">
                {products.map((product) => {
                  const isEditing = editingProductId === product.id && draftProduct;
                  return (
                    <div key={product.id} className="p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[#5A5A54]">
                            <span className="font-mono-tabular">{product.sku}</span>
                            <span>·</span>
                            <span>{product.category}</span>
                            {product.active === false && (
                              <>
                                <span>·</span>
                                <span className="text-red-700 font-medium">Đang ẩn</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-[#141413]">
                            {product.name}
                          </h3>
                        </div>

                        <div className="flex items-center gap-4">
                          <span className="font-mono-tabular text-sm font-semibold text-[#141413]">
                            {formatVnd(product.price)}
                          </span>
                          {!isEditing ? (
                            <button
                              type="button"
                              onClick={() => startEditProduct(product)}
                              className="h-9 px-3.5 border border-[#141413] text-xs font-medium hover:bg-[#141413] hover:text-white transition-colors cursor-pointer"
                            >
                              Chỉnh sửa
                            </button>
                          ) : (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={savingProduct}
                                onClick={() => void handleSaveDraftProduct()}
                                className="h-9 px-3.5 bg-[#1B43D6] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Lưu</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProductId(null);
                                  setDraftProduct(null);
                                }}
                                className="h-9 px-3 border border-[#DCDCD6] text-xs cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {isEditing && draftProduct ? (
                        <div className="p-4 bg-[#F9F9F7] border border-[#DCDCD6] space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-xs text-[#5A5A54] mb-1">Tên sản phẩm</label>
                              <input
                                type="text"
                                value={draftProduct.name}
                                onChange={(e) =>
                                  setDraftProduct({ ...draftProduct, name: e.target.value })
                                }
                                className="w-full h-9 px-3 bg-white border border-[#DCDCD6] text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-[#5A5A54] mb-1">Giá gốc (VND)</label>
                              <input
                                type="number"
                                min={0}
                                value={draftProduct.price}
                                onChange={(e) =>
                                  setDraftProduct({
                                    ...draftProduct,
                                    price: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-full h-9 px-3 bg-white border border-[#DCDCD6] text-xs font-mono-tabular"
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-[#5A5A54] mb-1">Nhãn ghi chú</label>
                              <input
                                type="text"
                                value={draftProduct.editionNote || ''}
                                onChange={(e) =>
                                  setDraftProduct({
                                    ...draftProduct,
                                    editionNote: e.target.value,
                                  })
                                }
                                className="w-full h-9 px-3 bg-white border border-[#DCDCD6] text-xs"
                              />
                            </div>
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draftProduct.active !== false}
                              onChange={(e) =>
                                setDraftProduct({
                                  ...draftProduct,
                                  active: e.target.checked,
                                })
                              }
                              className="accent-[#1B43D6]"
                            />
                            <span>Hiển thị sản phẩm trên trang bán hàng</span>
                          </label>

                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#141413]">
                              Tồn kho &amp; giá chênh lệch theo phiên bản
                            </p>
                            {draftProduct.variants.map((v: ProductVariant, idx: number) => (
                              <div
                                key={v.id}
                                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center bg-white p-2.5 border border-[#E5E5DF] text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-4 h-4 border border-[#B0B0A8] shrink-0"
                                    style={{ backgroundColor: v.swatchHex }}
                                  />
                                  <span className="font-medium truncate">{v.label}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[#5A5A54] shrink-0">Chênh lệch:</span>
                                  <input
                                    type="number"
                                    value={v.priceDelta}
                                    onChange={(e) => {
                                      const nextVariants = [...draftProduct.variants];
                                      nextVariants[idx] = {
                                        ...v,
                                        priceDelta: Number(e.target.value) || 0,
                                      };
                                      setDraftProduct({
                                        ...draftProduct,
                                        variants: nextVariants,
                                      });
                                    }}
                                    className="w-full h-8 px-2 border border-[#DCDCD6] font-mono-tabular"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[#5A5A54] shrink-0">Tồn kho:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    value={v.stock}
                                    onChange={(e) => {
                                      const nextVariants = [...draftProduct.variants];
                                      nextVariants[idx] = {
                                        ...v,
                                        stock: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                      };
                                      setDraftProduct({
                                        ...draftProduct,
                                        variants: nextVariants,
                                      });
                                    }}
                                    className="w-24 h-8 px-2 border border-[#DCDCD6] font-mono-tabular"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-4 text-xs text-[#5A5A54]">
                          {product.variants.map((v) => (
                            <span key={v.id} className="font-mono-tabular">
                              {v.label}: {v.stock}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: REVIEWS MODERATION */}
          {activeTab === 'reviews' && (
            <div className="bg-white border border-[#DCDCD6] divide-y divide-[#ECECE7]">
              {reviews.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5A5A54]">
                  Chưa có đánh giá mới từ khách hàng trên hệ thống.
                </div>
              ) : (
                reviews.map((rev) => {
                  const prod = products.find((p) => p.id === rev.productId);
                  return (
                    <div
                      key={rev.id}
                      className="p-5 flex flex-wrap items-start justify-between gap-4"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5A54]">
                          <span className="font-semibold text-[#141413]">{rev.authorName}</span>
                          <span>·</span>
                          <span>{prod?.name || rev.productId}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">★ {rev.rating}/5</span>
                          <span>·</span>
                          <span className="font-mono-tabular">
                            {formatShortDate(rev.createdAtIso)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#141413]">{rev.title}</p>
                        <p className="text-xs text-[#4A4A44] leading-relaxed">{rev.comment}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteReview(rev.id)}
                        className="h-9 px-3 border border-[#DCDCD6] text-xs text-[#5A5A54] hover:text-red-700 hover:border-red-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
