import type { GeoPoint } from '@/types'
import { distanceKm } from './geo'

/**
 * A curated set of localities used to give every report an administrative
 * context (area / ward / city / district) without a reverse-geocoding service.
 * Live GPS snaps to the nearest of these; the header chip also lets the user
 * pick one by hand for a demo. Coordinates are approximate town / ward centres.
 */
export interface Locality {
  id: string
  area: string
  ward: string
  city: string
  district: string
  lat: number
  lng: number
}

export const LOCALITIES: Locality[] = [
  // Sangareddy district — the demo "home" region
  { id: 'zahirabad', area: 'Zahirabad', ward: 'Zahirabad Municipality', city: 'Zahirabad', district: 'Sangareddy', lat: 17.6811, lng: 77.6081 },
  { id: 'sangareddy', area: 'Sangareddy', ward: 'Sangareddy Municipality', city: 'Sangareddy', district: 'Sangareddy', lat: 17.6295, lng: 78.087 },
  { id: 'sadasivpet', area: 'Sadasivpet', ward: 'Sadasivpet Municipality', city: 'Sadasivpet', district: 'Sangareddy', lat: 17.6167, lng: 77.95 },
  { id: 'patancheru', area: 'Patancheru', ward: 'Patancheru Municipality', city: 'Patancheru', district: 'Sangareddy', lat: 17.53, lng: 78.265 },
  { id: 'jogipet', area: 'Jogipet', ward: 'Andole-Jogipet', city: 'Jogipet', district: 'Sangareddy', lat: 17.833, lng: 78.25 },
  { id: 'narayankhed', area: 'Narayankhed', ward: 'Narayankhed Municipality', city: 'Narayankhed', district: 'Sangareddy', lat: 18.0333, lng: 77.75 },
  { id: 'kandi', area: 'Kandi', ward: 'Kandi Mandal', city: 'Kandi', district: 'Sangareddy', lat: 17.6, lng: 78.13 },
  { id: 'ameenpur', area: 'Ameenpur', ward: 'Ameenpur Municipality', city: 'Ameenpur', district: 'Sangareddy', lat: 17.53, lng: 78.33 },
  { id: 'gummadidala', area: 'Gummadidala', ward: 'Gummadidala Mandal', city: 'Gummadidala', district: 'Sangareddy', lat: 17.63, lng: 78.36 },
  { id: 'kohir', area: 'Kohir', ward: 'Kohir Mandal', city: 'Kohir', district: 'Sangareddy', lat: 17.65, lng: 77.7 },
  { id: 'pulkal', area: 'Pulkal', ward: 'Pulkal Mandal', city: 'Pulkal', district: 'Sangareddy', lat: 17.72, lng: 77.9 },

  // Hyderabad west — the adjoining city
  { id: 'miyapur', area: 'Miyapur', ward: 'GHMC Miyapur', city: 'Hyderabad', district: 'Medchal-Malkajgiri', lat: 17.496, lng: 78.36 },
  { id: 'kukatpally', area: 'Kukatpally', ward: 'GHMC Kukatpally', city: 'Hyderabad', district: 'Medchal-Malkajgiri', lat: 17.4849, lng: 78.4138 },
  { id: 'gachibowli', area: 'Gachibowli', ward: 'GHMC Serilingampally', city: 'Hyderabad', district: 'Ranga Reddy', lat: 17.44, lng: 78.3489 },
  { id: 'madhapur', area: 'Madhapur', ward: 'GHMC Serilingampally', city: 'Hyderabad', district: 'Ranga Reddy', lat: 17.4483, lng: 78.3915 },
]

export const DEFAULT_LOCALITY = LOCALITIES[0]

export function localityById(id: string | undefined): Locality {
  return LOCALITIES.find((l) => l.id === id) ?? DEFAULT_LOCALITY
}

/**
 * A compact nationwide fallback: major Indian city centres. Used when the device
 * is outside the curated region, so "nearest area" is always a real place even
 * with no network. Tuple form to keep the bundle small: [city, state, lat, lng].
 */
