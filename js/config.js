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
  // Home page (index.html) certificates, from assets/factory/certs/. Issued to DECNO Group (the manufacturer).
  // show:false = not shown. The ISO and FloorScore certificates on the manufacturer's site have EXPIRED
  // (ISO valid to 21 May 2026, FloorScore to 31 Aug 2022) — ask the manufacturer for current copies, replace the
  // files in assets/factory/certs/ and switch them on.
  certificates: [
    { id: "ce-cpr-en14041", show: true, en: ["CE · EN 14041", "Verification of CPR compliance for SPC rigid-core flooring. SGS, 2019."], lv: ["CE · EN 14041", "CPR atbilstības verifikācija SPC cietās serdes grīdai. SGS, 2019."] },
    { id: "sgs-spc-2024", show: true, en: ["SGS test report", "SPC flooring 1500 × 228 × 6.5 mm with IXPE underlay. SGS, January 2024."], lv: ["SGS testa pārskats", "SPC grīda 1500 × 228 × 6,5 mm ar IXPE pamatni. SGS, 2024. gada janvāris."] },
    { id: "sgs-phthalates-2020", show: true, en: ["SGS phthalates test", "SPC floor tested to the US CPSC phthalates rule: pass. SGS, April 2020."], lv: ["SGS ftalātu tests", "SPC grīda pārbaudīta pēc ASV CPSC ftalātu prasībām: atbilst. SGS, 2020. gada aprīlis."] },
    { id: "iso-9001", show: false, en: ["ISO 9001", "Quality management system. Valid to 21 May 2026."], lv: ["ISO 9001", "Kvalitātes vadības sistēma. Derīgs līdz 2026. gada 21. maijam."] },
    { id: "iso-14001", show: false, en: ["ISO 14001", "Environmental management system. Valid to 21 May 2026."], lv: ["ISO 14001", "Vides pārvaldības sistēma. Derīgs līdz 2026. gada 21. maijam."] },
    { id: "floorscore-spc", show: false, en: ["FloorScore · SPC", "Indoor air quality certification. Valid to 31 Aug 2022."], lv: ["FloorScore · SPC", "Iekštelpu gaisa kvalitātes sertifikāts. Derīgs līdz 2022. gada 31. augustam."] },
    { id: "floorscore-laminate", show: false, en: ["FloorScore · Laminate", "Indoor air quality certification. Valid to 31 Aug 2022."], lv: ["FloorScore · Lamināts", "Iekštelpu gaisa kvalitātes sertifikāts. Derīgs līdz 2022. gada 31. augustam."] }
  ],
  decorPicks: ["dn2159-18c", "dn1044-3", "dn1023-3", "dn86240-005", "dn94303-6k", "dbw1082l-15", "djc86022-1", "dn1021-4", "dn2001-1", "dn3052-3"]
};
