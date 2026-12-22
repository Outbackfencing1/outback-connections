// lib/postcode-coords.ts
// How far apart two postcodes are, for "about 55 km away" and for matching a
// fencing job to fencers who travel that far. Pure, importable anywhere.
//
// Hand-keyed town centres for the country within roughly 250 km of Orange,
// which is the area we are starting with. A postcode can cover a lot of ground,
// so every distance is an estimate and is worded that way ("about"). Anything
// not in the table has no distance: the listings page falls back to the region,
// and a job there goes to our team instead of a guess.

export const HOME_POSTCODE = "2800";
export const HOME_TOWN = "Orange";

type Place = readonly [lat: number, lng: number, town: string];

const PLACES: Record<string, Place> = {
  // Orange, Bathurst, Lithgow, Oberon
  "2800": [-33.283, 149.1, "Orange"],
  "2799": [-33.53, 149.25, "Blayney"],
  "2798": [-33.45, 149.19, "Millthorpe"],
  "2797": [-33.68, 149.04, "Lyndhurst"],
  "2795": [-33.42, 149.58, "Bathurst"],
  "2792": [-33.65, 149.07, "Mandurama"],
  "2791": [-33.61, 149.14, "Carcoar"],
  "2790": [-33.48, 150.16, "Lithgow"],
  "2787": [-33.7, 149.86, "Oberon"],
  "2786": [-33.59, 150.26, "Mount Victoria"],
  "2785": [-33.64, 150.29, "Blackheath"],
  "2782": [-33.71, 150.37, "Wentworth Falls"],
  "2780": [-33.71, 150.31, "Katoomba"],
  "2777": [-33.7, 150.57, "Springwood"],
  "2845": [-33.41, 150.07, "Wallerawang"],
  "2846": [-33.15, 149.99, "Capertee"],
  "2847": [-33.35, 149.98, "Portland"],
  "2848": [-32.86, 149.97, "Kandos"],
  "2849": [-32.8, 149.97, "Rylstone"],
  // Cowra, Canowindra, Grenfell, Young
  "2793": [-33.75, 148.85, "Woodstock"],
  "2794": [-33.83, 148.69, "Cowra"],
  "2803": [-34.16, 148.45, "Bendick Murrell"],
  "2804": [-33.56, 148.66, "Canowindra"],
  "2805": [-33.6, 148.43, "Gooloogong"],
  "2806": [-33.43, 148.37, "Eugowra"],
  "2807": [-34.04, 148.55, "Koorawatha"],
  "2808": [-33.97, 148.95, "Wyangala"],
  "2809": [-34.04, 148.4, "Greenethorpe"],
  "2810": [-33.9, 148.16, "Grenfell"],
  "2594": [-34.31, 148.3, "Young"],
  "2586": [-34.44, 148.72, "Boorowa"],
  "2587": [-34.55, 148.37, "Harden"],
  "2588": [-34.53, 148.16, "Wallendbeen"],
  "2590": [-34.64, 148.03, "Cootamundra"],
  // Molong, Parkes, Forbes, Condobolin
  "2864": [-33.29, 148.74, "Cudal"],
  "2865": [-33.18, 148.69, "Manildra"],
  "2866": [-33.09, 148.87, "Molong"],
  "2867": [-32.93, 148.75, "Cumnock"],
  "2868": [-32.75, 148.65, "Yeoval"],
  "2869": [-32.73, 148.19, "Peak Hill"],
  "2870": [-33.14, 148.18, "Parkes"],
  "2871": [-33.38, 148.01, "Forbes"],
  "2873": [-32.24, 147.36, "Tottenham"],
  "2874": [-32.63, 147.57, "Tullamore"],
  "2875": [-32.92, 147.71, "Trundle"],
  "2876": [-33.11, 147.8, "Bogan Gate"],
  "2877": [-33.09, 147.15, "Condobolin"],
  // Dubbo, Wellington, Mudgee and north
  "2818": [-32.4, 148.83, "Geurie"],
  "2820": [-32.56, 148.94, "Wellington"],
  "2821": [-32.23, 148.24, "Narromine"],
  "2823": [-32.03, 147.98, "Trangie"],
  "2824": [-31.7, 147.84, "Warren"],
  "2825": [-31.56, 147.19, "Nyngan"],
  "2826": [-31.84, 147.72, "Nevertire"],
  "2827": [-31.71, 148.66, "Gilgandra"],
  "2828": [-31.33, 148.47, "Gulargambone"],
  "2829": [-30.95, 148.39, "Coonamble"],
  "2830": [-32.25, 148.6, "Dubbo"],
  "2831": [-32.1, 148.7, "Eumungerie"],
  "2842": [-31.82, 149.12, "Mendooran"],
  "2843": [-31.83, 149.72, "Coolah"],
  "2844": [-32.01, 149.39, "Dunedoo"],
  "2850": [-32.59, 149.59, "Mudgee"],
  "2852": [-32.36, 149.53, "Gulgong"],
  "2357": [-31.27, 149.28, "Coonabarabran"],
  "2396": [-30.94, 149.07, "Baradine"],
  // Upper Hunter and Liverpool Plains
  "2328": [-32.39, 150.69, "Denman"],
  "2329": [-32.14, 150.35, "Merriwa"],
  "2330": [-32.57, 151.17, "Singleton"],
  "2333": [-32.27, 150.89, "Muswellbrook"],
  "2337": [-32.05, 150.87, "Scone"],
  "2338": [-31.76, 150.84, "Murrurundi"],
  "2343": [-31.51, 150.68, "Quirindi"],
  "2380": [-30.98, 150.25, "Gunnedah"],
  "2381": [-31.12, 150.27, "Curlewis"],
  // Southern Tablelands and Highlands
  "2575": [-34.45, 150.45, "Mittagong"],
  "2576": [-34.48, 150.42, "Bowral"],
  "2577": [-34.55, 150.37, "Moss Vale"],
  "2578": [-34.65, 150.3, "Bundanoon"],
  "2579": [-34.71, 150.01, "Marulan"],
  "2580": [-34.75, 149.72, "Goulburn"],
  "2581": [-34.78, 149.27, "Gunning"],
  "2582": [-34.84, 148.91, "Yass"],
  "2583": [-34.46, 149.47, "Crookwell"],
  "2584": [-34.67, 148.63, "Binalong"],
  "2585": [-34.6, 148.56, "Galong"],
  "2620": [-35.35, 149.23, "Queanbeyan"],
  "2621": [-35.25, 149.44, "Bungendore"],
  // West Wyalong and Riverina edge
  "2663": [-34.87, 147.58, "Junee"],
  "2666": [-34.45, 147.53, "Temora"],
  "2668": [-34.15, 147.39, "Barmedman"],
  "2669": [-33.64, 146.97, "Ungarie"],
  "2671": [-33.92, 147.21, "West Wyalong"],
  "2672": [-33.3, 146.37, "Lake Cargelligo"],
  "2722": [-35.07, 148.1, "Gundagai"],
};

