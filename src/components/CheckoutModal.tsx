import { CheckCircle2, CreditCard, Landmark, Truck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  evaluateVoucher,
  FREE_SHIPPING_THRESHOLD,
  formatVnd,
  generateOrderCode,
} from '../lib/format';
import type {
  CartEntry,
  OrderLineItem,
  OrderRecord,
  PaymentMethod,
  Product,
  UserProfileData,
} from '../types/store';

interface CheckoutModalProps {
  open: boolean;
  products: Product[];
  items: CartEntry[];
  appliedVoucher: string;
  shippingZone: 'urban' | 'province';
  profile: UserProfileData | null;
  isSignedIn: boolean;
  onClose: () => void;
  onPlaceOrder: (payload: {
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
  }) => Promise<OrderRecord>;
  onSignIn: () => void;
  onViewOrders: () => void;
}

export function CheckoutModal({
  open,
  products,
  items,
  appliedVoucher,
  shippingZone,
  profile,
  isSignedIn,
  onClose,
  onPlaceOrder,
  onSignIn,
  onViewOrders,
}: CheckoutModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState('');
  const [note, setNote] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setErrorMsg(null);
    setConfirmedOrder(null);
    if (profile) {
      setCustomerName(profile.displayName || '');
      setCustomerPhone(profile.phone || '');
      setShippingAddress(profile.defaultAddress || '');
      setCity(profile.defaultCity || '');
    } else {
      setCustomerName('');
      setCustomerPhone('');
      setShippingAddress('');
      setCity('');
    }
  }, [open, profile]);

  if (!open) return null;

  const lineItems: OrderLineItem[] = items
    .map((entry) => {
      const product = products.find((p) => p.id === entry.productId);
      if (!product) return null;
      const variant =
        product.variants.find((v) => v.id === entry.variantId) ?? product.variants[0];
      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        unitPrice: product.price + variant.priceDelta,
        quantity: entry.quantity,
        image: product.image,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal = lineItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const baseShipping =
    subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : shippingZone === 'urban' ? 45000 : 85000;
  const voucherEval = appliedVoucher
    ? evaluateVoucher(appliedVoucher, subtotal, baseShipping)
    : { valid: false, code: '', discountAmount: 0, shippingOverride: null, message: '' };
  const discountAmount = voucherEval.valid ? voucherEval.discountAmount : 0;
  const shippingFee =
    voucherEval.valid && voucherEval.shippingOverride !== null
      ? voucherEval.shippingOverride
      : baseShipping;
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);

  const handleNextToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (customerName.trim().length < 2) {
      setErrorMsg('Vui lòng nhập họ và tên người nhận.');
      return;
    }
    if (customerPhone.trim().length < 8) {
      setErrorMsg('Vui lòng nhập số điện thoại hợp lệ (tối thiểu 8 chữ số).');
      return;
    }
    if (shippingAddress.trim().length < 5 || city.trim().length < 2) {
      setErrorMsg('Vui lòng nhập đầy đủ địa chỉ nhận hàng và tỉnh/thành phố.');
      return;
    }
    setErrorMsg(null);
    setStep(2);
  };

  const handleConfirmOrder = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await onPlaceOrder({
        orderCode: generateOrderCode(),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        shippingAddress: shippingAddress.trim(),
        city: city.trim(),
        note: note.trim(),
        paymentMethod,
        voucherCode: voucherEval.valid ? voucherEval.code : '',
        subtotal,
        discountAmount,
        shippingFee,
        totalAmount,
        items: lineItems,
        saveAsDefault,
      });
      setConfirmedOrder(created);
      setStep(3);
    } catch {
      setErrorMsg('Không thể tạo đơn hàng. Vui lòng kiểm tra thông tin và thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Thanh toán đơn hàng"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-auto max-w-[1000px] my-4 sm:my-10 bg-[#F4F4F1] border border-[#DCDCD6] shadow-2xl">
        {/* Top Bar */}
        <div className="px-6 py-4 bg-white border-b border-[#DCDCD6] flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <h2 className="font-display text-2xl font-semibold text-[#141413]">
              Thanh toán
            </h2>
            <div className="hidden sm:flex items-center gap-3 text-xs text-[#5A5A54]">
              <span className={step === 1 ? 'text-[#1B43D6] font-semibold' : ''}>
                01. Giao hàng
              </span>
              <span aria-hidden="true">/</span>
              <span className={step === 2 ? 'text-[#1B43D6] font-semibold' : ''}>
                02. Thanh toán
              </span>
              <span aria-hidden="true">/</span>
              <span className={step === 3 ? 'text-[#1B43D6] font-semibold' : ''}>
                03. Xác nhận
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh toán"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-[#DCDCD6] hover:border-[#141413] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 3: Confirmation Receipt */}
        {step === 3 && confirmedOrder ? (
          <div className="p-6 sm:p-10 bg-white space-y-6">
            <div className="flex items-start gap-4 pb-6 border-b border-[#DCDCD6]">
              <CheckCircle2 className="w-8 h-8 text-[#1B43D6] shrink-0 mt-1" />
              <div>
                <p className="font-mono-tabular text-xs text-[#1B43D6]">
                  ĐƠN HÀNG #{confirmedOrder.orderCode} ĐÃ ĐƯỢC XÁC NHẬN
                </p>
                <h3 className="mt-1 font-display text-3xl font-semibold text-[#141413]">
                  Cảm ơn {confirmedOrder.customerName} đã đặt hàng tại HIÊN STUDIO
                </h3>
                <p className="mt-2 text-sm text-[#5A5A54]">
                  Xưởng đang kiểm tra sản phẩm và đóng gói thùng bảo vệ. Trạng thái hiện tại: Đã xác nhận — Chuẩn bị xuất xưởng.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="border border-[#DCDCD6] p-5 space-y-2 bg-[#F9F9F7]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5A5A54]">
                  Thông tin nhận hàng
                </p>
                <p className="font-medium text-[#141413]">{confirmedOrder.customerName}</p>
                <p className="font-mono-tabular text-[#5A5A54]">{confirmedOrder.customerPhone}</p>
                <p className="text-[#5A5A54]">
                  {confirmedOrder.shippingAddress}, {confirmedOrder.city}
                </p>
                <p className="text-xs text-[#5A5A54] pt-2 border-t border-[#E5E5DF]">
                  Phương thức:{' '}
                  {confirmedOrder.paymentMethod === 'COD'
                    ? 'Thanh toán khi nhận hàng (COD)'
                    : confirmedOrder.paymentMethod === 'BANK_TRANSFER'
                      ? 'Chuyển khoản VietQR'
                      : 'Thẻ thanh toán'}
                </p>
              </div>

              <div className="border border-[#DCDCD6] p-5 space-y-2 bg-[#F9F9F7]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5A5A54]">
                  Tổng kết đơn hàng
                </p>
                {confirmedOrder.items.map((item) => (
                  <div
                    key={`${item.productId}-${item.variantId}`}
                    className="flex justify-between text-xs text-[#3A3A35]"
                  >
                    <span>
                      {item.name} ({item.variantLabel}) × {item.quantity}
                    </span>
                    <span className="font-mono-tabular">
                      {formatVnd(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="pt-2 border-t border-[#DCDCD6] flex justify-between font-semibold text-[#141413]">
                  <span>Tổng thanh toán</span>
                  <span className="font-mono-tabular">{formatVnd(confirmedOrder.totalAmount)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewOrders();
                }}
                className="px-5 py-2.5 bg-[#141413] text-white text-sm font-medium hover:bg-[#1B43D6] transition-colors cursor-pointer"
              >
                Theo dõi đơn hàng
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 border border-[#DCDCD6] bg-white text-sm font-medium text-[#141413] hover:border-[#141413] cursor-pointer"
              >
                Quay lại cửa hàng
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Form */}
            <div className="lg:col-span-7 p-6 sm:p-8 bg-white border-b lg:border-b-0 lg:border-r border-[#DCDCD6]">
              {!isSignedIn && (
                <div className="mb-6 p-4 border border-[#DCDCD6] bg-[#F4F4F1] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#3A3A35]">
                    Đăng nhập bằng Google để lưu đơn hàng lên đám mây và theo dõi trực tuyến mọi thiết bị.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3.5 py-2 bg-[#141413] text-white text-xs font-medium hover:bg-[#1B43D6] cursor-pointer whitespace-nowrap"
                  >
                    Đăng nhập nhanh
                  </button>
                </div>
              )}

              {step === 1 && (
                <form onSubmit={handleNextToPayment} autoComplete="off" className="space-y-4">
                  <h3 className="font-display text-2xl font-semibold text-[#141413]">
                    01. Địa chỉ giao hàng
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#3A3A35] mb-1.5">
                        Họ và tên người nhận *
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="off"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        maxLength={100}
                        className="w-full h-11 px-3 border border-[#DCDCD6] text-sm focus:outline-none focus:border-[#141413]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#3A3A35] mb-1.5">
                        Số điện thoại *
                      </label>
                      <input
                        type="tel"
                        required
                        autoComplete="off"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        maxLength={24}
                        className="w-full h-11 px-3 border border-[#DCDCD6] text-sm font-mono-tabular focus:outline-none focus:border-[#141413]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#3A3A35] mb-1.5">
                      Địa chỉ chi tiết *
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      maxLength={260}
                      className="w-full h-11 px-3 border border-[#DCDCD6] text-sm focus:outline-none focus:border-[#141413]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#3A3A35] mb-1.5">
                        Tỉnh / Thành phố *
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="off"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        maxLength={80}
                        className="w-full h-11 px-3 border border-[#DCDCD6] text-sm focus:outline-none focus:border-[#141413]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#3A3A35] mb-1.5">
                        Ghi chú giao hàng
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        maxLength={300}
                        className="w-full h-11 px-3 border border-[#DCDCD6] text-sm focus:outline-none focus:border-[#141413]"
                      />
                    </div>
                  </div>

                  {isSignedIn && (
                    <label className="flex items-center gap-2 text-xs text-[#5A5A54] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={saveAsDefault}
                        onChange={(e) => setSaveAsDefault(e.target.checked)}
                        className="accent-[#1B43D6]"
                      />
                      <span>Lưu làm địa chỉ giao hàng mặc định cho lần mua sau</span>
                    </label>
                  )}

                  {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

                  <button
                    type="submit"
                    className="w-full h-11 bg-[#141413] text-white text-sm font-medium hover:bg-[#1B43D6] transition-colors cursor-pointer"
                  >
                    Tiếp tục chọn thanh toán
                  </button>
                </form>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-2xl font-semibold text-[#141413]">
                      02. Phương thức thanh toán
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs text-[#1B43D6] underline underline-offset-2 cursor-pointer"
                    >
                      Sửa địa chỉ
                    </button>
                  </div>

                  <div className="space-y-3">
                    {(
                      [
                        {
                          id: 'COD' as const,
                          title: 'Thanh toán khi nhận hàng (COD)',
                          desc: 'Kiểm tra ngoại quan thùng gỗ/hộp đóng gói trước khi thanh toán trực tiếp cho đơn vị vận chuyển.',
                          Icon: Truck,
                        },
                        {
                          id: 'BANK_TRANSFER' as const,
                          title: 'Chuyển khoản ngân hàng / VietQR',
                          desc: 'Chuyển khoản nhanh 24/7 theo mã đơn hàng. Đơn hàng được ưu tiên xuất xưởng trong ngày.',
                          Icon: Landmark,
                        },
                        {
                          id: 'CARD' as const,
                          title: 'Thẻ tín dụng / Thẻ ghi nợ nội địa',
                          desc: 'Hỗ trợ Visa, Mastercard, Napas với hóa đơn điện tử VAT xuất theo yêu cầu.',
                          Icon: CreditCard,
                        },
                      ]
                    ).map(({ id, title, desc, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPaymentMethod(id)}
                        className={`w-full p-4 border text-left flex items-start gap-3.5 transition-colors cursor-pointer ${
                          paymentMethod === id
                            ? 'border-[#141413] bg-[#F4F4F1]'
                            : 'border-[#DCDCD6] bg-white hover:border-[#8A8A82]'
                        }`}
                      >
                        <Icon className="w-5 h-5 text-[#141413] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-[#141413]">{title}</p>
                          <p className="mt-1 text-xs text-[#5A5A54] leading-relaxed">{desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'BANK_TRANSFER' && (
                    <div className="p-4 border border-[#DCDCD6] bg-[#F9F9F7] text-xs space-y-1">
                      <p className="font-semibold text-[#141413]">
                        Thông tin thụ hưởng HIÊN STUDIO
                      </p>
                      <p className="font-mono-tabular text-[#3A3A35]">
                        Techcombank · STK: 1903 8868 2026 · HIEN STUDIO ATELIER
                      </p>
                      <p className="text-[#5A5A54]">
                        Nội dung chuyển khoản sẽ được đính kèm theo mã đơn hàng sau khi xác nhận.
                      </p>
                    </div>
                  )}

                  {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmOrder}
                    className="w-full h-12 bg-[#1B43D6] text-white text-sm font-medium hover:bg-[#141413] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {submitting
                      ? 'Đang xử lý đơn hàng...'
                      : `Xác nhận đặt hàng · ${formatVnd(totalAmount)}`}
                  </button>
                </div>
              )}
            </div>

            {/* Right Order Summary */}
            <div className="lg:col-span-5 p-6 sm:p-8 bg-[#F4F4F1] space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5A5A54]">
                Tóm tắt đơn hàng ({lineItems.reduce((s, i) => s + i.quantity, 0)} sản phẩm)
              </h3>
              <div className="divide-y divide-[#DCDCD6] max-h-72 overflow-y-auto">
                {lineItems.map((item) => (
                  <div
                    key={`${item.productId}-${item.variantId}`}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#141413] truncate">{item.name}</p>
                      <p className="text-[#5A5A54]">
                        {item.variantLabel} × {item.quantity}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-[#141413] shrink-0">
                      {formatVnd(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-[#DCDCD6] space-y-2 text-sm">
                <div className="flex justify-between text-[#5A5A54]">
                  <span>Tạm tính</span>
                  <span className="font-mono-tabular">{formatVnd(subtotal)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-[#1B43D6]">
                    <span>Giảm giá ({voucherEval.code})</span>
                    <span className="font-mono-tabular">-{formatVnd(discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#5A5A54]">
                  <span>Phí vận chuyển</span>
                  <span className="font-mono-tabular">
                    {shippingFee === 0 ? 'Miễn phí' : formatVnd(shippingFee)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#DCDCD6] flex justify-between font-semibold text-[#141413]">
                  <span>Tổng cộng</span>
                  <span className="font-mono-tabular text-lg">{formatVnd(totalAmount)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
