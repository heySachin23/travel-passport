# Travel Passport

A static site: add a photo per trip, stamp it into a 3D passport, export the year as a video.
There is no build step and no server code. Photos and drafts stay in the visitor's browser.

Run locally: `python3 -m http.server 4173`, then open http://localhost:4173
Deploy: upload `index.html`, `style.css`, `js/`, `data/`, `fonts/` and `vendor/` to any static host with HTTPS and gzip/brotli.

- `js/pages.js` page artwork, `js/stamps.js` stamp designs, `js/scene.js` 3D book and stamp, `js/film.js` video timing and export
- `scripts/build-data.mjs` rebuilds the place list and map

Credits: places from GeoNames (CC BY 4.0), map from Natural Earth, fonts under the SIL Open Font License, three.js and mp4-muxer (MIT).
