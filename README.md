# GPX → Google My Maps / Maps

A small, privacy-friendly web app that converts a `.gpx` file into:

1. **A `.kml` file you can import into [Google My Maps](https://www.google.com/mymaps)** so the route is permanently saved to your Google account (primary feature).
2. **Google Maps directions links** for turn-by-turn navigation (secondary feature).

Everything runs **100% client-side**. There is no backend, no upload, no tracking, and no Google API key. Your GPX file never leaves your browser.

---

## Features

### Google My Maps export (KML)
- Parses `trkpt` (track points), `rtept` (route points), and `wpt` (waypoints).
- Produces a KML file containing:
  - A **LineString** of the full route/track path (one line per track/route segment, grouped in a `<MultiGeometry>`).
  - Optional **Start** and **End** markers.
  - Optional **waypoint markers** (named from `<name>`, described from `<desc>`/`<cmt>`).
- One-click **“Download KML for Google My Maps”** button.
- Elevation (`<ele>`) is preserved when present.

### Google Maps directions links (navigation)
- Builds `https://www.google.com/maps/dir/?api=1&origin=…&destination=…&waypoints=…&travelmode=…` URLs.
- Choose travel mode: **driving / walking / bicycling**.
- Long routes are **automatically split** into consecutive links with up to 9 intermediate stops each. Select the mobile browser option for up to 3 stops if a recipient might open the link in a phone browser instead of the Maps app. The [Maps URLs limits](https://developers.google.com/maps/documentation/urls/get-started#directions-action) depend on where the link opens. Some products ignore waypoints.
- Per-link **Open** and **Copy** buttons, plus **Copy all**.
- Optional: append GPX waypoints (`wpt`) as extra stops.

### Stats
Route points, approximate distance (haversine, km + miles), waypoint count, and segment count.

---

## How to use

1. Open the app.
2. Drag & drop (or browse for) a `.gpx` file.
3. **Primary — save the route to Google My Maps:**
   - Click **Download KML for Google My Maps**.
   - Open [Google My Maps](https://www.google.com/maps/d/) → **Create a new map**.
   - In the left legend click **Add layer**, then **under that layer** click **Import** → select the KML.
   - The route is now saved as a custom map in your Google account.
   - *No Import button?* It only appears **under a layer inside an open map**, not on the My Maps home screen.
   - *Fallback:* [Google Earth (web)](https://earth.google.com/) also imports this KML (Menu → Open → Import KML) and saves to your Google account / Drive.
4. **Optional — navigation links:** expand the *Google Maps directions* section, choose a travel mode, and open/copy the generated links in order.

---

## My Maps vs. Directions — what’s the difference?

| | Google My Maps (KML) | Google Maps directions links |
|---|---|---|
| Purpose | **Save & view** the exact recorded route | **Navigate** turn-by-turn |
| Saved to your account | ✅ Yes | ❌ No |
| Waypoint limit | None (full path) | 3 in mobile browsers, 9 otherwise (excluding endpoints) |

---

## Run locally

No build step. Either open `index.html` directly in a browser, or serve the folder:

```bash
# any static file server, e.g.:
npx serve .
# or
python3 -m http.server 8000
```

## Deploy to Vercel

This is a fully static app — no config required.

```bash
npm i -g vercel
vercel        # preview
vercel --prod # production
```

Or import the Git repository on the Vercel dashboard; it will be detected as a static site automatically. A minimal `vercel.json` with basic security headers is included.

---

## File structure

```
index.html      # markup + UI
styles.css      # clean, responsive, mobile-friendly styling
app.js          # GPX parsing, KML generation, directions links, stats, clipboard
vercel.json     # minimal headers (optional)
README.md       # this file
```

## Notes & limits
- KML coordinates are written as `longitude,latitude,elevation` per the KML spec (note: GPX is `lat,lon`, KML is `lon,lat` — the app handles the swap).
- **Google My Maps compatibility:** My Maps silently drops `<MultiGeometry>`, `<Folder>`, and HTML/JavaScript info balloons, so the generated KML **avoids all of them**. Each route segment is its own `<Placemark>` with a single `<LineString>`; markers are simple `<Point>` placemarks. (Sources: [My Maps import help](https://support.google.com/mymaps/answer/3024836).)
- Coordinates are rounded to 6 decimals (~0.1 m), matching typical GPX precision and keeping URLs short.
- GPX files using XML namespaces are handled (matching is done by local element name).
- My Maps caps a KML/KMZ import at ~5 MB and 2,000 rows; very long GPX files may need simplifying first.

## License
MIT — do whatever you like.
