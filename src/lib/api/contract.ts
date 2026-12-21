/**
 * Alihome API contract — the endpoints the frontend needs from the backend.
 *
 * Every store action in `src/lib/store.tsx` maps to one endpoint below (see `storeAction`).
 * Request/response bodies reuse the domain types in `src/lib/data/types.ts`, so the backend can
 * return exactly what the screens already render. All money is in kobo-free naira integers (₦45,000 = 45000).
 * Auth: `Authorization: Bearer <access token>` after OTP login; role is "customer" | "provider" | "admin".
 */

import type {
  Address,
  Booking,
  Complaint,
  DisputeDecision,
  DisputeWant,
  Customer,
  ID,
  ISO,
  Message,
  Notification,
  ProviderAccount,
  ProviderApplication,
  ProviderService,
  Review,
  Thread,
  WalletTx,
} from "@/lib/data/types";

type Role = "customer" | "provider" | "admin";
type Page<T> = { items: T[]; nextCursor: string | null };

export type Endpoint<Req, Res> = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  role: Role | "public";
  storeAction?: string;
  notes?: string;
  /** Type-only markers so request/response shapes stay attached to the endpoint. */
  _req?: Req;
  _res?: Res;
};

const e = <Req, Res>(x: Omit<Endpoint<Req, Res>, "_req" | "_res">) => x as Endpoint<Req, Res>;

