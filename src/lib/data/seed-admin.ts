import { PAY_NAME } from "@/lib/pay-provider";
import type { AdminData, Booking, Complaint, Settings } from "./types";

/** Admin-side seed: provider directory, withdrawal queue, complaints, site settings, history. */
export function createAdminSeed(now: number, bookings: Booking[]): { admin: AdminData; settings: Settings; complaints: Complaint[] } {
  const at = (days: number, h = 10, m = 0) => {
    const d = new Date(now + days * 864e5);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };

  const admin: AdminData = {
    providers: [
      { id: "emeka-nwosu", name: "Emeka Nwosu", business: "Sparkle Pro Cleaning", avatar: "/design/av4.jpg", phone: "+234 812 556 0193", city: "Lagos Island", areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"], rating: 4.9, reviews: 128, status: "verified", submittedAt: at(-420), decidedAt: at(-419), documents: [{ name: "NIN slip", file: "nin_emeka.pdf · 1.2 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_bill_oct.jpg · 840 KB", kind: "address" }] },
      { id: "kemi-adebayo", name: "Kemi Adebayo", business: "Kemi Cleans", avatar: "/design/av3.jpg", phone: "+234 803 221 4410", city: "Lagos Mainland", areas: ["Yaba", "Surulere"], status: "pending", submittedAt: at(-1, 14, 40), documents: [{ name: "NIN slip", file: "nin_kemi.pdf · 0.9 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "bill_nov.jpg · 720 KB", kind: "address" }] },
      { id: "ngozi-okafor", name: "Ngozi Okafor", business: "Fresh Nest Cleaning", avatar: "/design/av1.jpg", phone: "+234 809 552 1180", city: "Ikeja", areas: ["Ikeja"], status: "pending", submittedAt: at(-2, 9, 15), documents: [{ name: "International passport", file: "passport_ngozi.jpg · 1.4 MB", kind: "id" }, { name: "Utility bill (Eko)", file: "eko_bill.pdf · 610 KB", kind: "address" }] },
      { id: "adaeze-okonkwo", name: "Adaeze Okonkwo", business: "Adaeze Home Care", avatar: "/design/av1.jpg", phone: "+234 805 118 2290", city: "Lagos Island", areas: ["Lekki", "Ikoyi", "Victoria Island", "Ajah"], rating: 4.9, reviews: 128, status: "verified", submittedAt: at(-275), decidedAt: at(-273), documents: [{ name: "NIN slip", file: "nin_adaeze.pdf · 1.1 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_feb.jpg · 790 KB", kind: "address" }] },
      { id: "tunde-bakare", name: "Tunde Bakare", business: "TB Cleaning Services", avatar: "/design/av2.jpg", phone: "+234 809 776 1023", city: "Ikeja", areas: ["Ikeja", "Yaba"], rating: 4.8, reviews: 96, status: "verified", submittedAt: at(-232), decidedAt: at(-231), documents: [{ name: "NIN slip", file: "nin_tunde.pdf · 1.0 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_apr.jpg · 700 KB", kind: "address" }] },
      { id: "zainab-bello", name: "Zainab Bello", business: "Zee Sparkle", avatar: "/design/av5.jpg", phone: "+234 816 440 9081", city: "Lagos Mainland", areas: ["Surulere", "Yaba"], rating: 4.9, reviews: 86, status: "verified", submittedAt: at(-196), decidedAt: at(-194), documents: [{ name: "NIN slip", file: "nin_zainab.pdf · 0.8 MB", kind: "id" }, { name: "Utility bill (Eko)", file: "eko_may.pdf · 540 KB", kind: "address" }] },
      { id: "chinedu-eze", name: "Chinedu Eze", business: "CE Facility Care", avatar: "/design/av4.jpg", phone: "+234 802 993 1177", city: "Lagos Island", areas: ["Victoria Island"], rating: 4.7, reviews: 64, status: "verified", submittedAt: at(-174), decidedAt: at(-172), documents: [{ name: "NIN slip", file: "nin_chinedu.pdf · 1.3 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_jun.jpg · 650 KB", kind: "address" }] },
      { id: "funmi-adeyemi", name: "Funmi Adeyemi", business: "Funmi Fresh Homes", avatar: "/design/av3.jpg", phone: "+234 802 118 6630", city: "Lagos Island", areas: ["Ikoyi", "Victoria Island"], rating: 4.9, reviews: 73, status: "verified", submittedAt: at(-150), decidedAt: at(-149), documents: [{ name: "NIN slip", file: "nin_funmi.pdf · 0.9 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_jul.jpg · 720 KB", kind: "address" }] },
      { id: "segun-alade", name: "Segun Alade", business: "Alade Cleaners", avatar: "/design/av2.jpg", phone: "+234 813 662 0045", city: "Ikeja", areas: ["Ikeja"], rating: 3.2, reviews: 12, status: "suspended", submittedAt: at(-90), decidedAt: at(-11), documents: [{ name: "NIN slip", file: "nin_segun.pdf · 1.0 MB", kind: "id" }, { name: "Utility bill (Ikedc)", file: "ikedc_sep.jpg · 610 KB", kind: "address" }], note: "Two no-shows in November. Suspended pending review." },
    ],
    withdrawals: [
      { id: "WD-0195", providerId: "adaeze-okonkwo", providerName: "Adaeze Okonkwo", avatar: "/design/av1.jpg", bank: "GTBank ••2290", amount: 120000, status: "pending", at: at(-1, 16, 10) },
      { id: "WD-0194", providerId: "zainab-bello", providerName: "Zainab Bello", avatar: "/design/av5.jpg", bank: "Opay ••0412", amount: 210000, status: "pending", at: at(-2, 11, 30) },
      { id: "WD-0193", providerId: "tunde-bakare", providerName: "Tunde Bakare", avatar: "/design/av2.jpg", bank: "UBA ••5531", amount: 97000, status: "pending", at: at(-3, 9, 5) },
      { id: "WD-0188", providerId: "funmi-adeyemi", providerName: "Funmi Adeyemi", avatar: "/design/av3.jpg", bank: "Access ••1190", amount: 64000, status: "paid", at: at(-9, 12), decidedAt: at(-8, 10) },
      { id: "WD-0181", providerId: "chinedu-eze", providerName: "Chinedu Eze", avatar: "/design/av4.jpg", bank: "Zenith ••8802", amount: 52500, status: "paid", at: at(-16, 15), decidedAt: at(-15, 11) },
    ],
    blocked: [],
    history: [
      ["Dec", 73, 2.2], ["Jan", 95, 2.9], ["Feb", 83, 2.5], ["Mar", 105, 3.2], ["Apr", 100, 3.0], ["May", 124, 3.7],
      ["Jun", 119, 3.6], ["Jul", 138, 4.1], ["Aug", 131, 3.9], ["Sep", 152, 4.6], ["Oct", 164, 4.9],
    ].map(([label, b, gmv]) => ({ label: label as string, bookings: Number(b), gmv: Math.round(Number(gmv) * 1e6) })),
    log: [],
  };

  const settings: Settings = {
    states: [
      { name: "Lagos", live: true, areas: ["Lekki", "Ikoyi", "Victoria Island", "Ikeja", "Yaba", "Surulere", "Ajah", "Gbagada"] },
      { name: "Abuja (FCT)", live: false, areas: ["Maitama", "Wuse", "Garki", "Gwarinpa"] },
      { name: "Rivers", live: false, areas: ["Port Harcourt GRA", "Rumuola"] },
      { name: "Oyo", live: false, areas: ["Bodija", "Ring Road"] },
      { name: "Ogun", live: false, areas: ["Abeokuta", "Ota"] },
    ],
    categories: [
      { name: "Cleaning", icon: "sparkles", live: true },
      { name: "Plumbing", icon: "wrench", live: false },
      { name: "Electrical", icon: "zap", live: false },
      { name: "AC Repair", icon: "snowflake", live: false },
      { name: "Painting", icon: "roller", live: false },
      { name: "Pest Control", icon: "bug", live: false },
      { name: "Laundry", icon: "shirt", live: false },
    ],
    banners: [
      { id: "b1", tag: "New customers · 15% off first clean", title: "A cleaner home,\nwithout the guesswork", body: "Request a trusted cleaner in Lagos, approve an official quotation and pay safely. We hold the money until the job is done.", cta: "Request a quote", href: "/quote?service=standard-home-cleaning", image: "/design/banner_couple.jpg", status: "active" },
      { id: "b2", tag: "Move-in / move-out", title: "Spotless before\nyou unpack", body: "Book a verified move-in or move-out clean across Lekki, Ikoyi and Victoria Island. Free quotations, no fixed prices.", cta: "Get a quote", href: "/quote?service=move-in-move-out-clean", image: "/design/offer_movein.jpg", status: "active" },
      { id: "b3", tag: "Weekly home care plan · 10% off", title: "Your weekly clean,\nsorted", body: "Set up a recurring clean with the same trusted provider and save 10% on every visit.", cta: "See plans", href: "/services?type=home", image: "/design/offer_living.jpg", status: "active" },
      { id: "b4", tag: "Protected payments", title: "Your money is held\nuntil the job is done", body: `Pay through ${PAY_NAME} when you accept a quote. We hold it while the work is done and checked.`, cta: "How it works", href: "/#how-it-works", image: "/design/banner_cleaner.jpg", status: "scheduled" },
    ],
  };

  const has = (id: string) => bookings.some((b) => b.id === id);
  const complaints: Complaint[] = [
    has("AH-BK-1037") && { id: "CMP-118", bookingId: "AH-BK-1037", reason: "Work was incomplete or poor", details: "Two cushions still have stains and the provider left early.", photos: ["/design/pop_sofa.jpg"], status: "investigating", at: at(-5, 9, 40), dispute: { want: "partial" }, notes: [{ who: "Ernest", at: at(-5, 10, 14), text: "Called the customer; photos confirm two cushions stained." }, { who: "Ernest", at: at(-5, 11, 2), text: "Asked Emeka for a free re-clean visit." }] },
    has("AH-BK-1024") && { id: "CMP-117", bookingId: "AH-BK-1024", reason: "Damage to property", details: "A glass shelf in the guest bathroom was cracked during the clean.", photos: ["/design/pop_bathroom.jpg"], status: "open", at: at(-2, 18, 5), notes: [] },
    has("AH-BK-1022") && { id: "CMP-116", bookingId: "AH-BK-1022", reason: "Provider arrived late", details: "Arrived two hours late without calling.", photos: [], status: "resolved", at: at(-6, 16), notes: [{ who: "Ernest", at: at(-6, 17), text: "Provider apologised and gave a discount on the next visit." }] },
  ].filter(Boolean) as Complaint[];

  return { admin, settings, complaints };
}
