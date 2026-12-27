const COUNTRY_TO_ISO: Record<string, string> = {
  "United States": "US",
  "United States of America": "US",
  Indonesia: "ID",
  Singapore: "SG",
  "United Kingdom": "GB",
  Germany: "DE",
  "The Netherlands": "NL",
  Netherlands: "NL",
  Canada: "CA",
  China: "CN",
  Japan: "JP",
  France: "FR",
  Ukraine: "UA",
  Brazil: "BR",
  Argentina: "AR",
  Belgium: "BE",
  India: "IN",
  Spain: "ES",
  "Costa Rica": "CR",
  Taiwan: "TW",
  Russia: "RU",
  "Russian Federation": "RU",
  "South Korea": "KR",
  "Republic of Korea": "KR",
  "Hong Kong": "HK",
  Australia: "AU",
  Vietnam: "VN",
  "Viet Nam": "VN",
  Malaysia: "MY",
  Thailand: "TH",
  Philippines: "PH",
  Poland: "PL",
  Italy: "IT",
  Sweden: "SE",
  Finland: "FI",
  Switzerland: "CH",
  Norway: "NO",
  Ireland: "IE",
  Romania: "RO",
  Turkey: "TR",
  "Türkiye": "TR",
  Mexico: "MX",
  Colombia: "CO",
  Chile: "CL",
  "South Africa": "ZA",
  Egypt: "EG",
  Nigeria: "NG",
  "United Arab Emirates": "AE",
  "Saudi Arabia": "SA",
  Israel: "IL",
  Iran: "IR",
  "Iran, Islamic Republic of": "IR",
  Pakistan: "PK",
  Bangladesh: "BD",
  Bulgaria: "BG",
  Czechia: "CZ",
  "Czech Republic": "CZ",
  Austria: "AT",
  Portugal: "PT",
  Denmark: "DK",
  Greece: "GR",
  Hungary: "HU",
  "New Zealand": "NZ",
  Peru: "PE",
  Venezuela: "VE",
  Ecuador: "EC",
  Morocco: "MA",
  Kenya: "KE",
  Lithuania: "LT",
  Latvia: "LV",
  Estonia: "EE",
  Slovakia: "SK",
  Slovenia: "SI",
  Croatia: "HR",
  Serbia: "RS",
  Belarus: "BY",
  Kazakhstan: "KZ",
  Georgia: "GE",
  Moldova: "MD",
  "Republic of Moldova": "MD",
  Luxembourg: "LU",
  Iceland: "IS",
  Panama: "PA",
  Guatemala: "GT",
  Cambodia: "KH",
  Myanmar: "MM",
  "Sri Lanka": "LK",
  Nepal: "NP",
  Qatar: "QA",
  Kuwait: "KW",
  Oman: "OM",
  Jordan: "JO",
  Iraq: "IQ",
  Tunisia: "TN",
  Algeria: "DZ",
  Ghana: "GH",
  "Puerto Rico": "PR",
  Seychelles: "SC",
  Cyprus: "CY",
  Malta: "MT",
};

const ISO_TO_COUNTRY: Record<string, string> = {
  US: "Amerika Serikat",
  ID: "Indonesia",
  SG: "Singapura",
  GB: "Inggris",
  DE: "Jerman",
  NL: "Belanda",
  CA: "Kanada",
  CN: "Tiongkok",
  JP: "Jepang",
  FR: "Prancis",
  UA: "Ukraina",
  BR: "Brasil",
  AR: "Argentina",
  BE: "Belgia",
  IN: "India",
  ES: "Spanyol",
  CR: "Kosta Rika",
  TW: "Taiwan",
  RU: "Rusia",
  KR: "Korea Selatan",
  HK: "Hong Kong",
  AU: "Australia",
  VN: "Vietnam",
  MY: "Malaysia",
  TH: "Thailand",
  PH: "Filipina",
  PL: "Polandia",
  IT: "Italia",
  SE: "Swedia",
  FI: "Finlandia",
  CH: "Swiss",
  NO: "Norwegia",
  IE: "Irlandia",
  RO: "Rumania",
  TR: "Turki",
  MX: "Meksiko",
  CO: "Kolombia",
  CL: "Chili",
  ZA: "Afrika Selatan",
  EG: "Mesir",
  NG: "Nigeria",
  AE: "Uni Emirat Arab",
  SA: "Arab Saudi",
  IL: "Israel",
  IR: "Iran",
  PK: "Pakistan",
  BD: "Bangladesh",
  BG: "Bulgaria",
  CZ: "Ceko",
  AT: "Austria",
  PT: "Portugal",
  DK: "Denmark",
  GR: "Yunani",
  HU: "Hungaria",
  NZ: "Selandia Baru",
  PE: "Peru",
  VE: "Venezuela",
  EC: "Ekuador",
  MA: "Maroko",
  KE: "Kenya",
  LT: "Lituania",
  LV: "Latvia",
  EE: "Estonia",
  SK: "Slowakia",
  SI: "Slovenia",
  HR: "Kroasia",
  RS: "Serbia",
  BY: "Belarus",
  KZ: "Kazakhstan",
  GE: "Georgia",
  MD: "Moldova",
  LU: "Luksemburg",
  IS: "Islandia",
  PA: "Panama",
  GT: "Guatemala",
  KH: "Kamboja",
  MM: "Myanmar",
  LK: "Sri Lanka",
  NP: "Nepal",
  QA: "Qatar",
  KW: "Kuwait",
  OM: "Oman",
  JO: "Yordania",
  IQ: "Irak",
  TN: "Tunisia",
  DZ: "Aljazair",
  GH: "Ghana",
  PR: "Puerto Riko",
  SC: "Seychelles",
  CY: "Siprus",
  MT: "Malta",
  LOCAL: "Jaringan Lokal",
};