const INDIA_CITIES: [string, string, number, number][] = [
  ['Mumbai', 'Maharashtra', 19.076, 72.8777],
  ['Delhi', 'Delhi', 28.6139, 77.209],
  ['Bengaluru', 'Karnataka', 12.9716, 77.5946],
  ['Hyderabad', 'Telangana', 17.385, 78.4867],
  ['Chennai', 'Tamil Nadu', 13.0827, 80.2707],
  ['Kolkata', 'West Bengal', 22.5726, 88.3639],
  ['Pune', 'Maharashtra', 18.5204, 73.8567],
  ['Ahmedabad', 'Gujarat', 23.0225, 72.5714],
  ['Surat', 'Gujarat', 21.1702, 72.8311],
  ['Jaipur', 'Rajasthan', 26.9124, 75.7873],
  ['Lucknow', 'Uttar Pradesh', 26.8467, 80.9462],
  ['Kanpur', 'Uttar Pradesh', 26.4499, 80.3319],
  ['Nagpur', 'Maharashtra', 21.1458, 79.0882],
  ['Indore', 'Madhya Pradesh', 22.7196, 75.8577],
  ['Bhopal', 'Madhya Pradesh', 23.2599, 77.4126],
  ['Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185],
  ['Vijayawada', 'Andhra Pradesh', 16.5062, 80.648],
  ['Patna', 'Bihar', 25.5941, 85.1376],
  ['Vadodara', 'Gujarat', 22.3072, 73.1812],
  ['Ghaziabad', 'Uttar Pradesh', 28.6692, 77.4538],
  ['Ludhiana', 'Punjab', 30.901, 75.8573],
  ['Agra', 'Uttar Pradesh', 27.1767, 78.0081],
  ['Nashik', 'Maharashtra', 19.9975, 73.7898],
  ['Faridabad', 'Haryana', 28.4089, 77.3178],
  ['Meerut', 'Uttar Pradesh', 28.9845, 77.7064],
  ['Rajkot', 'Gujarat', 22.3039, 70.8022],
  ['Varanasi', 'Uttar Pradesh', 25.3176, 82.9739],
  ['Srinagar', 'Jammu & Kashmir', 34.0837, 74.7973],
  ['Aurangabad', 'Maharashtra', 19.8762, 75.3433],
  ['Dhanbad', 'Jharkhand', 23.7957, 86.4304],
  ['Amritsar', 'Punjab', 31.634, 74.8723],
  ['Prayagraj', 'Uttar Pradesh', 25.4358, 81.8463],
  ['Ranchi', 'Jharkhand', 23.3441, 85.3096],
  ['Jabalpur', 'Madhya Pradesh', 23.1815, 79.9864],
  ['Gwalior', 'Madhya Pradesh', 26.2183, 78.1828],
  ['Coimbatore', 'Tamil Nadu', 11.0168, 76.9558],
  ['Madurai', 'Tamil Nadu', 9.9252, 78.1198],
  ['Guwahati', 'Assam', 26.1445, 91.7362],
  ['Chandigarh', 'Chandigarh', 30.7333, 76.7794],
  ['Thiruvananthapuram', 'Kerala', 8.5241, 76.9366],
  ['Kochi', 'Kerala', 9.9312, 76.2673],
  ['Kozhikode', 'Kerala', 11.2588, 75.7804],
  ['Bhubaneswar', 'Odisha', 20.2961, 85.8245],
  ['Raipur', 'Chhattisgarh', 21.2514, 81.6296],
  ['Dehradun', 'Uttarakhand', 30.3165, 78.0322],
  ['Mysuru', 'Karnataka', 12.2958, 76.6394],
  ['Mangaluru', 'Karnataka', 12.9141, 74.856],
  ['Hubballi', 'Karnataka', 15.3647, 75.124],
  ['Belagavi', 'Karnataka', 15.8497, 74.4977],
  ['Kalaburagi', 'Karnataka', 17.3297, 76.8343],
  ['Warangal', 'Telangana', 17.9689, 79.5941],
  ['Nizamabad', 'Telangana', 18.6725, 78.0941],
  ['Karimnagar', 'Telangana', 18.4386, 79.1288],
  ['Khammam', 'Telangana', 17.2473, 80.1514],
  ['Guntur', 'Andhra Pradesh', 16.3067, 80.4365],
  ['Nellore', 'Andhra Pradesh', 14.4426, 79.9865],
  ['Kurnool', 'Andhra Pradesh', 15.8281, 78.0373],
  ['Tirupati', 'Andhra Pradesh', 13.6288, 79.4192],
  ['Jodhpur', 'Rajasthan', 26.2389, 73.0243],
  ['Kota', 'Rajasthan', 25.2138, 75.8648],
  ['Udaipur', 'Rajasthan', 24.5854, 73.7125],
  ['Ajmer', 'Rajasthan', 26.4499, 74.6399],
  ['Jamshedpur', 'Jharkhand', 22.8046, 86.2029],
  ['Siliguri', 'West Bengal', 26.7271, 88.3953],
  ['Durgapur', 'West Bengal', 23.5204, 87.3119],
  ['Asansol', 'West Bengal', 23.6739, 86.9524],
  ['Cuttack', 'Odisha', 20.4625, 85.8828],
  ['Rourkela', 'Odisha', 22.2604, 84.8536],
  ['Gorakhpur', 'Uttar Pradesh', 26.7606, 83.3732],
  ['Bareilly', 'Uttar Pradesh', 28.367, 79.4304],
  ['Aligarh', 'Uttar Pradesh', 27.8974, 78.088],
  ['Moradabad', 'Uttar Pradesh', 28.8386, 78.7733],
  ['Noida', 'Uttar Pradesh', 28.5355, 77.391],
  ['Gurugram', 'Haryana', 28.4595, 77.0266],
  ['Panipat', 'Haryana', 29.3909, 76.9635],
  ['Jalandhar', 'Punjab', 31.326, 75.5762],
  ['Patiala', 'Punjab', 30.3398, 76.3869],
  ['Jammu', 'Jammu & Kashmir', 32.7266, 74.857],
  ['Shimla', 'Himachal Pradesh', 31.1048, 77.1734],
  ['Solapur', 'Maharashtra', 17.6599, 75.9064],
  ['Kolhapur', 'Maharashtra', 16.705, 74.2433],
  ['Amravati', 'Maharashtra', 20.9374, 77.7796],
  ['Nanded', 'Maharashtra', 19.1383, 77.321],
  ['Bhiwandi', 'Maharashtra', 19.3002, 73.0589],
  ['Bhavnagar', 'Gujarat', 21.7645, 72.1519],
  ['Jamnagar', 'Gujarat', 22.4707, 70.0577],
  ['Gandhinagar', 'Gujarat', 23.2156, 72.6369],
  ['Tiruchirappalli', 'Tamil Nadu', 10.7905, 78.7047],
  ['Salem', 'Tamil Nadu', 11.6643, 78.146],
  ['Tirunelveli', 'Tamil Nadu', 8.7139, 77.7567],
  ['Puducherry', 'Puducherry', 11.9416, 79.8083],
  ['Kollam', 'Kerala', 8.8932, 76.6141],
  ['Thrissur', 'Kerala', 10.5276, 76.2144],
  ['Bilaspur', 'Chhattisgarh', 22.0797, 82.1409],
  ['Bhilai', 'Chhattisgarh', 21.1938, 81.3509],
  ['Ujjain', 'Madhya Pradesh', 23.1765, 75.7885],
  ['Sagar', 'Madhya Pradesh', 23.8388, 78.7378],
  ['Aizawl', 'Mizoram', 23.7271, 92.7176],
  ['Imphal', 'Manipur', 24.817, 93.9368],
  ['Shillong', 'Meghalaya', 25.5788, 91.8933],
  ['Agartala', 'Tripura', 23.8315, 91.2868],
  ['Itanagar', 'Arunachal Pradesh', 27.0844, 93.6053],
  ['Kohima', 'Nagaland', 25.6751, 94.11],
  ['Gangtok', 'Sikkim', 27.3389, 88.6065],
  ['Panaji', 'Goa', 15.4909, 73.8278],
  ['Haridwar', 'Uttarakhand', 29.9457, 78.1642],
  ['Muzaffarpur', 'Bihar', 26.1209, 85.3647],
  ['Gaya', 'Bihar', 24.7955, 85.0002],
  ['Bhagalpur', 'Bihar', 25.2425, 86.9842],
]

const CURATED_RANGE_KM = 35

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z]+/g, '-')
}

