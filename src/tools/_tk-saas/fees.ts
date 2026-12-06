// Published standard fees of payment providers, as listed on their pricing pages. Checked 2026-12-06.
// Fees change and many businesses have negotiated rates; the tool lets every number be edited.

export const FEES_CHECKED = "2026-12-06";

export type FeeMethod = {
  id: string;
  provider: string;
  /** Short method label key in the tool strings (t). */
  key: string;
  pct: number; // percent of the charge, e.g. 2.9
  fixed: number; // fixed fee per charge, in `currency`
  currency: string;
  /** Tax charged on the fee itself (Razorpay: 18% GST). */
  feeTax?: number;
  /** Extra percent for international cards / currency conversion, shown as options. */
  intl?: number;
  fx?: number;
  /** Merchant of record: the provider also handles sales tax / VAT. */
  mor?: boolean;
  source: string;
};

export const METHODS: FeeMethod[] = [
  { id: "stripe-card", provider: "Stripe", key: "mStripeCard", pct: 2.9, fixed: 0.3, currency: "USD", intl: 1.5, fx: 1, source: "stripe.com/us/pricing" },
  { id: "paypal-checkout", provider: "PayPal", key: "mPaypalCheckout", pct: 3.49, fixed: 0.49, currency: "USD", intl: 1.5, source: "paypal.com/us/business/paypal-business-fees (updated 2026-11-23)" },
  { id: "paypal-card", provider: "PayPal", key: "mPaypalCard", pct: 2.99, fixed: 0.49, currency: "USD", intl: 1.5, source: "paypal.com/us/business/paypal-business-fees (updated 2026-11-23)" },
  { id: "paddle", provider: "Paddle", key: "mPaddle", pct: 5, fixed: 0.5, currency: "USD", mor: true, source: "paddle.com/pricing" },
  { id: "lemon-squeezy", provider: "Lemon Squeezy", key: "mLemon", pct: 5, fixed: 0.5, currency: "USD", mor: true, source: "lemonsqueezy.com/pricing" },
  { id: "razorpay", provider: "Razorpay", key: "mRazorpay", pct: 2, fixed: 0, currency: "INR", feeTax: 18, source: "razorpay.com/pricing" },
  { id: "razorpay-intl", provider: "Razorpay", key: "mRazorpayIntl", pct: 3, fixed: 0, currency: "INR", feeTax: 18, source: "razorpay.com/pricing (up to 3%)" },
];

export type FeeParams = { pct: number; fixed: number; feeTax: number };

/** Fee on a charge of `amount`: (pct% x amount + fixed), plus tax on the fee. */
export function feeOn(amount: number, p: FeeParams): number {
  return (amount * (p.pct / 100) + p.fixed) * (1 + p.feeTax / 100);
}

/** Amount to charge so that `net` is left after the fee (inverse of feeOn). NaN when the fee is 100% or more. */
export function grossFor(net: number, p: FeeParams): number {
  const k = 1 + p.feeTax / 100;
  const rate = (p.pct / 100) * k;
  if (rate >= 1) return NaN;
  return (net + p.fixed * k) / (1 - rate);
}
