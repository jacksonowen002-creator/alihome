/**
 * Terms, privacy and refund policy. They describe how the app works today (10% commission, payment held until the
 * customer confirms, 3 days to answer). A lawyer should review them before launch; change the date when they change.
 */
import { PAY_NAME, REFUND_WAIT } from "@/lib/pay-provider";
import { PIXELS } from "@/lib/pixels";
import { COMMISSION_RATE, AUTO_RELEASE_DAYS } from "@/lib/data/rules";

export type Legal = { slug: string; title: string; description: string; sections: { h: string; p: string[] }[] };
export const LEGAL_UPDATED = "2 January 2027";
const PCT = `${COMMISSION_RATE * 100}%`;

export const LEGAL: Legal[] = [
  {
    slug: "terms",
    title: "Terms of use",
    description: "The rules for booking and providing home services on Alihome.",
    sections: [
      { h: "What Alihome does", p: ["Alihome connects customers with independent home-service providers in Nigeria. Providers are not our employees. The job itself is an agreement between the customer and the provider; Alihome runs the app, checks providers and handles the payment."] },
      { h: "Your account", p: ["Give your real name and a phone number or email that belongs to you. You sign in with a one-time code: never share it, also not with someone who says they work for Alihome.", "You must be 18 or older to book or provide services."] },
      { h: "Quotations and bookings", p: ["Prices are agreed per job. The provider sends an official quotation, and a booking exists once the customer accepts it and pays.", "Either side can ask to move a booked job. The booked time stays until the other side accepts the new one."] },
      { h: "Payments", p: [`All payments go through Alihome with ${PAY_NAME}. We hold the money until the customer confirms the work, or until ${AUTO_RELEASE_DAYS} days after the provider marks the job done if the customer neither confirms nor opens a dispute.`, "Asking for or making payments outside Alihome breaks these terms. Those payments are not protected, and we can close the account."] },
      { h: "For providers", p: [`Alihome keeps ${PCT} of each released payment as commission. The rest goes to the provider's wallet and can be withdrawn to a Nigerian bank account in the provider's name.`, "Send correct identity documents, describe services honestly, and do the work with care. You are responsible for your own taxes, tools and helpers."] },
      { h: "Disputes", p: ["If the work is not right, open a dispute before the payment is released. Both sides can explain and add photos. Alihome then decides: release the payment, have the provider return to fix the work, or refund part or all of it."] },
      { h: "What is not allowed", p: ["Fake reviews, harassment, unsafe or illegal work, using someone else's identity, and using contact details from Alihome for anything but the booking. We can pause or close accounts that do this."] },
      { h: "Our responsibility", p: ["We check identity documents and follow up on complaints, but we do not do the work and cannot promise its result. Nothing here limits rights you have under Nigerian consumer protection law.", "These terms follow the laws of the Federal Republic of Nigeria."] },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    description: "What personal data Alihome keeps, why, and your rights.",
    sections: [
      { h: "What we collect", p: ["Your name, phone number and email; the addresses you save; your bookings, messages, photos and reviews; and, for providers, identity documents and bank account details.", `Card details go straight to ${PAY_NAME}. Alihome never sees or stores them.`] },
      { h: "Why we use it", p: ["To run your bookings and payments, to check providers, to answer you, to settle disputes, and to keep the service safe. Offers are sent only while you have them switched on."] },
      { h: "Who sees it", p: ["The provider you request sees your name, the job details and the job address. Customers see a provider's name, photo, services and reviews.", "Messages are checked automatically for phone numbers, bank details and requests to pay outside Alihome. Alihome staff can read bookings and conversations to help you, settle a dispute or prevent fraud. Each time staff open a conversation from chat monitoring, or a provider's identity documents, it is recorded.", `We share data with ${PAY_NAME} for payments, with our hosting and email services, and with authorities when the law requires it. We do not sell personal data.`] },
      { h: "Cookies", p: [
        "We use one necessary cookie that keeps you signed in, and storage in your browser for your settings.",
        ...(PIXELS ? ["To see which of our ads work, we use the Meta (Facebook and Instagram) and TikTok pixels, which set advertising cookies. They learn which pages and services you open, that you created an account, that you sent a request for a service, and that you paid for a booking and the amount, together with your IP address and browser details. We do not send them your name, phone number, email, address or messages. You can block them with your browser's cookie settings, and manage ads in your Facebook, Instagram and TikTok settings."] : ["There are no advertising cookies."]),
      ] },
      { h: "How long we keep it", p: ["As long as you have an account. When you delete it, your name, contacts, addresses and photo are removed. Payment and booking records stay, without your name, for as long as Nigerian tax and accounting law requires."] },
      { h: "Your rights", p: ["Under the Nigeria Data Protection Act 2023 you can ask for a copy of your data, correct it, delete it, or object to how it is used. Change your details or delete your account in the app under Account, or write to us from the support page. You can also complain to the Nigeria Data Protection Commission."] },
    ],
  },
  {
    slug: "refunds",
    title: "Refund policy",
    description: "When you get your money back on Alihome, and how long it takes.",
    sections: [
      { h: "Before the job starts", p: ["Cancel any time before the provider starts the job and you get everything back. If the provider cancels, you also get everything back."] },
      { h: "When the work is not right", p: [`Don't confirm the job. Open a dispute from the booking, at the latest ${AUTO_RELEASE_DAYS} days after the provider marked it done. The money stays held while we look into it. You can ask for the work to be fixed, for a partial refund or for a full refund.`] },
      { h: "After you confirm", p: ["Confirming releases the payment to the provider, so check the work first. If something serious comes up later, report it from the booking and we will look at what is possible."] },
      { h: "How refunds are paid", p: [`Refunds go back to the card or account you paid with, through ${PAY_NAME}. Banks usually show them within ${REFUND_WAIT}. You see the refund on the booking as soon as we send it.`] },
      { h: "Payments outside Alihome", p: ["We can't refund cash or direct transfers. Pay only in the app."] },
    ],
  },
];
