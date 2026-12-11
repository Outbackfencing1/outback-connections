// lib/postcode-input.ts
// Parses what someone typed into a location box:
// - 4 digits -> exact Australian postcode ("2800")
// - 1–3 digits -> deliberate prefix search ("28" for Central West)
// - Recognised rural Australian town/locality -> resolves to its primary postcode
//   ("Orange" -> 2800, "Molong" -> 2866, "Dubbo" -> 2830, etc.)
// - Anything else -> invalid/typo ("abc"), so the page explains clearly instead
//   of showing a false empty state.

export type PostcodeInput =
  | { kind: "none" }
  | { kind: "invalid"; raw: string }
  | { kind: "prefix"; value: string }
  | { kind: "postcode"; value: string }
  | { kind: "town"; value: string; townLabel: string; state: string };

type TownEntry = { label: string; postcode: string; state: string };

const RURAL_TOWN_DIRECTORY: Record<string, TownEntry> = {
  // Central West, Tablelands & Orana NSW
  orange: { label: "Orange", postcode: "2800", state: "NSW" },
  cargo: { label: "Cargo", postcode: "2800", state: "NSW" },
  borenore: { label: "Borenore", postcode: "2800", state: "NSW" },
  lucknow: { label: "Lucknow", postcode: "2800", state: "NSW" },
  "spring hill": { label: "Spring Hill", postcode: "2800", state: "NSW" },
  "mullion creek": { label: "Mullion Creek", postcode: "2800", state: "NSW" },
  molong: { label: "Molong", postcode: "2866", state: "NSW" },
  cudal: { label: "Cudal", postcode: "2864", state: "NSW" },
  manildra: { label: "Manildra", postcode: "2865", state: "NSW" },
  cumnock: { label: "Cumnock", postcode: "2867", state: "NSW" },
  yeoval: { label: "Yeoval", postcode: "2868", state: "NSW" },
  millthorpe: { label: "Millthorpe", postcode: "2798", state: "NSW" },
  blayney: { label: "Blayney", postcode: "2799", state: "NSW" },
  carcoar: { label: "Carcoar", postcode: "2791", state: "NSW" },
  canowindra: { label: "Canowindra", postcode: "2804", state: "NSW" },
  eugowra: { label: "Eugowra", postcode: "2806", state: "NSW" },
  gooloogong: { label: "Gooloogong", postcode: "2805", state: "NSW" },
  bathurst: { label: "Bathurst", postcode: "2795", state: "NSW" },
  kelso: { label: "Kelso", postcode: "2795", state: "NSW" },
  perthville: { label: "Perthville", postcode: "2795", state: "NSW" },
  oberon: { label: "Oberon", postcode: "2787", state: "NSW" },
  lithgow: { label: "Lithgow", postcode: "2790", state: "NSW" },
  mudgee: { label: "Mudgee", postcode: "2850", state: "NSW" },
  gulgong: { label: "Gulgong", postcode: "2852", state: "NSW" },
  rylstone: { label: "Rylstone", postcode: "2849", state: "NSW" },
  kandos: { label: "Kandos", postcode: "2848", state: "NSW" },
  cowra: { label: "Cowra", postcode: "2794", state: "NSW" },
  grenfell: { label: "Grenfell", postcode: "2810", state: "NSW" },
  young: { label: "Young", postcode: "2594", state: "NSW" },
  boorowa: { label: "Boorowa", postcode: "2586", state: "NSW" },
  harden: { label: "Harden", postcode: "2587", state: "NSW" },
  parkes: { label: "Parkes", postcode: "2870", state: "NSW" },
  "peak hill": { label: "Peak Hill", postcode: "2869", state: "NSW" },
  trundle: { label: "Trundle", postcode: "2875", state: "NSW" },
  tullamore: { label: "Tullamore", postcode: "2874", state: "NSW" },
  forbes: { label: "Forbes", postcode: "2871", state: "NSW" },
  condobolin: { label: "Condobolin", postcode: "2877", state: "NSW" },
  "lake cargelligo": { label: "Lake Cargelligo", postcode: "2672", state: "NSW" },
  "west wyalong": { label: "West Wyalong", postcode: "2671", state: "NSW" },
  wyalong: { label: "West Wyalong", postcode: "2671", state: "NSW" },
  dubbo: { label: "Dubbo", postcode: "2830", state: "NSW" },
  wellington: { label: "Wellington", postcode: "2820", state: "NSW" },
  narromine: { label: "Narromine", postcode: "2821", state: "NSW" },
  trangie: { label: "Trangie", postcode: "2823", state: "NSW" },
  gilgandra: { label: "Gilgandra", postcode: "2827", state: "NSW" },
  coonamble: { label: "Coonamble", postcode: "2829", state: "NSW" },
  warren: { label: "Warren", postcode: "2824", state: "NSW" },
  nyngan: { label: "Nyngan", postcode: "2825", state: "NSW" },
  cobar: { label: "Cobar", postcode: "2835", state: "NSW" },
  bourke: { label: "Bourke", postcode: "2840", state: "NSW" },
  brewarrina: { label: "Brewarrina", postcode: "2839", state: "NSW" },
  coonabarabran: { label: "Coonabarabran", postcode: "2357", state: "NSW" },
  coolah: { label: "Coolah", postcode: "2843", state: "NSW" },
  dunedoo: { label: "Dunedoo", postcode: "2844", state: "NSW" },
  walgett: { label: "Walgett", postcode: "2832", state: "NSW" },
  "lightning ridge": { label: "Lightning Ridge", postcode: "2834", state: "NSW" },

  // Riverina, Southern Tablelands, South Coast, Hunter, New England & North West NSW
  wagga: { label: "Wagga Wagga", postcode: "2650", state: "NSW" },
  "wagga wagga": { label: "Wagga Wagga", postcode: "2650", state: "NSW" },
  albury: { label: "Albury", postcode: "2640", state: "NSW" },
  corowa: { label: "Corowa", postcode: "2646", state: "NSW" },
  holbrook: { label: "Holbrook", postcode: "2644", state: "NSW" },
  temora: { label: "Temora", postcode: "2666", state: "NSW" },
  cootamundra: { label: "Cootamundra", postcode: "2590", state: "NSW" },
  junee: { label: "Junee", postcode: "2663", state: "NSW" },
  gundagai: { label: "Gundagai", postcode: "2722", state: "NSW" },
  tumut: { label: "Tumut", postcode: "2720", state: "NSW" },
  tumbarumba: { label: "Tumbarumba", postcode: "2653", state: "NSW" },
  griffith: { label: "Griffith", postcode: "2680", state: "NSW" },
  leeton: { label: "Leeton", postcode: "2705", state: "NSW" },
  narrandera: { label: "Narrandera", postcode: "2700", state: "NSW" },
  hay: { label: "Hay", postcode: "2711", state: "NSW" },
  deniliquin: { label: "Deniliquin", postcode: "2710", state: "NSW" },
  finley: { label: "Finley", postcode: "2713", state: "NSW" },
  jerilderie: { label: "Jerilderie", postcode: "2716", state: "NSW" },
  balranald: { label: "Balranald", postcode: "2715", state: "NSW" },
  wentworth: { label: "Wentworth", postcode: "2648", state: "NSW" },
  "broken hill": { label: "Broken Hill", postcode: "2880", state: "NSW" },
  goulburn: { label: "Goulburn", postcode: "2580", state: "NSW" },
  crookwell: { label: "Crookwell", postcode: "2583", state: "NSW" },
  yass: { label: "Yass", postcode: "2582", state: "NSW" },
  braidwood: { label: "Braidwood", postcode: "2622", state: "NSW" },
  queanbeyan: { label: "Queanbeyan", postcode: "2620", state: "NSW" },
  cooma: { label: "Cooma", postcode: "2630", state: "NSW" },
  bombala: { label: "Bombala", postcode: "2632", state: "NSW" },
  jindabyne: { label: "Jindabyne", postcode: "2627", state: "NSW" },
  bega: { label: "Bega", postcode: "2550", state: "NSW" },
  nowra: { label: "Nowra", postcode: "2541", state: "NSW" },
  "moss vale": { label: "Moss Vale", postcode: "2577", state: "NSW" },
  bowral: { label: "Bowral", postcode: "2576", state: "NSW" },
  tamworth: { label: "Tamworth", postcode: "2340", state: "NSW" },
  gunnedah: { label: "Gunnedah", postcode: "2380", state: "NSW" },
  quirindi: { label: "Quirindi", postcode: "2343", state: "NSW" },
  scone: { label: "Scone", postcode: "2337", state: "NSW" },
  muswellbrook: { label: "Muswellbrook", postcode: "2333", state: "NSW" },
  singleton: { label: "Singleton", postcode: "2330", state: "NSW" },
  maitland: { label: "Maitland", postcode: "2320", state: "NSW" },
  armidale: { label: "Armidale", postcode: "2350", state: "NSW" },
  uralla: { label: "Uralla", postcode: "2358", state: "NSW" },
  walcha: { label: "Walcha", postcode: "2354", state: "NSW" },
  "glen innes": { label: "Glen Innes", postcode: "2370", state: "NSW" },
  inverell: { label: "Inverell", postcode: "2360", state: "NSW" },
  tenterfield: { label: "Tenterfield", postcode: "2372", state: "NSW" },
  moree: { label: "Moree", postcode: "2400", state: "NSW" },
  narrabri: { label: "Narrabri", postcode: "2390", state: "NSW" },
  "wee waa": { label: "Wee Waa", postcode: "2388", state: "NSW" },
  warialda: { label: "Warialda", postcode: "2402", state: "NSW" },
  bingara: { label: "Bingara", postcode: "2404", state: "NSW" },
  taree: { label: "Taree", postcode: "2430", state: "NSW" },
  gloucester: { label: "Gloucester", postcode: "2422", state: "NSW" },
  "port macquarie": { label: "Port Macquarie", postcode: "2444", state: "NSW" },
  wauchope: { label: "Wauchope", postcode: "2446", state: "NSW" },
  kempsey: { label: "Kempsey", postcode: "2440", state: "NSW" },
  "coffs harbour": { label: "Coffs Harbour", postcode: "2450", state: "NSW" },
  grafton: { label: "Grafton", postcode: "2460", state: "NSW" },
  casino: { label: "Casino", postcode: "2470", state: "NSW" },
  kyogle: { label: "Kyogle", postcode: "2474", state: "NSW" },
  lismore: { label: "Lismore", postcode: "2480", state: "NSW" },

  // Regional VIC, QLD, SA, WA, TAS, NT
  bendigo: { label: "Bendigo", postcode: "3550", state: "VIC" },
  ballarat: { label: "Ballarat", postcode: "3350", state: "VIC" },
  shepparton: { label: "Shepparton", postcode: "3630", state: "VIC" },
  echuca: { label: "Echuca", postcode: "3564", state: "VIC" },
  wangaratta: { label: "Wangaratta", postcode: "3677", state: "VIC" },
  wodonga: { label: "Wodonga", postcode: "3690", state: "VIC" },
  benalla: { label: "Benalla", postcode: "3672", state: "VIC" },
  "swan hill": { label: "Swan Hill", postcode: "3585", state: "VIC" },
  mildura: { label: "Mildura", postcode: "3500", state: "VIC" },
  horsham: { label: "Horsham", postcode: "3400", state: "VIC" },
  hamilton: { label: "Hamilton", postcode: "3300", state: "VIC" },
  warrnambool: { label: "Warrnambool", postcode: "3280", state: "VIC" },
  colac: { label: "Colac", postcode: "3250", state: "VIC" },
  sale: { label: "Sale", postcode: "3850", state: "VIC" },
  bairnsdale: { label: "Bairnsdale", postcode: "3875", state: "VIC" },
  warragul: { label: "Warragul", postcode: "3820", state: "VIC" },
  toowoomba: { label: "Toowoomba", postcode: "4350", state: "QLD" },
  warwick: { label: "Warwick", postcode: "4370", state: "QLD" },
  stanthorpe: { label: "Stanthorpe", postcode: "4380", state: "QLD" },
  dalby: { label: "Dalby", postcode: "4405", state: "QLD" },
  chinchilla: { label: "Chinchilla", postcode: "4413", state: "QLD" },
  roma: { label: "Roma", postcode: "4455", state: "QLD" },
  "st george": { label: "St George", postcode: "4487", state: "QLD" },
  goondiwindi: { label: "Goondiwindi", postcode: "4390", state: "QLD" },
  kingaroy: { label: "Kingaroy", postcode: "4610", state: "QLD" },
  gympie: { label: "Gympie", postcode: "4570", state: "QLD" },
  bundaberg: { label: "Bundaberg", postcode: "4670", state: "QLD" },
  emerald: { label: "Emerald", postcode: "4720", state: "QLD" },
  rockhampton: { label: "Rockhampton", postcode: "4700", state: "QLD" },
  mackay: { label: "Mackay", postcode: "4740", state: "QLD" },
  "charters towers": { label: "Charters Towers", postcode: "4820", state: "QLD" },
  townsville: { label: "Townsville", postcode: "4810", state: "QLD" },
  "mount isa": { label: "Mount Isa", postcode: "4825", state: "QLD" },
  longreach: { label: "Longreach", postcode: "4730", state: "QLD" },
  charleville: { label: "Charleville", postcode: "4470", state: "QLD" },
  "mount gambier": { label: "Mount Gambier", postcode: "5290", state: "SA" },
  naracoorte: { label: "Naracoorte", postcode: "5271", state: "SA" },
  bordertown: { label: "Bordertown", postcode: "5268", state: "SA" },
  "murray bridge": { label: "Murray Bridge", postcode: "5253", state: "SA" },
  clare: { label: "Clare", postcode: "5453", state: "SA" },
  "port pirie": { label: "Port Pirie", postcode: "5540", state: "SA" },
  "port augusta": { label: "Port Augusta", postcode: "5700", state: "SA" },
  "port lincoln": { label: "Port Lincoln", postcode: "5606", state: "SA" },
  renmark: { label: "Renmark", postcode: "5341", state: "SA" },
  bunbury: { label: "Bunbury", postcode: "6230", state: "WA" },
  albany: { label: "Albany", postcode: "6330", state: "WA" },
  narrogin: { label: "Narrogin", postcode: "6312", state: "WA" },
  northam: { label: "Northam", postcode: "6401", state: "WA" },
  geraldton: { label: "Geraldton", postcode: "6530", state: "WA" },
  kalgoorlie: { label: "Kalgoorlie", postcode: "6430", state: "WA" },
  esperance: { label: "Esperance", postcode: "6450", state: "WA" },
  launceston: { label: "Launceston", postcode: "7250", state: "TAS" },
  devonport: { label: "Devonport", postcode: "7310", state: "TAS" },
  burnie: { label: "Burnie", postcode: "7320", state: "TAS" },
  "alice springs": { label: "Alice Springs", postcode: "0870", state: "NT" },
  katherine: { label: "Katherine", postcode: "0850", state: "NT" },
};

function normaliseTownKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[,()]/g, " ")
    .replace(/\b(nsw|vic|qld|sa|wa|tas|nt|act|australia)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function checkPostcodeInput(raw: string | null | undefined): PostcodeInput {
  const value = (raw ?? "").trim();
  if (!value) return { kind: "none" };
  if (/^\d{4}$/.test(value)) return { kind: "postcode", value };
  if (/^\d{1,3}$/.test(value)) return { kind: "prefix", value };

  // Also handle combined "Orange 2800" or "2800 Orange"
  const embeddedFour = value.match(/\b(\d{4})\b/);
  if (embeddedFour && !/\d{5,}/.test(value)) {
    return { kind: "postcode", value: embeddedFour[1] };
  }

  const key = normaliseTownKey(value);
  if (key && RURAL_TOWN_DIRECTORY[key]) {
    const match = RURAL_TOWN_DIRECTORY[key];
    return {
      kind: "town",
      value: match.postcode,
      townLabel: match.label,
      state: match.state,
    };
  }

  return { kind: "invalid", raw: value.slice(0, 40) };
}

/** The value to filter on: a postcode, deliberate prefix, or resolved town postcode — never a typo. */
export function postcodeFilterValue(input: PostcodeInput): string {
  if (
    input.kind === "postcode" ||
    input.kind === "prefix" ||
    input.kind === "town"
  ) {
    return input.value;
  }
  return "";
}