/**
 * Nearest area for a coordinate, entirely offline. Inside the curated region it
 * returns a curated locality; outside it, it synthesises one from the nearest
 * bundled Indian city so the result is still a real place.
 */
export function nearestLocality(point: { lat: number; lng: number }): Locality {
  let best = DEFAULT_LOCALITY
  let bestD = Infinity
  for (const l of LOCALITIES) {
    const d = distanceKm(point, l)
    if (d < bestD) {
      bestD = d
      best = l
    }
  }
  if (bestD <= CURATED_RANGE_KM) return best

  let city = INDIA_CITIES[0]
  let cityD = Infinity
  for (const c of INDIA_CITIES) {
    const d = distanceKm(point, { lat: c[2], lng: c[3] })
    if (d < cityD) {
      cityD = d
      city = c
    }
  }
  return {
    id: `city:${slug(city[0])}`,
    area: city[0],
    ward: `${city[0]} (city)`,
    city: city[0],
    district: city[1],
    lat: city[2],
    lng: city[3],
  }
}

/** Stamp administrative context and a compatible `label` onto a coordinate. */
export function enrichLocation(point: GeoPoint): GeoPoint {
  const loc = nearestLocality(point)
  return {
    ...point,
    localityId: loc.id,
    area: loc.area,
    ward: loc.ward,
    city: loc.city,
    district: loc.district,
    label: `${loc.area} · ${loc.city}`,
  }
}

/** A deterministic coordinate a short distance inside a locality (for demo data). */
export function pointInLocality(loc: Locality, k: number, jitter = 0.02): GeoPoint {
  const a = k * 2.399963 // golden-angle spread
  const r = jitter * (0.35 + ((k * 0.61803) % 1) * 0.65)
  return enrichLocation({
    lat: +(loc.lat + Math.cos(a) * r).toFixed(6),
    lng: +(loc.lng + Math.sin(a) * r * 1.05).toFixed(6),
    accuracy: 10,
  })
}
