import { Buffer } from 'node:buffer';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

export const maxFootprintBytes = 5 * 1024 * 1024;

function list(value) {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}

function* jsonVisits(input) {
  if (Array.isArray(input)) {
    yield* input;
    return;
  }
  if (Array.isArray(input?.checkins)) {
    yield* input.checkins;
    return;
  }
  if (input?.schemaVersion !== 1 || !Array.isArray(input.journeys) || !Array.isArray(input.additionalCheckins)) {
    throw new Error('需要星迹本机备份或包含 checkins 数组的 JSON。');
  }
  for (const journey of input.journeys) {
    if (!Array.isArray(journey?.visits)) throw new Error('旅程缺少 visits 数组。');
    for (const visit of journey.visits) yield visit?.place;
  }
  yield* input.additionalCheckins;
}

function* kmlVisits(text) {
  if (/<!DOCTYPE\b/i.test(text) || XMLValidator.validate(text) !== true) throw new Error('无效或不支持的 KML。');
  const xml = new XMLParser({ removeNSPrefix: true, parseTagValue: false, maxNestedTags: 100 }).parse(text);
  if (!Object.hasOwn(xml, 'kml')) throw new Error('文件缺少 KML 根元素。');
  const containers = [xml.kml];
  while (containers.length) {
    const container = containers.pop();
    if (!container || typeof container !== 'object') continue;
    for (const child of list(container.Document)) containers.push(child);
    for (const child of list(container.Folder)) containers.push(child);
    for (const placemark of list(container.Placemark)) {
      // 星迹导出时在 description 中标注国家。普通 KML 的文件夹名不一定是国家。
      const description = typeof placemark?.description === 'string' ? placemark.description : '';
      const country = /(?:^|\s\|\s)国家:\s*([^|\r\n]+)/u.exec(description)?.[1]?.trim();
      for (const geometry of [placemark, ...list(placemark?.MultiGeometry)]) {
        for (const point of list(geometry?.Point)) {
          const coords = point?.coordinates;
          if (typeof coords !== 'string') throw new Error('KML 点缺少经纬度。');
          const [lng, lat] = coords.split(',').map(part => part.trim() ? Number(part) : NaN);
          yield { placeName: placemark?.name, lat, lng, country };
        }
      }
    }
  }
}

export function summarizeFootprints(data) {
  if (typeof data !== 'string' || Buffer.byteLength(data) > maxFootprintBytes) throw new Error('足迹文件需为 5 MiB 以内的文本。');
  const text = data.trim();
  let records;
  if (text.startsWith('<')) {
    records = kmlVisits(text);
  } else {
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      throw new Error('足迹 JSON 格式无效。');
    }
    records = jsonVisits(input);
  }
  const places = new Set();
  const countries = new Set();
  let visits = 0;
  let visitsWithCountry = 0;
  for (const record of records) {
    const { lat, lng } = record ?? {};
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new Error('足迹包含无效的经纬度。');
    }
    const name = record.placeName ?? record.place_name ?? record.name ?? '';
    if (typeof name !== 'string') throw new Error('地点名称格式有误。');
    visits++;
    places.add(JSON.stringify([name.trim().normalize('NFC'), lat, lng]));
    const country = [record.country, record.countryCode, record.countryEn, record.country_en]
      .find(value => typeof value === 'string' && value.trim());
    if (country) {
      visitsWithCountry++;
      countries.add(country.trim().normalize('NFC').toLowerCase());
    }
  }
  return { visits, uniquePlaces: places.size, identifiedCountries: countries.size, visitsWithCountry };
}
