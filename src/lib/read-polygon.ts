/**
 * Polygon extraction from KML/KMZ files for the "Draw an analysis area" step.
 *
 * Google Earth exports areas as <Placemark><Polygon><outerBoundaryIs>
 * <LinearRing><coordinates>lng,lat,alt …</coordinates>. The returned rings use
 * the app's internal [lat, lon] point order, exactly like a hand-drawn
 * pen/square/circle selection, so an uploaded polygon has identical effect and
 * rules (only cells inside are analysed; "Clear area" removes it).
 *
 * KMZ files are zip archives containing the KML (usually `doc.kml`); jszip is
 * loaded lazily, mirroring read-kml.ts.
 */

export type PolygonKmlResult = {
  /** Rings sorted largest-first (bounding-box area), each `[lat, lon][]`. */
  polygons: [number, number][][];
  sourceName: string;
  errors: string[];
};

export const POLYGON_FILE_ACCEPT = ".kml,.kmz";

function parseCoordinateList(text: string): [number, number][] {
  const points: [number, number][] = [];
  for (const tuple of text.trim().split(/\s+/)) {
    if (!tuple) continue;
    const [lonStr, latStr] = tuple.split(",");
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    const prev = points[points.length - 1];
    if (prev && prev[0] === lat && prev[1] === lon) continue;
    points.push([lat, lon]);
  }
  // KML rings repeat the first point at the end to close them; the drawn-area
  // path does not need the duplicate.
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length > 1 && first && last && first[0] === last[0] && first[1] === last[1]) {
    points.pop();
  }
  return points;
}

function ringArea(points: [number, number][]): number {
  let minLat = Infinity,
    maxLat = -Infinity,
    minLon = Infinity,
    maxLon = -Infinity;
  for (const [lat, lon] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  return (maxLat - minLat) * (maxLon - minLon);
}

/** Extract every polygon ring from KML text, largest first. Pure: unit-testable. */
export function parseKmlPolygons(text: string): [number, number][][] {
  const rings: [number, number][][] = [];
  const polygonRe = /<Polygon[^>]*>([\s\S]*?)<\/Polygon>/gi;
  let m: RegExpExecArray | null;
  while ((m = polygonRe.exec(text)) !== null) {
    const body = m[1];
    const outer = body.match(/<outerBoundaryIs>[\s\S]*?<coordinates>([^<]+)<\/coordinates>/i);
    const coords = outer?.[1] ?? body.match(/<coordinates>([^<]+)<\/coordinates>/i)?.[1];
    if (!coords) continue;
    const ring = parseCoordinateList(coords);
    if (ring.length > 2) rings.push(ring);
  }
  if (!rings.length) {
    // Fallback: bare LinearRings (e.g. exported without a Polygon wrapper).
    const ringRe =
      /<LinearRing[^>]*>[\s\S]*?<coordinates>([^<]+)<\/coordinates>[\s\S]*?<\/LinearRing>/gi;
    while ((m = ringRe.exec(text)) !== null) {
      const ring = parseCoordinateList(m[1]);
      if (ring.length > 2) rings.push(ring);
    }
  }
  return rings.sort((a, b) => ringArea(b) - ringArea(a));
}

export async function readPolygonFile(file: File): Promise<PolygonKmlResult> {
  const sourceName = file.name.replace(/\.kmz$/i, "").replace(/\.kml$/i, "");
  const errors: string[] = [];
  try {
    let kmlText: string;
    if (/\.kmz$/i.test(file.name)) {
      let JSZip: unknown;
      try {
        JSZip = (await import("jszip")).default;
      } catch {
        throw new Error("KMZ files require jszip. Run: npm install jszip (or use .kml directly)");
      }
      const zip = await (
        JSZip as {
          loadAsync: (
            d: ArrayBuffer,
          ) => Promise<{ files: Record<string, { async: (t: string) => Promise<string> }> }>;
        }
      ).loadAsync(await file.arrayBuffer());
      const names = Object.keys(zip.files).filter((n) => !n.endsWith("/"));
      const kmlName =
        names.find((n) => /(^|\/)doc\.kml$/i.test(n)) ?? names.find((n) => /\.kml$/i.test(n));
      if (!kmlName)
        throw new Error(`KMZ has no .kml entry (${names.join(", ") || "empty archive"}).`);
      const entry = zip.files[kmlName];
      if (!entry) throw new Error("Could not open the .kml entry inside the KMZ.");
      kmlText = await entry.async("string");
    } else {
      kmlText = await file.text();
    }

    const polygons = parseKmlPolygons(kmlText);
    if (!polygons.length) {
      errors.push(
        "No polygon found in this file. Upload a Google Earth KML/KMZ area (Placemark → Polygon), e.g. a saved KMZ polygon layer.",
      );
    }
    return { polygons, sourceName, errors };
  } catch (e) {
    errors.push(e instanceof Error ? e.message : "Failed to read the polygon file.");
    return { polygons: [], sourceName, errors };
  }
}
