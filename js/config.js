/* ModuHome site settings — edit these. */
window.MODU_CONFIG = {
  // Where sample requests go (opens the visitor's e-mail app). REPLACE with the real address.
  email: "samples@example.com",
  phone: "+371 0000 0000",
  maxSamples: 8,
  // Show a link to the manufacturer's own product page in the quick view (sends visitors to decnofloorings.com)
  showManufacturerLink: false,
  defaultLang: "en", // "en" or "lv"
  // Layer 04 (SPC core) drawing: "hex" = honeycomb lattice, "triangle" = the earlier triangle lattice
  coreLattice: "hex",
  // Layer 03 (decor film): designs it cycles through, in order. Close-ups with the most visible grain,
  // light and dark alternating. Leave empty [] to pick automatically from data/grain.js (most textured first).
  decorPicks: ["dn2159-18c", "dn1044-3", "dn1023-3", "dn86240-005", "dn94303-6k", "dbw1082l-15", "djc86022-1", "dn1021-4", "dn2001-1", "dn3052-3"]
};
