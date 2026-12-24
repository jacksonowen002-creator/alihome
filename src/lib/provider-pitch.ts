import { PAY_NAME } from "@/lib/pay-provider";
import type { IconName } from "@/components/design/ic";

/** Content for the "Become a provider" page (desktop + mobile), kept in one place. */

export const BENEFITS: { icon: IconName; title: string; body: string }[] = [
  { icon: "wallet", title: "Keep 90% of every job", body: "You set the price on each official quotation. Alihome only takes 10% when your payment is released." },
  { icon: "send", title: "Jobs come to you", body: "Customers in your areas request quotes with photos and details, so you know the job before you price it." },
  { icon: "shield", title: "Paid safely, every time", body: "Customers pay before you start, so the money is already there. Your 90% is released when they confirm the job." },
  { icon: "calendar", title: "Work on your schedule", body: "Choose your areas, working days and hours. Go offline anytime with one switch." },
  { icon: "starO", title: "Build your reputation", body: "Every completed job earns reviews that help you win more customers across Lagos." },
  { icon: "chat", title: "Chat and quote in one place", body: "Ask questions, send official quotations and manage jobs from your phone or laptop." },
];

export const HOW: { icon: IconName; title: string; body: string }[] = [
  { icon: "user", title: "Apply in 5 minutes", body: "Tell us about you, your service and the areas you cover." },
  { icon: "idcard", title: "Get verified", body: "Upload your NIN and a recent utility bill. Our team reviews within 24 hours." },
  { icon: "receipt", title: "Quote jobs", body: "Receive requests, chat with customers and send official quotations." },
  { icon: "wallet", title: "Get paid", body: "The customer confirms the job and 90% goes to your wallet, ready to withdraw." },
];

export const REQUIREMENTS = [
  "18 years or older and living in Lagos",
  "Valid NIN slip, national ID or international passport",
  "Utility bill from the last 3 months as proof of address",
  "A Nigerian bank account in your name for payouts",
  "A smartphone to receive requests and chat with customers",
];

export const STORIES = [
  { name: "Adaeze Okonkwo", role: "Home cleaning · Lekki", avatar: "/design/av1.jpg", quote: "I left my agency job and now run my own schedule. Customers find me, I quote, and I'm paid without chasing anyone.", stat: "310 jobs" },
  { name: "Tunde Bakare", role: "Kitchen deep clean · Ikeja", avatar: "/design/av2.jpg", quote: "The quotation system is fair. I see photos before I price, so there are no arguments on the day.", stat: "4.8 rating" },
  { name: "Zainab Bello", role: "Bathroom & tiles · Surulere", avatar: "/design/av5.jpg", quote: "Withdrawals hit my GTBank account the next day. It feels like having a real business.", stat: "176 jobs" },
];

export const FAQ = [
  { q: "How much does it cost to join?", a: "Joining is free. Alihome only takes a 10% commission on jobs that customers pay for through the app." },
  { q: "Who sets the price?", a: "You do. There are no fixed prices on Alihome: you chat with the customer, see their photos and send an official quotation for each job." },
  { q: "When do I get paid?", a: `The customer pays through ${PAY_NAME} when they accept your quotation, and Alihome holds the money. When they confirm the job, or 3 days after you mark it done with no dispute, your 90% goes to your Alihome wallet and you can request a withdrawal to your bank anytime.` },
  { q: "Can I take cash from customers?", a: "No. Every job is paid through Alihome. If a customer offers cash or a direct transfer, ask them to pay in the app. Requesting or collecting payment outside Alihome can lead to suspension." },
  { q: "What if a customer is unhappy with the job?", a: "They can open a dispute before confirming. The payment stays held, you give your side with photos, and the Alihome team decides: release the payment, ask you to return and fix the work, or refund part or all of it." },
  { q: "How long does verification take?", a: "Most applications are reviewed within 24 hours. We check your ID and proof of address. Then you add photos and details of your service, and once that is reviewed customers can find you." },
  { q: "Which services can I offer?", a: "Cleaning is live in Lagos now: home, deep, office, kitchen, bathroom, sofa and move-in/move-out cleaning. Plumbing, electrical, AC repair and more are coming soon." },
  { q: "Can I choose where I work?", a: "Yes. Pick the areas you serve (Lekki, Ikoyi, Victoria Island, Ikeja, Yaba, Surulere and more) and change them anytime." },
];

export const AVG_JOB = 35000;
