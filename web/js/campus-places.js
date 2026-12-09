import fixtures from '../demo-data.js?v=20261208-cloud1';

// All coordinates are [latitude, longitude] in GCJ‑02, as used by the AMap tiles.
const sites = {
  图书馆总馆: [30.535956, 114.362712, 'https://ditu.amap.com/place/B001B16PR6'],
  梅园食堂: [30.535593, 114.364624, 'https://www.amap.com/place/B001B1BWOW'],
  教五楼: [30.536160, 114.361426, 'https://www.amap.com/place/B001B1BX0W'],
  教四楼: [30.536837, 114.361873, 'https://ditu.amap.com/place/B001B1BX15'],
  信息学部一教: [30.526473, 114.361309, 'https://ditu.amap.com/place/B001B1BXVT'],
  信息学部一食堂: [30.528325, 114.359267, 'https://www.amap.com/place/B001B1BXT1'],
  枫园食堂: [30.537077, 114.371760, 'https://www.amap.com/place/B001B1H9LJ'],
  樱花大道: [30.539116, 114.363148, 'https://www.amap.com/place/B0MD7984YY'],
  万林艺术博物馆: [30.536666, 114.363056, 'https://www.amap.com/place/B001B1DIF0'],
  凌波门: [30.543287, 114.370679, 'https://ditu.amap.com/place/B001B0IRFV'],
  // OpenStreetMap feature centres converted from WGS‑84 to GCJ‑02 at authoring time.
  卓尔体育馆: [30.536957, 114.357362, 'https://www.openstreetmap.org/way/869323037'],
  九一二操场: [30.538692, 114.366294, 'https://www.openstreetmap.org/way/1382740445'],
  信息学部操场: [30.527670, 114.361237, 'https://www.openstreetmap.org/way/1382683958'],
  桂园食堂: [30.538320, 114.359135, 'https://www.openstreetmap.org/way/103948549'],
};

const parents = new Map(fixtures.meta.locations.map(({ name, parent }) => [name, parent]));

export function placeAliases(name) {
  return [name.replace('图书馆总馆', '总图'), name.replace('图书馆总馆', '总馆'),
    name.replace(/^教([一二三四五六七八九十])楼$/, '$1教'), name.replace('信息学部', '信部'),
    name.replace('万林艺术博物馆', '万林')];
}

export function campusPin(location) {
  let place = location;
  while (place && !Object.hasOwn(sites, place)) place = parents.get(place);
  if (!place) return null;
  const [lat, lng, source] = sites[place];
  return { name: place, lat, lng, source };
}

export function campusDistance(from, to) {
  const first = campusPin(from);
  const second = campusPin(to);
  if (!first || !second) return null;
  const rad = Math.PI / 180;
  const lat = (first.lat + second.lat) * rad / 2;
  const north = (second.lat - first.lat) * rad;
  const east = (second.lng - first.lng) * rad * Math.cos(lat);
  return Math.hypot(north, east) * 6371000;
}
