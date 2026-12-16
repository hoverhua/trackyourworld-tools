import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeFootprints } from '../src/footprints.mjs';
import { summarizeFootprintBytes } from '../src/footprint-file.mjs';

test('device backups count journey visits and additional checkins without double counting legs', () => {
  const place = { name: '杭州', country: '中国', lat: 30, lng: 120 };
  const backup = { schemaVersion: 1, journeys: [{ visits: [{ place }], legs: [{ from: place, to: place }] }],
    additionalCheckins: [{ placeName: '杭州', lat: 30, lng: 120, country: '中国' }] };
  assert.deepEqual(summarizeFootprints(JSON.stringify(backup)),
    { visits: 2, uniquePlaces: 1, identifiedCountries: 1, visitsWithCountry: 2 });
});

test('KML counts point visits without guessing countries from folder names', () => {
  const input = '<k:kml xmlns:k="http://www.opengis.net/kml/2.2"><k:Document><k:Folder><k:name>旅行</k:name>' +
    '<k:Placemark><k:name>A</k:name><k:description><![CDATA[国家: 中国 | 日期: 2026-01-01]]></k:description>' +
    '<k:MultiGeometry><k:Point><k:coordinates>10,0,0</k:coordinates></k:Point></k:MultiGeometry></k:Placemark>' +
    '<k:Placemark><k:Point><k:coordinates>0,-10</k:coordinates></k:Point></k:Placemark>' +
    '</k:Folder></k:Document></k:kml>';
  assert.deepEqual(summarizeFootprints(input), { visits: 2, uniquePlaces: 2, identifiedCountries: 1, visitsWithCountry: 1 });
});

test('KMZ reads the embedded doc.kml, rejects truncated archives and invalid point coordinates', async () => {
  const sample = Buffer.from('UEsDBBQAAAAIAPayfF3irjmmRQAAAGAAAAAHAAAAZG9jLmttbLPJzs2xswnISUxOzU0syrazyUvMTbULSS0usdEHM20C8jPzSuxskvPzi1Iy8xJLUovtDHQMbPSRBWz0oar0kUzSBxkNAFBLAQIUAxQAAAAIAPayfF3irjmmRQAAAGAAAAAHAAAAAAAAAAAAAACAAQAAAABkb2Mua21sUEsFBgAAAAABAAEANQAAAGoAAAAAAA==','base64');
  assert.equal((await summarizeFootprintBytes(sample)).visits, 1);
  await assert.rejects(summarizeFootprintBytes(sample.subarray(0, 12)));
  assert.throws(() => summarizeFootprints('[{"placeName":"A","lat":91,"lng":1}]'), /经纬度/);
  assert.throws(() => summarizeFootprints('<!DOCTYPE kml><kml/>'), /KML/);
});