/** Country roads run about a fifth longer than a straight line around here. */
const ROAD_FACTOR = 1.2;

export function knownPostcode(postcode: string | null | undefined): boolean {
  return !!postcode && Object.hasOwn(PLACES, postcode);
}

/** Main town for a postcode in the table, e.g. "Orange". */
export function townFor(postcode: string | null | undefined): string | null {
  return postcode && Object.hasOwn(PLACES, postcode) ? PLACES[postcode][2] : null;
}

/** Estimated driving distance in km, or null when either postcode isn't in the table. */
export function roadKm(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b || !Object.hasOwn(PLACES, a) || !Object.hasOwn(PLACES, b)) return null;
  if (a === b) return 0;
  const [lat1, lng1] = PLACES[a];
  const [lat2, lng2] = PLACES[b];
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR);
}

/** Every postcode in the table within `km` by road, or none when we don't know this one. */
export function postcodesWithin(postcode: string, km: number): string[] {
  return Object.keys(PLACES).filter((p) => {
    const d = roadKm(postcode, p);
    return d !== null && d <= km;
  });
}

/** "about 55 km away", "close by", or null when we don't know. */
export function distanceLabel(km: number | null): string | null {
  if (km === null) return null;
  if (km < 10) return "close by";
  return `about ${Math.round(km / 5) * 5} km away`;
}
