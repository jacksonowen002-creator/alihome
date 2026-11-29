import {
  banners,
  bookings,
  bookingsByMonth,
  categoryToggles,
  complaints,
  currentCustomer,
  currentProvider,
  customers,
  kpis,
  payments,
  providers,
  reviews,
  services,
  states,
  threads,
  withdrawals,
} from "./data";
import type { Booking, Provider, Service } from "./types";

/**
 * Read models for the UI. Each function is the seam a route handler can replace
 * later. They return copies so client edits do not mutate the module cache by accident
 * when a caller spreads the result.
 */

export async function getServices(): Promise<Service[]> {
  return services.map((item) => ({ ...item, includes: [...item.includes] }));
}

export async function getService(slug: string) {
  const service = services.find((item) => item.slug === slug);
  return service ? { ...service, includes: [...service.includes] } : null;
}

export async function getProviders(): Promise<Provider[]> {
  return providers.map((item) => ({ ...item, documents: item.documents.map((doc) => ({ ...doc })) }));
}

export async function getProvider(id: string) {
  const provider = providers.find((item) => item.id === id);
  return provider ? { ...provider, documents: provider.documents.map((doc) => ({ ...doc })) } : null;
}

export async function getCustomers() {
  return customers.map((item) => ({ ...item }));
}

export async function getBookings(): Promise<Booking[]> {
  return bookings.map((item) => ({ ...item }));
}

export async function getBooking(id: string) {
  const booking = bookings.find((item) => item.id === id || item.code === id);
  return booking ? { ...booking } : null;
}

export async function getThreads() {
  return threads.map((thread) => ({ ...thread, messages: thread.messages.map((message) => ({ ...message })) }));
}

export async function getComplaints() {
  return complaints.map((item) => ({ ...item }));
}

export async function getReviews() {
  return reviews.map((item) => ({ ...item }));
}

export async function getPayments() {
  return payments.map((item) => ({ ...item }));
}

export async function getWithdrawals() {
  return withdrawals.map((item) => ({ ...item }));
}

export async function getCatalog() {
  return {
    states: states.map((item) => ({ ...item })),
    categories: categoryToggles.map((item) => ({ ...item })),
    banners: banners.map((item) => ({ ...item })),
  };
}

export async function getDashboard() {
  return {
    kpis: { ...kpis },
    bookingsByMonth: bookingsByMonth.map((item) => ({ ...item })),
  };
}

export async function getSession() {
  return {
    customer: { ...currentCustomer },
    provider: { ...currentProvider },
  };
}
