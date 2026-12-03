import { createAdminSeed } from "./seed-admin";
import type { Address, Booking, Customer, DB, Message, Notification, ProviderAccount, Thread, WalletTx } from "./types";

/**
 * Mock database. Dates are generated relative to `now` so the data always looks current:
 * Ada (customer) has one booking in every state of the flow, and Emeka (provider) has
 * requests, upcoming jobs, a job awaiting payment and a wallet history.
 */

export const ME = "ada"; // signed-in customer
export const PRO = "emeka-nwosu"; // signed-in provider

export function createSeed(nowDate = new Date()): DB {
  const now = nowDate.getTime();
  const at = (days: number, h?: number, m = 0) => {
    const d = new Date(now + days * 864e5);
    if (h !== undefined) d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const ago = (mins: number) => new Date(now - mins * 6e4).toISOString();
  // The in-progress job started ~2 hours ago (rounded to the half hour it was booked for).
  const slot = new Date(now - 130 * 6e4);
  slot.setMinutes(slot.getMinutes() < 30 ? 0 : 30, 0, 0);
  const jobStart = slot.toISOString();
  const onWay = new Date(slot.getTime() - 25 * 6e4).toISOString();
  const started = new Date(slot.getTime() + 4 * 6e4).toISOString();
  const startedLabel = new Date(started).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  const customers: Customer[] = [
    { id: "ada", name: "Ada Okafor", phone: "+234 803 412 7790", email: "ada.okafor@gmail.com", avatar: "/design/cust_ada.jpg", state: "Lagos", area: "Lekki", since: "2025-04-12T10:00:00.000Z" },
    { id: "kunle", name: "Kunle Adeyemi", phone: "+234 803 100 2290", email: "kunle.adeyemi@gmail.com", state: "Lagos", area: "Ikoyi", since: "2026-01-08T10:00:00.000Z" },
    { id: "bisi", name: "Bisi Lawal", phone: "+234 805 330 1904", email: "bisi.lawal@gmail.com", state: "Lagos", area: "Ikoyi", since: "2026-03-02T10:00:00.000Z" },
    { id: "ngozi", name: "Ngozi Eze", phone: "+234 802 774 1180", email: "ngozi.eze@outlook.com", state: "Lagos", area: "Victoria Island", since: "2025-11-19T10:00:00.000Z" },
    { id: "tolu", name: "Tolu Bankole", phone: "+234 816 902 3345", email: "tolu.bankole@yahoo.com", state: "Lagos", area: "Ajah", since: "2026-05-27T10:00:00.000Z" },
    { id: "amaka", name: "Amaka Obi", phone: "+234 809 451 7720", email: "amaka.obi@gmail.com", state: "Lagos", area: "Lekki", since: "2025-09-03T10:00:00.000Z" },
    { id: "ifeoma", name: "Ifeoma Nnaji", phone: "+234 813 220 6608", email: "ifeoma.nnaji@gmail.com", state: "Lagos", area: "Lekki", since: "2026-02-14T10:00:00.000Z" },
  ];

  const addresses: Address[] = [
    { id: "home", label: "Home", line: "12 Admiralty Way, Lekki Phase 1", short: "Lekki Phase 1", area: "Lekki", icon: "home", primary: true },
    { id: "office", label: "Office", line: "Plot 5, Adeola Odeku St, Victoria Island", short: "Victoria Island", area: "Victoria Island", icon: "building", primary: false },
    { id: "mum", label: "Mum's house", line: "14 Bode Thomas St, Surulere", short: "Surulere", area: "Surulere", icon: "heart", primary: false },
  ];
  const HOME = { label: "Home", line: addresses[0].line, short: addresses[0].short };
  const OFFICE = { label: "Office", line: addresses[1].line, short: addresses[1].short };

  const ADA_DESC = "3-bedroom flat, 2 bathrooms. Need a full clean before guests arrive on Saturday, especially kitchen and floors.";

  const bookings: Booking[] = [
    // ---- Ada, active ----
    {
      id: "AH-BK-1042", customerId: "ada", providerId: "adaeze-okonkwo", listingSlug: "standard-home-cleaning", title: "Deep home cleaning",
      description: ADA_DESC, photos: ["/design/offer_living.jpg", "/design/offer_movein.jpg"], address: HOME, area: "Lekki", date: at(1, 9), status: "quoted",
      quotation: { ref: "AH-QT-20481", amount: 45000, scope: "3 bedrooms, 2 bathrooms, kitchen, living room", notes: "Price includes inside of fridge and oven. Balcony not included.", supplies: "Provided by Adaeze", date: at(1, 9), validHours: 48, sentAt: ago(120), status: "pending" },
      events: [{ type: "requested", at: ago(186) }, { type: "quoted", at: ago(120) }],
    },
    {
      id: "AH-BK-1044", customerId: "ada", providerId: PRO, listingSlug: "deep-home-cleaning", title: "Deep home cleaning",
      description: ADA_DESC, photos: ["/design/offer_living.jpg", "/design/offer_movein.jpg"], address: HOME, area: "Lekki", date: at(1, 9), status: "requested",
      events: [{ type: "requested", at: ago(64) }],
    },
    {
      id: "AH-BK-1039", customerId: "ada", providerId: PRO, listingSlug: "sofa-upholstery-clean", title: "Sofa & upholstery clean",
      description: "Three-seater fabric sofa and two armchairs. Coffee stain on the middle cushion.", photos: ["/design/pop_sofa.jpg"], address: HOME, area: "Lekki", date: jobStart, status: "in_progress",
      quotation: { ref: "AH-QT-20466", amount: 32000, scope: "3-seater sofa, 2 armchairs, stain treatment", notes: "Quick-dry finish. Leather conditioning not included.", supplies: "Provided by Emeka", date: jobStart, validHours: 48, sentAt: at(-3, 11, 5), status: "accepted" },
      events: [{ type: "requested", at: at(-3, 10, 2) }, { type: "quoted", at: at(-3, 11, 5) }, { type: "accepted", at: at(-3, 11, 40) }, { type: "paid", at: at(-3, 11, 42) }, { type: "on_the_way", at: onWay }, { type: "started", at: started }],
      payment: { ref: "PSK_7f3b21c4", amount: 32000, commission: 3200, method: "card", at: at(-3, 11, 42), status: "held" },
    },
    {
      id: "AH-BK-1036", customerId: "ada", providerId: "zainab-bello", listingSlug: "bathroom-tiles", title: "Bathroom & tiles",
      description: "Two bathrooms with limescale on the shower glass and black grout lines. Please bring descaler.", photos: ["/design/pop_bathroom.jpg"], address: HOME, area: "Lekki", date: at(3, 10), status: "requested",
      events: [{ type: "requested", at: at(-2, 16, 20) }],
    },
    {
      id: "AH-BK-1031", customerId: "ada", providerId: "chinedu-eze", listingSlug: "office-workspace-cleaning", title: "Office cleaning",
      description: "12-desk office, kitchenette and two washrooms. After 6 PM please.", photos: ["/design/office_clean.jpg"], address: OFFICE, area: "Victoria Island", date: at(2, 18), status: "awaiting_payment",
      quotation: { ref: "AH-QT-20412", amount: 60000, scope: "12 desks, meeting room, kitchenette, 2 washrooms", notes: "After-hours clean. Carpet shampoo not included.", supplies: "Provided by Chinedu", date: at(2, 18), validHours: 48, sentAt: ago(300), status: "accepted" },
      events: [{ type: "requested", at: ago(340) }, { type: "quoted", at: ago(300) }, { type: "accepted", at: ago(250) }],
    },
    // ---- Ada, history ----
    {
      id: "AH-BK-1033", customerId: "ada", providerId: "chinedu-eze", listingSlug: "office-workspace-cleaning", title: "Office cleaning",
      description: "Monthly office clean.", photos: [], address: OFFICE, area: "Victoria Island", date: at(-2, 18), status: "completed",
      quotation: { ref: "AH-QT-20398", amount: 32000, scope: "Monthly office clean", notes: "", supplies: "Provided by Chinedu", date: at(-2, 18), validHours: 48, sentAt: at(-6, 9), status: "accepted" },
      events: [{ type: "requested", at: at(-6, 8) }, { type: "quoted", at: at(-6, 9) }, { type: "accepted", at: at(-6, 9, 30) }, { type: "started", at: at(-2, 18, 2) }, { type: "confirmed", at: at(-1, 9) }, { type: "paid", at: at(-1, 9, 4) }],
      payment: { ref: "PSK_7f3a8b10", amount: 32000, commission: 3200, status: "released", method: "card", at: at(-1, 9, 4) },
      review: { stars: 5, tags: ["On time", "Very thorough"], text: "Desks and kitchenette spotless. Same team every month, which we love.", photos: [], at: at(-1, 9, 10) },
    },
    {
      id: "AH-BK-1024", customerId: "ada", providerId: "zainab-bello", listingSlug: "bathroom-tiles", title: "Bathroom & tiles",
      description: "Guest bathroom deep clean.", photos: [], address: HOME, area: "Lekki", date: at(-3, 11), status: "completed",
      quotation: { ref: "AH-QT-20350", amount: 18500, scope: "1 bathroom, grout and glass", notes: "", supplies: "Provided by Zainab", date: at(-3, 11), validHours: 48, sentAt: at(-7, 12), status: "accepted" },
      events: [{ type: "requested", at: at(-7, 11) }, { type: "quoted", at: at(-7, 12) }, { type: "accepted", at: at(-7, 12, 20) }, { type: "started", at: at(-3, 11, 5) }, { type: "confirmed", at: at(-3, 14) }, { type: "paid", at: at(-3, 14, 3) }],
      payment: { ref: "PSK_7f39e5d4", amount: 18500, commission: 1850, status: "released", method: "transfer", at: at(-3, 14, 3) },
    },
    {
      id: "AH-BK-1030", customerId: "ada", providerId: "tunde-bakare", listingSlug: "kitchen-deep-clean", title: "Kitchen deep clean",
      description: "Kitchen degreasing before Christmas cooking.", photos: [], address: HOME, area: "Lekki", date: at(-10, 10), status: "completed",
      quotation: { ref: "AH-QT-20301", amount: 22000, scope: "Kitchen, hob, hood, cabinets", notes: "", supplies: "Provided by Tunde", date: at(-10, 10), validHours: 48, sentAt: at(-13, 10), status: "accepted" },
      events: [{ type: "requested", at: at(-13, 9) }, { type: "quoted", at: at(-13, 10) }, { type: "accepted", at: at(-13, 10, 30) }, { type: "started", at: at(-10, 10, 2) }, { type: "confirmed", at: at(-10, 13) }, { type: "paid", at: at(-10, 13, 2) }],
      payment: { ref: "PSK_7f38f041", amount: 22000, commission: 2200, status: "released", method: "card", at: at(-10, 13, 2) },
      review: { stars: 5, tags: ["Very thorough", "Good value"], text: "Hood and cabinets look new. Tunde was quick and careful.", photos: [], at: at(-10, 13, 30) },
    },
    {
      id: "AH-BK-1012", customerId: "ada", providerId: "adaeze-okonkwo", listingSlug: "standard-home-cleaning", title: "Standard home cleaning",
      description: "Regular clean.", photos: [], address: HOME, area: "Lekki", date: at(-28, 9), status: "completed",
      quotation: { ref: "AH-QT-20190", amount: 25000, scope: "3 bedrooms, 2 bathrooms", notes: "", supplies: "Provided by Adaeze", date: at(-28, 9), validHours: 48, sentAt: at(-30, 15), status: "accepted" },
      events: [{ type: "requested", at: at(-30, 14) }, { type: "quoted", at: at(-30, 15) }, { type: "accepted", at: at(-30, 16) }, { type: "started", at: at(-28, 9, 3) }, { type: "confirmed", at: at(-28, 13) }, { type: "paid", at: at(-28, 13, 1) }],
      payment: { ref: "PSK_7f36aa02", amount: 25000, commission: 2500, status: "released", method: "card", at: at(-28, 13, 1) },
      review: { stars: 5, tags: ["Friendly", "Left it spotless"], text: "Very thorough and polite. My kitchen has never looked this good!", photos: [], at: at(-28, 14) },
    },
    {
      id: "AH-BK-1009", customerId: "ada", providerId: "tunde-bakare", listingSlug: "kitchen-deep-clean", title: "Kitchen deep clean",
      description: "Kitchen clean.", photos: [], address: HOME, area: "Lekki", date: at(-15, 10), status: "cancelled", cancelReason: "My plans changed",
      events: [{ type: "requested", at: at(-17, 9) }, { type: "cancelled", at: at(-16, 18), note: "My plans changed" }],
    },
    // ---- Emeka's other customers ----
    {
      id: "AH-BK-1046", customerId: "kunle", providerId: PRO, listingSlug: "deep-home-cleaning", title: "Post-renovation clean",
      description: "4-bedroom duplex just repainted. Paint drips on tiles and dust everywhere, need it ready for move-in.", photos: ["/design/offer_movein.jpg", "/design/offer_living.jpg", "/design/pop_bathroom.jpg"], address: { label: "Home", line: "7 Bourdillon Rd, Ikoyi", short: "Ikoyi" }, area: "Ikoyi", date: at(2, 8), status: "requested",
      events: [{ type: "requested", at: at(-1, 15, 12) }],
    },
    {
      id: "AH-BK-1041", customerId: "bisi", providerId: PRO, listingSlug: "deep-home-cleaning", title: "Move-out cleaning",
      description: "2-bedroom apartment, landlord inspection on Monday.", photos: [], address: { label: "Home", line: "22 Glover Rd, Ikoyi", short: "Ikoyi" }, area: "Ikoyi", date: at(1, 8), status: "scheduled",
      quotation: { ref: "AH-QT-20477", amount: 60000, scope: "2 bedrooms, cupboards, windows, kitchen", notes: "Inside oven and fridge included.", supplies: "Provided by Emeka", date: at(1, 8), validHours: 48, sentAt: at(-2, 13), status: "accepted" },
      events: [{ type: "requested", at: at(-2, 11) }, { type: "quoted", at: at(-2, 13) }, { type: "accepted", at: at(-2, 14, 10) }, { type: "paid", at: at(-2, 14, 12) }],
      payment: { ref: "PSK_7f3a77e0", amount: 60000, commission: 6000, method: "transfer", at: at(-2, 14, 12), status: "held" },
    },
    {
      id: "AH-BK-1040", customerId: "ngozi", providerId: PRO, listingSlug: "deep-home-cleaning", title: "Office cleaning",
      description: "Small studio office, 6 desks.", photos: [], address: { label: "Office", line: "15 Kofo Abayomi St, Victoria Island", short: "V.I." }, area: "Victoria Island", date: at(3, 7), status: "awaiting_payment",
      quotation: { ref: "AH-QT-20470", amount: 28000, scope: "6 desks, washroom, kitchenette", notes: "", supplies: "Provided by Emeka", date: at(3, 7), validHours: 48, sentAt: at(-2, 16), status: "accepted" },
      events: [{ type: "requested", at: at(-2, 15) }, { type: "quoted", at: at(-2, 16) }, { type: "accepted", at: at(-2, 17) }],
    },
    {
      id: "AH-BK-1037", customerId: "tolu", providerId: PRO, listingSlug: "sofa-upholstery-clean", title: "Sofa cleaning",
      description: "L-shaped fabric sofa.", photos: [], address: { label: "Home", line: "3 Abraham Adesanya Rd, Ajah", short: "Ajah" }, area: "Ajah", date: at(-6, 10), status: "disputed",
      quotation: { ref: "AH-QT-20455", amount: 32000, scope: "L-shaped sofa, 6 seats", notes: "", supplies: "Provided by Emeka", date: at(-6, 10), validHours: 48, sentAt: at(-8, 10), status: "accepted" },
      events: [{ type: "requested", at: at(-8, 9) }, { type: "quoted", at: at(-8, 10) }, { type: "accepted", at: at(-8, 11) }, { type: "paid", at: at(-8, 11, 4) }, { type: "started", at: at(-6, 10, 5) }, { type: "provider_done", at: at(-6, 13) }, { type: "disputed", at: at(-5, 9, 40) }],
      payment: { ref: "PSK_7f39b8d2", amount: 32000, commission: 3200, method: "card", at: at(-8, 11, 4), status: "held" },
      providerDoneAt: at(-6, 13),
    },
    {
      id: "AH-BK-1028", customerId: "amaka", providerId: PRO, listingSlug: "deep-home-cleaning", title: "Deep home cleaning",
      description: "3-bedroom flat.", photos: [], address: { label: "Home", line: "9 Fola Osibo Rd, Lekki Phase 1", short: "Lekki Phase 1" }, area: "Lekki", date: at(-2, 9), status: "completed",
      quotation: { ref: "AH-QT-20420", amount: 45000, scope: "3 bedrooms, 2 bathrooms", notes: "", supplies: "Provided by Emeka", date: at(-2, 9), validHours: 48, sentAt: at(-4, 10), status: "accepted" },
      events: [{ type: "requested", at: at(-4, 9) }, { type: "quoted", at: at(-4, 10) }, { type: "accepted", at: at(-4, 11) }, { type: "started", at: at(-2, 9, 2) }, { type: "provider_done", at: at(-2, 13) }, { type: "confirmed", at: at(-2, 13, 30) }, { type: "paid", at: at(-2, 13, 32) }],
      payment: { ref: "PSK_7f3a9c21", amount: 45000, commission: 4500, status: "released", method: "card", at: at(-2, 13, 32) },
      review: { stars: 5, tags: ["On time", "Left it spotless"], text: "Emeka and his partner were done in four hours and the flat smells amazing.", photos: [], at: at(-2, 15) },
    },
    {
      id: "AH-BK-1022", customerId: "ifeoma", providerId: PRO, listingSlug: "sofa-upholstery-clean", title: "Sofa cleaning",
      description: "Two-seater and ottoman.", photos: [], address: { label: "Home", line: "4 Admiralty Rd, Lekki Phase 1", short: "Lekki Phase 1" }, area: "Lekki", date: at(-6, 11), status: "completed",
      quotation: { ref: "AH-QT-20402", amount: 22000, scope: "2-seater, ottoman", notes: "", supplies: "Provided by Emeka", date: at(-6, 11), validHours: 48, sentAt: at(-8, 12), status: "accepted" },
      events: [{ type: "requested", at: at(-8, 11) }, { type: "quoted", at: at(-8, 12) }, { type: "accepted", at: at(-8, 13) }, { type: "started", at: at(-6, 11) }, { type: "confirmed", at: at(-6, 14) }, { type: "paid", at: at(-6, 14, 2) }],
      payment: { ref: "PSK_7f39a112", amount: 22000, commission: 2200, status: "released", method: "transfer", at: at(-6, 14, 2) },
    },
  ];

  // Finished jobs: paid when the quotation was accepted, released when the customer confirmed.
  for (const b of bookings) {
    if (b.status !== "completed" || !b.payment) continue;
    const accepted = b.events.findIndex((e) => e.type === "accepted");
    const paidAt = new Date(new Date(b.events[accepted].at).getTime() + 2 * 6e4).toISOString();
    b.payment = { ...b.payment, at: paidAt, settledAt: b.payment.at, status: "released" };
    b.events = b.events.map((e) => (e.type === "paid" ? { ...e, type: "released" as const } : e));
    b.events.splice(accepted + 1, 0, { type: "paid", at: paidAt });
  }

  const tid = (c: string, p: string) => `${c}__${p}`;
  const threads: Thread[] = [
    { id: tid("ada", "adaeze-okonkwo"), customerId: "ada", providerId: "adaeze-okonkwo", bookingId: "AH-BK-1042", unread: { customer: 1, provider: 0 } },
    { id: tid("ada", PRO), customerId: "ada", providerId: PRO, bookingId: "AH-BK-1039", unread: { customer: 1, provider: 1 } },
    { id: tid("ada", "zainab-bello"), customerId: "ada", providerId: "zainab-bello", bookingId: "AH-BK-1036", unread: { customer: 0, provider: 0 } },
    { id: tid("ada", "chinedu-eze"), customerId: "ada", providerId: "chinedu-eze", bookingId: "AH-BK-1031", unread: { customer: 0, provider: 0 } },
    { id: tid("ada", "tunde-bakare"), customerId: "ada", providerId: "tunde-bakare", bookingId: "AH-BK-1030", unread: { customer: 0, provider: 0 } },
    { id: tid("kunle", PRO), customerId: "kunle", providerId: PRO, bookingId: "AH-BK-1046", unread: { customer: 0, provider: 1 } },
    { id: tid("bisi", PRO), customerId: "bisi", providerId: PRO, bookingId: "AH-BK-1041", unread: { customer: 0, provider: 0 } },
    { id: tid("tolu", PRO), customerId: "tolu", providerId: PRO, bookingId: "AH-BK-1037", unread: { customer: 0, provider: 0 } },
  ];

  let n = 0;
  const msg = (threadId: string, from: Message["from"], at: string, body: Partial<Message>): Message => ({ id: `m${++n}`, threadId, from, kind: "text", at, ...body });
  const T = (c: string, p: string) => tid(c, p);
  const messages: Message[] = [
    msg(T("ada", "adaeze-okonkwo"), "customer", ago(186), { text: "Hi Adaeze, can you do a full clean tomorrow? Here's the living room." }),
    msg(T("ada", "adaeze-okonkwo"), "customer", ago(186), { kind: "image", src: "/design/offer_living.jpg" }),
    msg(T("ada", "adaeze-okonkwo"), "provider", ago(121), { text: "Yes, tomorrow works. For a 3-bedroom like that I'll send you an official quote now." }),
    msg(T("ada", "adaeze-okonkwo"), "provider", ago(120), { kind: "quote", bookingId: "AH-BK-1042" }),

    msg(T("ada", PRO), "customer", at(-3, 10, 2), { text: "Hello Emeka, can you clean a 3-seater sofa and two armchairs? There's a coffee stain on one cushion." }),
    msg(T("ada", PRO), "provider", at(-3, 11, 5), { kind: "quote", bookingId: "AH-BK-1039" }),
    msg(T("ada", PRO), "customer", at(-3, 11, 40), { text: "Accepted, see you on the day." }),
    msg(T("ada", PRO), "provider", onWay, { text: "Hi Ada, I'm on my way. About 25 minutes." }),
    msg(T("ada", PRO), "provider", ago(18), { text: "Done with the first sofa, see the result." }),
    msg(T("ada", PRO), "provider", ago(18), { kind: "image", src: "/design/pop_sofa.jpg" }),
    msg(T("ada", PRO), "customer", ago(64), { text: "Also sent you a request for a deep clean of the flat tomorrow, please quote when you can." }),

    msg(T("ada", "zainab-bello"), "customer", at(-2, 16, 20), { text: "Hi Zainab, two bathrooms with limescale on the shower glass. Can you quote?" }),
    msg(T("ada", "zainab-bello"), "provider", at(-2, 17, 2), { text: "I can come on Monday morning. I'll confirm the price after checking your photos." }),

    msg(T("ada", "chinedu-eze"), "provider", ago(300), { kind: "quote", bookingId: "AH-BK-1031" }),
    msg(T("ada", "chinedu-eze"), "customer", ago(250), { text: "Accepted, thank you! Paying shortly." }),

    msg(T("ada", "tunde-bakare"), "provider", at(-10, 13, 3), { text: "Thanks for confirming, the payment is in my wallet!" }),

    msg(T("kunle", PRO), "customer", at(-1, 15, 12), { text: "Hi Emeka, the painters just finished. Can you do a full post-renovation clean on Wednesday?" }),
    msg(T("kunle", PRO), "provider", at(-1, 15, 40), { text: "Yes I can. How many bathrooms and is there paint on the floor tiles?" }),
    msg(T("kunle", PRO), "customer", ago(95), { text: "Three bathrooms. Some drips on the tiles near the stairs." }),

    msg(T("bisi", PRO), "provider", at(-2, 14, 15), { text: "Thanks Bisi, see you on the day at 8 AM." }),
    msg(T("tolu", PRO), "provider", at(-6, 13, 5), { text: "Sofa is done. Please check it and confirm in the app when you're happy." }),
  ];

  messages.sort((a, b) => a.at.localeCompare(b.at));

  const notifications: Notification[] = [
    { id: "n1", audience: "customer", kind: "quote", title: "New quotation from Adaeze", body: "₦45,000 for Deep home cleaning. Review and accept.", at: ago(120), read: false, href: "/bookings/AH-BK-1042/quotation" },
    { id: "n2", audience: "customer", kind: "message", title: "Emeka sent you a photo", body: "“Done with the first sofa, see the result.”", at: ago(18), read: false, href: `/messages?with=${PRO}` },
    { id: "n3", audience: "customer", kind: "booking", title: "Job started", body: `Emeka started your Sofa & upholstery clean at ${startedLabel}.`, at: started, read: true, href: "/bookings/AH-BK-1039" },
    { id: "n4", audience: "customer", kind: "payment", title: "Payment released", body: "You confirmed the job. ₦32,000 for Office cleaning was released for Chinedu Eze.", at: at(-1, 9, 4), read: true, href: "/bookings/AH-BK-1033" },
    { id: "n5", audience: "customer", kind: "booking", title: "Pay to book your job", body: "Pay ₦60,000 for Office cleaning. Alihome holds it until you confirm the job is done.", at: ago(250), read: true, href: "/checkout?booking=AH-BK-1031" },
    { id: "n6", audience: "customer", kind: "offer", title: "15% off your next deep clean", body: "Limited offer for Lagos customers this week.", at: at(-2, 10), read: true, href: "/services?type=deep" },
    { id: "n7", audience: "customer", kind: "review", title: "Rate your last service", body: "How was Zainab's bathroom clean?", at: at(-3, 15), read: true, href: "/bookings/AH-BK-1024/review" },

    { id: "p1", audience: "provider", kind: "request", title: "New request from Ada Okafor", body: "Deep home cleaning · Lekki Phase 1 · 2 photos", at: ago(64), read: false, href: "/provider/requests?id=AH-BK-1044" },
    { id: "p2", audience: "provider", kind: "message", title: "Kunle Adeyemi replied", body: "“Three bathrooms. Some drips on the tiles near the stairs.”", at: ago(95), read: false, href: "/provider/messages?with=kunle" },
    { id: "p3", audience: "provider", kind: "payout", title: "Withdrawal under review", body: "₦120,000 to GTBank ••4821 is waiting for admin approval.", at: at(-4, 12), read: true, href: "/provider/payouts" },
    { id: "p4", audience: "provider", kind: "review", title: "New 5-star review", body: "Amaka Obi: “Done in four hours and the flat smells amazing.”", at: at(-2, 15), read: true, href: "/provider" },
  ];

  // Wallet: earnings from paid jobs (90%) plus withdrawals; an opening balance keeps the
  // available balance at a realistic ₦182,700 on first load.
  const earnings: WalletTx[] = bookings
    .filter((b) => b.providerId === PRO && b.payment?.status === "released")
    .map((b) => ({ id: `tx-${b.id}`, kind: "earning", title: `${b.title} · ${customers.find((c) => c.id === b.customerId)!.name.split(" ")[0]} ${customers.find((c) => c.id === b.customerId)!.name.split(" ")[1][0]}.`, ref: b.id, amount: b.payment!.amount - b.payment!.commission, gross: b.payment!.amount, commission: b.payment!.commission, at: b.payment!.settledAt!, status: "credited" }));
  const withdrawals: WalletTx[] = [
    { id: "WD-0192", kind: "withdrawal", title: "To GTBank ••4821", ref: "WD-0192", amount: -120000, at: at(-4, 12), status: "pending" },
    { id: "WD-0177", kind: "withdrawal", title: "To GTBank ••4821", ref: "WD-0177", amount: -95000, at: at(-12, 10), status: "paid" },
  ];
  const olderEarnings: WalletTx[] = [
    { id: "tx-AH-BK-1019", kind: "earning", title: "Move-out clean · Kunle A.", ref: "AH-BK-1019", amount: 54000, gross: 60000, commission: 6000, at: at(-14, 16), status: "credited" },
    { id: "tx-AH-BK-1016", kind: "earning", title: "Deep home cleaning · Bisi L.", ref: "AH-BK-1016", amount: 40500, gross: 45000, commission: 4500, at: at(-16, 15), status: "credited" },
  ];
  const sum = [...earnings, ...withdrawals, ...olderEarnings].reduce((s, t) => s + t.amount, 0);
  const opening: WalletTx = { id: "tx-open", kind: "earning", title: "Balance brought forward", ref: "OPENING", amount: 182700 - sum, at: at(-40, 9), status: "credited" };

  const provider: ProviderAccount = {
    id: PRO,
    name: "Emeka Nwosu",
    business: "Sparkle Pro Cleaning",
    phone: "+234 812 556 0193",
    avatar: "/design/av4.jpg",
    rating: 4.9,
    reviews: 128,
    state: "Lagos",
    city: "Lagos Island",
    areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"],
    available: true,
    days: [true, true, true, true, true, true, false],
    hours: "7:00 AM – 6:00 PM",
    verification: "approved",
    documents: [
      { id: "nin", name: "Government ID", file: "nin_emeka.pdf", status: "approved" },
      { id: "address", name: "Proof of address", file: "ikedc_bill_oct.jpg", status: "approved" },
    ],
    bank: [
      { id: "gtb", name: "GTBank ••4821", holder: "Emeka Nwosu" },
      { id: "access", name: "Access Bank ••1190", holder: "Emeka Nwosu" },
    ],
    services: [
      { id: "svc-deep", title: "Deep home cleaning", category: "Cleaning", description: "Top-to-bottom clean of every room: kitchen degreasing, bathroom descaling, floors, windows and inside cabinets. I bring eco-friendly supplies and equipment.", photos: ["/design/banner_cleaner.jpg", "/design/pop_bathroom.jpg"], areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"], status: "live", updatedAt: at(-20, 10) },
      { id: "svc-sofa", title: "Sofa & upholstery clean", category: "Cleaning", description: "Fabric and leather sofa cleaning with stain treatment, cushions, rugs and mattresses.", photos: ["/design/pop_sofa.jpg"], areas: ["Lekki", "Ajah"], status: "live", updatedAt: at(-45, 10) },
    ],
    wallet: [...earnings, ...withdrawals, ...olderEarnings, opening].sort((a, b) => b.at.localeCompare(a.at)),
    monthEarned: 356400,
  };

  // A flagged review for the admin moderation queue.
  const flagged = bookings.find((b) => b.id === "AH-BK-1022");
  if (flagged) flagged.review = { stars: 1, tags: [], text: "Call me directly on 0803 xxx xxxx instead of using the app, this cleaner is useless!!", photos: [], at: at(-6, 15), flagged: true };

  const { admin, settings, complaints } = createAdminSeed(now, bookings);
  return { now: nowDate.toISOString(), customers, addresses, bookings, threads, messages, notifications, complaints, favorites: ["standard-home-cleaning"], provider, application: null, settings, admin };
}