export const API = {
  /* ---------- auth (phone + OTP; email OTP as fallback) ---------- */
  requestOtp: e<{ phone?: string; email?: string; role: "customer" | "provider" }, { sent: true; retryAfterSec: number }>({ method: "POST", path: "/auth/otp", role: "public", notes: "Send 6-digit code by SMS (Termii/Twilio) or email. Rate-limit per number." }),
  verifyOtp: e<{ phone?: string; email?: string; code: string; name?: string; role: "customer" | "provider" }, { accessToken: string; refreshToken: string; user: Customer | ProviderAccount; isNew: boolean }>({ method: "POST", path: "/auth/verify", role: "public", storeAction: "signIn / providerSignIn" }),
  googleSignIn: e<{ idToken: string }, { accessToken: string; refreshToken: string; user: Customer }>({ method: "POST", path: "/auth/google", role: "public", storeAction: "signIn" }),
  refresh: e<{ refreshToken: string }, { accessToken: string }>({ method: "POST", path: "/auth/refresh", role: "public" }),
  logout: e<void, void>({ method: "POST", path: "/auth/logout", role: "customer", storeAction: "signOut / providerSignOut" }),

  /* ---------- public catalog (server-rendered, cacheable) ---------- */
  listServices: e<{ state?: string; areas?: string[]; type?: string; minRating?: number; q?: string; sort?: "top" | "rating" | "reviews"; cursor?: string }, Page<{ slug: string; title: string; providerId: ID; rating: number; reviews: number; areas: string[]; image: string }>>({ method: "GET", path: "/services", role: "public", notes: "Powers /services filters. Replaces src/lib/catalog.ts listings." }),
  getService: e<{ slug: string }, { slug: string; title: string; about: string; includes: string[]; gallery: string[]; provider: { id: ID; name: string; avatar: string; rating: number; jobs: number; since: number } }>({ method: "GET", path: "/services/:slug", role: "public" }),
  listLocations: e<void, { states: { name: string; live: boolean; areas: string[] }[] }>({ method: "GET", path: "/locations", role: "public" }),
  listCategories: e<void, { name: string; icon: string; live: boolean }[]>({ method: "GET", path: "/categories", role: "public" }),
  listBanners: e<void, { id: ID; title: string; image: string; href: string }[]>({ method: "GET", path: "/banners", role: "public" }),

  /* ---------- customer ---------- */
  me: e<void, Customer>({ method: "GET", path: "/me", role: "customer" }),
  updateMe: e<Partial<Pick<Customer, "name" | "phone" | "email">>, Customer>({ method: "PATCH", path: "/me", role: "customer", storeAction: "updateProfile" }),
  listAddresses: e<void, Address[]>({ method: "GET", path: "/me/addresses", role: "customer" }),
  saveAddress: e<Omit<Address, "id"> & { id?: ID }, Address>({ method: "POST", path: "/me/addresses", role: "customer", storeAction: "saveAddress / setDefaultAddress" }),
  deleteAddress: e<{ id: ID }, void>({ method: "DELETE", path: "/me/addresses/:id", role: "customer", storeAction: "removeAddress" }),
  toggleFavorite: e<{ slug: string }, { favorites: string[] }>({ method: "POST", path: "/me/favorites", role: "customer", storeAction: "toggleFavorite" }),

  uploadUrl: e<{ purpose: "request_photo" | "chat_photo" | "review_photo" | "complaint_photo" | "service_photo" | "kyc_document"; contentType: string; size: number }, { uploadUrl: string; fileUrl: string }>({ method: "POST", path: "/uploads", role: "customer", notes: "Pre-signed S3/R2 URL. Frontend currently stores downscaled data URLs (src/lib/files.ts)." }),

  /* ---------- bookings (see src/lib/data/rules.ts for the state machine) ---------- */
  listBookings: e<{ tab?: "active" | "completed" | "cancelled"; cursor?: string }, Page<Booking>>({ method: "GET", path: "/bookings", role: "customer", notes: "Provider gets their jobs from the same endpoint scoped by role." }),
  getBooking: e<{ id: ID }, Booking>({ method: "GET", path: "/bookings/:id", role: "customer" }),
  requestQuote: e<{ listingSlug: string; description: string; photos: string[]; addressId: ID; area: string; date: ISO }, Booking>({ method: "POST", path: "/bookings", role: "customer", storeAction: "requestQuote", notes: "Creates booking (requested), chat thread and first message; notifies provider (push + in-app)." }),
  sendQuotation: e<{ id: ID; amount: number; date: ISO; notes: string; validHours: 24 | 48 | 168 }, Booking>({ method: "POST", path: "/bookings/:id/quotation", role: "provider", storeAction: "sendQuotation", notes: "requested → quoted. Server sets ref, sentAt; posts a quote message." }),
  respondQuote: e<{ id: ID; accept: boolean }, Booking>({ method: "POST", path: "/bookings/:id/quotation/respond", role: "customer", storeAction: "respondQuote", notes: "quoted → awaiting_payment | declined. Reject if quotation expired." }),
  declineRequest: e<{ id: ID; reason?: string }, Booking>({ method: "POST", path: "/bookings/:id/decline", role: "provider", storeAction: "declineRequest" }),
  startJob: e<{ id: ID }, Booking>({ method: "POST", path: "/bookings/:id/start", role: "provider", storeAction: "startJob", notes: "scheduled → in_progress. Requires a held payment." }),
  markDone: e<{ id: ID }, Booking>({ method: "POST", path: "/bookings/:id/done", role: "provider", storeAction: "markDone", notes: "Sets providerDoneAt; notifies customer to confirm." }),
  remindPayment: e<{ id: ID }, Booking>({ method: "POST", path: "/bookings/:id/remind-payment", role: "provider", storeAction: "remindPayment", notes: "awaiting_payment: asks to pay. Marked done: asks to confirm. Max one per 24 h (429). Posts a chat message and notifies the customer." }),
  confirmCompletion: e<{ id: ID }, Booking>({ method: "POST", path: "/bookings/:id/confirm", role: "customer", storeAction: "confirmCompletion", notes: "in_progress | disputed → completed. Settles the held payment: 10% commission, 90% to the provider wallet. Closes an open dispute." }),
  cancelBooking: e<{ id: ID; reason: string }, Booking>({ method: "POST", path: "/bookings/:id/cancel", role: "customer", storeAction: "cancel", notes: "Only from requested | quoted | awaiting_payment | scheduled. Refunds held money in full." }),
  review: e<{ id: ID } & Omit<Review, "at">, Booking>({ method: "POST", path: "/bookings/:id/review", role: "customer", storeAction: "review", notes: "Only when completed and not yet reviewed. Updates provider rating." }),

  /* ---------- payments (Paystack or Flutterwave, chosen on the server) ---------- */
  initPayment: e<{ bookingId: ID; channel: "card" | "transfer" | "ussd" }, { authorizationUrl: string; accessCode?: string; reference: string }>({ method: "POST", path: "/payments/initialize", role: "customer", storeAction: "pay", notes: "Server opens the provider's checkout with the amount from the accepted quotation (never from the client). accessCode: Paystack only." }),
  flutterwaveWebhook: e<unknown, void>({ method: "POST", path: "/webhooks/flutterwave", role: "public", notes: "Check the secret hash (verif-hash), read the charge again from the provider, then the same steps as the other webhook." }),
  paystackWebhook: e<unknown, void>({ method: "POST", path: "/webhooks/paystack", role: "public", notes: "Verify the signature header (HMAC SHA512). On charge.success: awaiting_payment → scheduled, record Payment as held, notify both. The wallet is credited later, on release." }),
  verifyPayment: e<{ reference: string }, Booking>({ method: "GET", path: "/payments/verify/:reference", role: "customer", notes: "Called when the customer returns from the payment page (?tx= carries the provider's id when it gave one); idempotent with the webhook." }),

  /* ---------- chat ---------- */
  listThreads: e<void, (Thread & { last?: Message })[]>({ method: "GET", path: "/threads", role: "customer" }),
  listMessages: e<{ threadId: ID; before?: ISO }, Page<Message>>({ method: "GET", path: "/threads/:threadId/messages", role: "customer" }),
  sendMessage: e<{ threadId: ID; text?: string; src?: string }, Message>({ method: "POST", path: "/threads/:threadId/messages", role: "customer", storeAction: "sendMessage", notes: "Realtime via WebSocket/SSE channel thread:<id> (Pusher, Ably or Socket.IO)." }),
  readThread: e<{ threadId: ID }, void>({ method: "POST", path: "/threads/:threadId/read", role: "customer", storeAction: "readThread" }),

  /* ---------- notifications ---------- */
  listNotifications: e<{ cursor?: string }, Page<Notification>>({ method: "GET", path: "/notifications", role: "customer" }),
  readNotification: e<{ id: ID }, void>({ method: "POST", path: "/notifications/:id/read", role: "customer", storeAction: "readNotification" }),
  readAllNotifications: e<void, void>({ method: "POST", path: "/notifications/read-all", role: "customer", storeAction: "readAll" }),
  notificationPrefs: e<{ inApp: boolean; email: boolean; offers: boolean }, void>({ method: "PATCH", path: "/me/notification-preferences", role: "customer", storeAction: "setNotify" }),

  /* ---------- complaints ---------- */
  createComplaint: e<Omit<Complaint, "id" | "status" | "at" | "dispute"> & { want?: DisputeWant }, Complaint>({ method: "POST", path: "/complaints", role: "customer", storeAction: "complain", notes: "With want, on an in_progress booking with held money: opens a dispute (in_progress → disputed)." }),
  respondDispute: e<{ id: ID; text: string; photos: string[] }, Complaint>({ method: "POST", path: "/complaints/:id/response", role: "provider", storeAction: "respondDispute", notes: "Once, while the dispute is open." }),
  resolveDispute: e<{ id: ID; type: DisputeDecision; refund: number; note: string }, Complaint>({ method: "POST", path: "/admin/complaints/:id/decision", role: "admin", storeAction: "resolveDispute", notes: "release | fix | partial | full. Settles held money atomically; 409 if already decided." }),
  adminRelease: e<{ id: ID }, Booking>({ method: "POST", path: "/admin/bookings/:id/release", role: "admin", storeAction: "adminRelease", notes: "Marked done, not disputed, customer never confirmed." }),
  listMyComplaints: e<void, Complaint[]>({ method: "GET", path: "/complaints", role: "customer" }),

  /* ---------- provider ---------- */
  submitApplication: e<Omit<ProviderApplication, "status" | "submittedAt" | "reviewedAt" | "note">, ProviderApplication>({ method: "POST", path: "/provider/applications", role: "public", storeAction: "saveApplication / submitApplication", notes: "Creates provider user + KYC documents (status submitted). Notifies admins." }),
  myApplication: e<void, ProviderApplication>({ method: "GET", path: "/provider/applications/me", role: "provider" }),
  providerMe: e<void, ProviderAccount>({ method: "GET", path: "/provider/me", role: "provider" }),
  updateProvider: e<Partial<Pick<ProviderAccount, "available" | "days" | "areas" | "city" | "hours">>, ProviderAccount>({ method: "PATCH", path: "/provider/me", role: "provider", storeAction: "setProvider" }),
  saveService: e<ProviderService, ProviderService>({ method: "POST", path: "/provider/services", role: "provider", storeAction: "saveService", notes: "No price field by design." }),
  wallet: e<void, { available: number; pending: number; monthEarned: number; transactions: WalletTx[] }>({ method: "GET", path: "/provider/wallet", role: "provider" }),
  requestWithdrawal: e<{ amount: number; bankId: ID }, WalletTx>({ method: "POST", path: "/provider/withdrawals", role: "provider", storeAction: "withdraw", notes: "Min ₦5,000; amount ≤ available. Admin approves, then marks paid." }),

  /* ---------- admin ---------- */
  adminApplications: e<{ status?: "submitted" | "approved" | "rejected" }, ProviderApplication[]>({ method: "GET", path: "/admin/applications", role: "admin" }),
  reviewApplication: e<{ id: ID; approve: boolean; note?: string }, ProviderApplication>({ method: "POST", path: "/admin/applications/:id/review", role: "admin", storeAction: "reviewApplication" }),
  settleWithdrawal: e<{ id: ID; status: "paid" | "rejected" }, WalletTx>({ method: "POST", path: "/admin/withdrawals/:id", role: "admin", storeAction: "settleWithdrawal" }),
  adminStats: e<{ range: "week" | "month" | "year" }, { bookings: number; gmv: number; commission: number; activeProviders: number; pendingVerifications: number; series: { label: string; value: number }[] }>({ method: "GET", path: "/admin/stats", role: "admin" }),
} as const;

export type ApiName = keyof typeof API;
