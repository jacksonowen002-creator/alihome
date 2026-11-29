# Alihome

Home-services marketplace for Lagos: the customer web, the provider web, and the admin desk. The screens follow the Milestone 1 desktop designs — navy `#0B1F3A`, teal `#00A896`, amber `#FFB703`, off-white `#F7F9FB`, and Plus Jakarta Sans. Listings do not show a fixed price. Naira amounts appear on quotations, bookings after a quote, payment, the provider wallet, and admin finance. Photos and the favicon come from the brand pack.

## Run

```bash
npm install
npm run dev
```

The dev server listens on [http://127.0.0.1:4317](http://127.0.0.1:4317).

```bash
npm run lint
npm run build
```

## Routes

Customer web, 1440 wide. The landing is 2794 tall; the other screens are 1024.

| Route | Screen |
| --- | --- |
| `/` | Landing, logged out |
| `/welcome` | Log in or create an account |
| `/location` | Where do you need help? |
| `/services` | Cleaning in Lagos, with filters |
| `/services/standard-home-cleaning` | Service and provider detail |
| `/quote` | Request a quote |
| `/messages` | Chat and the official quotation |
| `/bookings` | Bookings and tracking |
| `/checkout` | Pay with Paystack |
| `/account` | Profile and addresses |

Provider web. The signed-in provider is Emeka Nwosu of Sparkle Pro Cleaning.

| Route | Screen |
| --- | --- |
| `/provider` | Dashboard |
| `/provider/services` | Add a service, with no price field |
| `/provider/requests` | Job request and send a quotation |
| `/provider/payouts` | Earnings and wallet |

Admin, 1440×1024. The signed-in admin is Ernest.

| Route | Screen |
| --- | --- |
| `/admin` | Dashboard |
| `/admin/providers` | Provider verification |
| `/admin/bookings` | Bookings |
| `/admin/payments` | Payments, commission, withdrawals |
| `/admin/locations` | Locations, categories, banners |
| `/admin/complaints` | Complaints and reviews |
| `/admin/customers` | Customer list (extra, not one of the six designed frames) |

The signed-in customer shown in the header is Ada Okafor.
