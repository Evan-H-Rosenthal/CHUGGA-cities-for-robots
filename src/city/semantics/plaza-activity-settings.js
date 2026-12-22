// Percentages of ordinary plazas. These are goals; every installed module
// must independently satisfy geometric and navigation constraints.
export const amenityDefaults = { social: 38, cart: 10, newsstand: 5, kiosk: 3, fountain: 1, sculpture: 3 };

export const vendorVariants = {
  cart: { length: 1.8, width: 1, serviceDepth: 1.2, queueDepth: 0.9 },
  newsstand: { length: 2.4, width: 1.5, serviceDepth: 1.4, queueDepth: 1.1 },
  kiosk: { length: 3, width: 2.1, serviceDepth: 1.5, queueDepth: 1.4 },
};
