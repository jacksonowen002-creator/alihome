import { bookings, customers, providers, services } from "./data";

export function providerById(id: string) {
  const provider = providers.find((item) => item.id === id);
  if (!provider) throw new Error(`Unknown provider ${id}`);
  return provider;
}

export function customerById(id: string) {
  const customer = customers.find((item) => item.id === id);
  if (!customer) throw new Error(`Unknown customer ${id}`);
  return customer;
}

export function serviceById(id: string) {
  const service = services.find((item) => item.id === id);
  if (!service) throw new Error(`Unknown service ${id}`);
  return service;
}

export function bookingById(id: string) {
  const booking = bookings.find((item) => item.id === id);
  if (!booking) throw new Error(`Unknown booking ${id}`);
  return booking;
}