const EN_TO_ID_COUNTRY: Record<string, string> = {
  "United States": "Amerika Serikat",
  "United States of America": "Amerika Serikat",
  "United Kingdom": "Inggris",
  Germany: "Jerman",
  Netherlands: "Belanda",
  "The Netherlands": "Belanda",
  Singapore: "Singapura",
  China: "Tiongkok",
  Japan: "Jepang",
  France: "Prancis",
  Russia: "Rusia",
  "Russian Federation": "Rusia",
  "South Korea": "Korea Selatan",
  "Republic of Korea": "Korea Selatan",
  Cambodia: "Kamboja",
  Poland: "Polandia",
  Czechia: "Ceko",
  "Czech Republic": "Ceko",
  Brazil: "Brasil",
  Sweden: "Swedia",
  Romania: "Rumania",
};

const ISO_TO_ATLAS_NAME: Record<string, string> = {
  US: "United States of America",
  RU: "Russia",
  KR: "South Korea",
  CZ: "Czechia",
  NL: "Netherlands",
  GB: "United Kingdom",
  TW: "Taiwan",
  VN: "Vietnam",
  IR: "Iran",
  TR: "Turkey",
  MD: "Moldova",
  BA: "Bosnia and Herz.",
};

const NORMALIZED_TO_ISO: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [name, iso] of Object.entries(COUNTRY_TO_ISO)) {
    map[name.toLowerCase()] = iso;
  }
  for (const [iso, idName] of Object.entries(ISO_TO_COUNTRY)) {
    if (iso !== "LOCAL") {
      map[idName.toLowerCase()] = iso;
    }
  }
  return map;
})();

export function getCountryCode(countryOrIso?: string | null): string {
  if (!countryOrIso) return "--";
  const trimmed = countryOrIso.trim();
  if (!trimmed) return "--";
  if (trimmed.length === 2 && /^[A-Za-z]{2}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const direct =
    COUNTRY_TO_ISO[trimmed] || NORMALIZED_TO_ISO[trimmed.toLowerCase()];
  if (direct) return direct;
  return trimmed.slice(0, 2).toUpperCase();
}

export function normalizeCountryName(countryOrIso?: string | null): string {
  if (!countryOrIso) return "Tidak Diketahui";
  const trimmed = countryOrIso.trim();
  if (!trimmed) return "Tidak Diketahui";
  const upper = trimmed.toUpperCase();
  if (ISO_TO_COUNTRY[upper]) return ISO_TO_COUNTRY[upper];
  if (EN_TO_ID_COUNTRY[trimmed]) return EN_TO_ID_COUNTRY[trimmed];
  const iso = NORMALIZED_TO_ISO[trimmed.toLowerCase()];
  if (iso && ISO_TO_COUNTRY[iso]) return ISO_TO_COUNTRY[iso];
  return trimmed;
}

/**
 * Returns an English country name matching world-atlas TopoJSON feature names
 * so the Geo map highlights countries correctly even when display labels are Indonesian.
 */
export function getAtlasCountryName(countryOrIso?: string | null): string {
  const code = getCountryCode(countryOrIso);
  if (ISO_TO_ATLAS_NAME[code]) return ISO_TO_ATLAS_NAME[code];
  for (const [enName, iso] of Object.entries(COUNTRY_TO_ISO)) {
    if (iso === code) return enName;
  }
  return countryOrIso || "";
}
