export type Category =
  | "Cleaning"
  | "Plumbing"
  | "Electrical"
  | "AC repair"
  | "Painting"
  | "Pest control"
  | "Laundry";

export type ProviderStatus = "pending" | "verified" | "suspended";

export type BookingStatus =
  | "requested"
  | "quoted"
  | "confirmed"
  | "in_progress"
  | "awaiting_payment"
  | "completed"
  | "cancelled";

export type ComplaintStatus = "open" | "investigating" | "resolved" | "refunded";

export type Person = {
  id: string;
  name: string;
  photo: string;
  area: string;
  phone: string;
  email: string;
};

export type Provider = Person & {
  category: Category;
  rating: number;
  jobs: number;
  status: ProviderStatus;
  joined: string;
  bio: string;
  rate: string;
  documents: { name: string; state: "uploaded" | "missing" | "rejected" }[];
};

export type Customer = Person & {
  since: string;
  bookings: number;
  spend: number;
};

export type Service = {
  id: string;
  slug: string;
  name: string;
  category: Category;
  area: string;
  priceFrom: number;
  duration: string;
  rating: number;
  reviews: number;
  image: string;
  providerId: string;
  summary: string;
  includes: string[];
  offer?: string;
};

export type Booking = {
  id: string;
  code: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  area: string;
  address: string;
  when: string;
  dateLabel: string;
  amount: number;
  status: BookingStatus;
  notes: string;
};

export type Thread = {
  id: string;
  bookingId: string;
  unread: number;
  messages: { id: string; from: "customer" | "provider"; text: string; time: string }[];
};

export type Complaint = {
  id: string;
  code: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  topic: string;
  body: string;
  status: ComplaintStatus;
  amount: number;
  opened: string;
};

export type Review = {
  id: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  stars: number;
  text: string;
  hidden: boolean;
  date: string;
};

export type Payment = {
  id: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  gross: number;
  commission: number;
  net: number;
  channel: string;
  status: "settled" | "pending" | "failed";
  date: string;
};

export type Withdrawal = {
  id: string;
  providerId: string;
  amount: number;
  bank: string;
  status: "pending" | "approved" | "paid" | "rejected";
  requested: string;
};

export type AreaToggle = { name: string; homes: number; enabled: boolean };
export type CategoryToggle = { name: Category; enabled: boolean; liveJobs: number };
export type Banner = {
  id: string;
  title: string;
  placement: string;
  image: string;
  active: boolean;
};
