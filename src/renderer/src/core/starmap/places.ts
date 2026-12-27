/**
 * Towns the app knows without asking anybody: where they are and their time zones. A new star
 * map starts at the one in the computer's own time zone, a place found by a search takes the
 * time zone of the nearest one in its country, and settings from the time the map tools offered
 * these towns as a list are read with them. Positions are to a hundredth of a degree, about a
 * kilometre, far finer than a chart shows.
 */

export interface Place {
  id: string
  name: string
  country: string
  /** north positive */
  lat: number
  /** east positive */
  lon: number
  /** IANA time zone */
  zone: string
}

const P = (name: string, country: string, lat: number, lon: number, zone: string): Place => ({
  id: `${name}-${country}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  name,
  country,
  lat,
  lon,
  zone
})

export const PLACES: Place[] = [
  // Australia
  P('Sydney', 'Australia', -33.87, 151.21, 'Australia/Sydney'),
  P('Melbourne', 'Australia', -37.81, 144.96, 'Australia/Melbourne'),
  P('Brisbane', 'Australia', -27.47, 153.03, 'Australia/Brisbane'),
  P('Perth', 'Australia', -31.95, 115.86, 'Australia/Perth'),
  P('Adelaide', 'Australia', -34.93, 138.6, 'Australia/Adelaide'),
  P('Hobart', 'Australia', -42.88, 147.33, 'Australia/Hobart'),
  P('Darwin', 'Australia', -12.46, 130.84, 'Australia/Darwin'),
  P('Canberra', 'Australia', -35.28, 149.13, 'Australia/Sydney'),
  P('Gold Coast', 'Australia', -28.02, 153.4, 'Australia/Brisbane'),
  P('Sunshine Coast', 'Australia', -26.65, 153.09, 'Australia/Brisbane'),
  P('Newcastle', 'Australia', -32.93, 151.78, 'Australia/Sydney'),
  P('Wollongong', 'Australia', -34.42, 150.89, 'Australia/Sydney'),
  P('Central Coast', 'Australia', -33.43, 151.34, 'Australia/Sydney'),
  P('Geelong', 'Australia', -38.15, 144.36, 'Australia/Melbourne'),
  P('Ballarat', 'Australia', -37.56, 143.85, 'Australia/Melbourne'),
  P('Bendigo', 'Australia', -36.76, 144.28, 'Australia/Melbourne'),
  P('Albury', 'Australia', -36.08, 146.92, 'Australia/Sydney'),
  P('Wagga Wagga', 'Australia', -35.12, 147.37, 'Australia/Sydney'),
  P('Orange', 'Australia', -33.28, 149.1, 'Australia/Sydney'),
  P('Bathurst', 'Australia', -33.42, 149.58, 'Australia/Sydney'),
  P('Dubbo', 'Australia', -32.25, 148.6, 'Australia/Sydney'),
  P('Tamworth', 'Australia', -31.09, 150.93, 'Australia/Sydney'),
  P('Port Macquarie', 'Australia', -31.43, 152.91, 'Australia/Sydney'),
  P('Coffs Harbour', 'Australia', -30.3, 153.11, 'Australia/Sydney'),
  P('Toowoomba', 'Australia', -27.56, 151.95, 'Australia/Brisbane'),
  P('Rockhampton', 'Australia', -23.38, 150.51, 'Australia/Brisbane'),
  P('Mackay', 'Australia', -21.14, 149.19, 'Australia/Brisbane'),
  P('Townsville', 'Australia', -19.26, 146.82, 'Australia/Brisbane'),
  P('Cairns', 'Australia', -16.92, 145.77, 'Australia/Brisbane'),
  P('Alice Springs', 'Australia', -23.7, 133.88, 'Australia/Darwin'),
  P('Mildura', 'Australia', -34.19, 142.16, 'Australia/Melbourne'),
  P('Mount Gambier', 'Australia', -37.83, 140.78, 'Australia/Adelaide'),
  P('Launceston', 'Australia', -41.43, 147.14, 'Australia/Hobart'),
  P('Bunbury', 'Australia', -33.33, 115.64, 'Australia/Perth'),
  P('Kalgoorlie', 'Australia', -30.75, 121.47, 'Australia/Perth'),
  P('Broome', 'Australia', -17.96, 122.24, 'Australia/Perth'),
  // New Zealand and the Pacific
  P('Auckland', 'New Zealand', -36.85, 174.76, 'Pacific/Auckland'),
  P('Hamilton', 'New Zealand', -37.79, 175.28, 'Pacific/Auckland'),
  P('Wellington', 'New Zealand', -41.29, 174.78, 'Pacific/Auckland'),
  P('Christchurch', 'New Zealand', -43.53, 172.64, 'Pacific/Auckland'),
  P('Dunedin', 'New Zealand', -45.87, 170.5, 'Pacific/Auckland'),
  P('Queenstown', 'New Zealand', -45.03, 168.66, 'Pacific/Auckland'),
  P('Suva', 'Fiji', -18.14, 178.44, 'Pacific/Fiji'),
  P('Port Moresby', 'Papua New Guinea', -9.44, 147.18, 'Pacific/Port_Moresby'),
  P('Nouméa', 'New Caledonia', -22.28, 166.46, 'Pacific/Noumea'),
  P('Honolulu', 'United States', 21.31, -157.86, 'Pacific/Honolulu'),
  // Asia
  P('Singapore', 'Singapore', 1.35, 103.82, 'Asia/Singapore'),
  P('Kuala Lumpur', 'Malaysia', 3.14, 101.69, 'Asia/Kuala_Lumpur'),
  P('Jakarta', 'Indonesia', -6.21, 106.85, 'Asia/Jakarta'),
  P('Denpasar', 'Indonesia', -8.65, 115.22, 'Asia/Makassar'),
  P('Bangkok', 'Thailand', 13.76, 100.5, 'Asia/Bangkok'),
  P('Ho Chi Minh City', 'Vietnam', 10.82, 106.63, 'Asia/Ho_Chi_Minh'),
  P('Hanoi', 'Vietnam', 21.03, 105.85, 'Asia/Ho_Chi_Minh'),
  P('Manila', 'Philippines', 14.6, 120.98, 'Asia/Manila'),
  P('Hong Kong', 'China', 22.32, 114.17, 'Asia/Hong_Kong'),
  P('Taipei', 'Taiwan', 25.03, 121.57, 'Asia/Taipei'),
  P('Shanghai', 'China', 31.23, 121.47, 'Asia/Shanghai'),
  P('Beijing', 'China', 39.9, 116.41, 'Asia/Shanghai'),
  P('Seoul', 'South Korea', 37.57, 126.98, 'Asia/Seoul'),
  P('Tokyo', 'Japan', 35.68, 139.69, 'Asia/Tokyo'),
  P('Osaka', 'Japan', 34.69, 135.5, 'Asia/Tokyo'),
  P('Delhi', 'India', 28.61, 77.21, 'Asia/Kolkata'),
  P('Mumbai', 'India', 19.08, 72.88, 'Asia/Kolkata'),
  P('Bengaluru', 'India', 12.97, 77.59, 'Asia/Kolkata'),
  P('Kathmandu', 'Nepal', 27.72, 85.32, 'Asia/Kathmandu'),
  P('Colombo', 'Sri Lanka', 6.93, 79.86, 'Asia/Colombo'),
  P('Dhaka', 'Bangladesh', 23.81, 90.41, 'Asia/Dhaka'),
  P('Karachi', 'Pakistan', 24.86, 67.01, 'Asia/Karachi'),
  P('Dubai', 'United Arab Emirates', 25.2, 55.27, 'Asia/Dubai'),
  P('Doha', 'Qatar', 25.29, 51.53, 'Asia/Qatar'),
  P('Riyadh', 'Saudi Arabia', 24.71, 46.68, 'Asia/Riyadh'),
  P('Tehran', 'Iran', 35.69, 51.39, 'Asia/Tehran'),
  P('Jerusalem', 'Israel', 31.77, 35.21, 'Asia/Jerusalem'),
  P('Beirut', 'Lebanon', 33.89, 35.5, 'Asia/Beirut'),
  P('Istanbul', 'Turkey', 41.01, 28.98, 'Europe/Istanbul'),
  // Europe
  P('Prague', 'Czechia', 50.08, 14.44, 'Europe/Prague'),
  P('Brno', 'Czechia', 49.2, 16.61, 'Europe/Prague'),
  P('Ostrava', 'Czechia', 49.82, 18.26, 'Europe/Prague'),
  P('Plzeň', 'Czechia', 49.75, 13.38, 'Europe/Prague'),
  P('Bratislava', 'Slovakia', 48.15, 17.11, 'Europe/Bratislava'),
  P('Vienna', 'Austria', 48.21, 16.37, 'Europe/Vienna'),
  P('Berlin', 'Germany', 52.52, 13.4, 'Europe/Berlin'),
  P('Munich', 'Germany', 48.14, 11.58, 'Europe/Berlin'),
  P('Hamburg', 'Germany', 53.55, 9.99, 'Europe/Berlin'),
  P('Warsaw', 'Poland', 52.23, 21.01, 'Europe/Warsaw'),
  P('Kraków', 'Poland', 50.06, 19.94, 'Europe/Warsaw'),
  P('Budapest', 'Hungary', 47.5, 19.04, 'Europe/Budapest'),
  P('Zürich', 'Switzerland', 47.38, 8.54, 'Europe/Zurich'),
  P('Paris', 'France', 48.86, 2.35, 'Europe/Paris'),
  P('Amsterdam', 'Netherlands', 52.37, 4.9, 'Europe/Amsterdam'),
  P('Brussels', 'Belgium', 50.85, 4.35, 'Europe/Brussels'),
  P('London', 'United Kingdom', 51.51, -0.13, 'Europe/London'),
  P('Manchester', 'United Kingdom', 53.48, -2.24, 'Europe/London'),
  P('Edinburgh', 'United Kingdom', 55.95, -3.19, 'Europe/London'),
  P('Dublin', 'Ireland', 53.35, -6.26, 'Europe/Dublin'),
  P('Madrid', 'Spain', 40.42, -3.7, 'Europe/Madrid'),
  P('Barcelona', 'Spain', 41.39, 2.17, 'Europe/Madrid'),
  P('Lisbon', 'Portugal', 38.72, -9.14, 'Europe/Lisbon'),
  P('Rome', 'Italy', 41.9, 12.5, 'Europe/Rome'),
  P('Milan', 'Italy', 45.46, 9.19, 'Europe/Rome'),
  P('Athens', 'Greece', 37.98, 23.73, 'Europe/Athens'),
  P('Bucharest', 'Romania', 44.43, 26.1, 'Europe/Bucharest'),
  P('Kyiv', 'Ukraine', 50.45, 30.52, 'Europe/Kiev'),
  P('Copenhagen', 'Denmark', 55.68, 12.57, 'Europe/Copenhagen'),
  P('Stockholm', 'Sweden', 59.33, 18.07, 'Europe/Stockholm'),
  P('Oslo', 'Norway', 59.91, 10.75, 'Europe/Oslo'),
  P('Helsinki', 'Finland', 60.17, 24.94, 'Europe/Helsinki'),
  P('Reykjavík', 'Iceland', 64.15, -21.94, 'Atlantic/Reykjavik'),
  P('Moscow', 'Russia', 55.76, 37.62, 'Europe/Moscow'),
  // Africa
  P('Cairo', 'Egypt', 30.04, 31.24, 'Africa/Cairo'),
  P('Casablanca', 'Morocco', 33.57, -7.59, 'Africa/Casablanca'),
  P('Lagos', 'Nigeria', 6.52, 3.38, 'Africa/Lagos'),
  P('Accra', 'Ghana', 5.6, -0.19, 'Africa/Accra'),
  P('Nairobi', 'Kenya', -1.29, 36.82, 'Africa/Nairobi'),
  P('Johannesburg', 'South Africa', -26.2, 28.05, 'Africa/Johannesburg'),
  P('Cape Town', 'South Africa', -33.92, 18.42, 'Africa/Johannesburg'),
  // The Americas
  P('New York', 'United States', 40.71, -74.01, 'America/New_York'),
  P('Boston', 'United States', 42.36, -71.06, 'America/New_York'),
  P('Washington', 'United States', 38.91, -77.04, 'America/New_York'),
  P('Miami', 'United States', 25.76, -80.19, 'America/New_York'),
  P('Chicago', 'United States', 41.88, -87.63, 'America/Chicago'),
  P('Houston', 'United States', 29.76, -95.37, 'America/Chicago'),
  P('Dallas', 'United States', 32.78, -96.8, 'America/Chicago'),
  P('Denver', 'United States', 39.74, -104.99, 'America/Denver'),
  P('Phoenix', 'United States', 33.45, -112.07, 'America/Phoenix'),
  P('Los Angeles', 'United States', 34.05, -118.24, 'America/Los_Angeles'),
  P('San Francisco', 'United States', 37.77, -122.42, 'America/Los_Angeles'),
  P('Seattle', 'United States', 47.61, -122.33, 'America/Los_Angeles'),
  P('Anchorage', 'United States', 61.22, -149.9, 'America/Anchorage'),
  P('Toronto', 'Canada', 43.65, -79.38, 'America/Toronto'),
  P('Montreal', 'Canada', 45.5, -73.57, 'America/Toronto'),
  P('Calgary', 'Canada', 51.05, -114.07, 'America/Edmonton'),
  P('Vancouver', 'Canada', 49.28, -123.12, 'America/Vancouver'),
  P('Mexico City', 'Mexico', 19.43, -99.13, 'America/Mexico_City'),
  P('Havana', 'Cuba', 23.11, -82.37, 'America/Havana'),
  P('Bogotá', 'Colombia', 4.71, -74.07, 'America/Bogota'),
  P('Lima', 'Peru', -12.05, -77.04, 'America/Lima'),
  P('Santiago', 'Chile', -33.45, -70.67, 'America/Santiago'),
  P('Buenos Aires', 'Argentina', -34.6, -58.38, 'America/Argentina/Buenos_Aires'),
  P('São Paulo', 'Brazil', -23.55, -46.63, 'America/Sao_Paulo'),
  P('Rio de Janeiro', 'Brazil', -22.91, -43.17, 'America/Sao_Paulo')
]

/** A place in the system's own time zone, or Sydney when there is none. */
export function homePlace(zone: string | undefined): Place {
  return PLACES.find((p) => p.zone === zone) ?? PLACES[0]
}

/** A latitude and longitude in words: 33.87° S, 151.21° E. */
export function describeLatLon(lat: number, lon: number): string {
  const f = (v: number): string => (Math.round(Math.abs(v) * 100) / 100).toFixed(2)
  return `${f(lat)}° ${lat < 0 ? 'S' : 'N'}, ${f(lon)}° ${lon < 0 ? 'W' : 'E'}`
}
