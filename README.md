# Reunion Photobooth

Turns a folder of camera photos into finished, bordered 4×6 and 2×6 prints. Everything happens in the browser on your laptop. Photos only leave it if you press **Upload to Google Drive**.

Use a current version of Chrome or Edge.

## Setup

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm run build
npm run preview
```

Open http://localhost:4173. While you are changing things, use `npm run dev` instead.

### Change the event details

Edit `event.config.ts`: title, date, place and the logo wording on the borders. Then run `npm run build` again. An empty date or place is simply not printed. With no date set, ZIP files use today's date.

## Put it online for free (HTTPS)

1. If you want Google Drive, finish the Drive setup below first. The Client ID is added during the build.
2. Run `npm run build`. This makes a `dist` folder.
3. Sign in to [Netlify](https://app.netlify.com/drop) and drag the `dist` folder onto the page.
4. Open the `https://` address it gives you.

Cloudflare Pages and GitHub Pages also work. Upload the contents of `dist`. The website holds only the app, never your photos.

---

## Event-day guide

**Before the event, with internet**
- [ ] Open the photobooth once on the event laptop and wait for it to load fully. After that it opens offline.
- [ ] Run a test with 3 real photos and print one.
- [ ] Set the camera to JPG. HEIF works but is much slower.
- [ ] Plug in the laptop and turn off sleep.

**For each batch**
1. Copy the photos from the camera to a new folder on the laptop.
2. **Upload Photos:** drag in the folder. Check the photo count and any skipped files.
3. **Select Layout:** choose Single Photo or 3-Photo Layout. Answer the leftover question if it appears.
4. **Upload Border:** your last border is already chosen. Check the sample.
5. **Generate Photos:** press Generate All.
6. **Preview Results:** click any picture to move, zoom, swap or exclude it.
7. **Download / Share:** press Download All, or Upload All to Google Drive.
8. Press **Start New Batch**.

**Good to know**
- Do not refresh or close the page before saving. The batch would be lost, though your originals are safe.
- Leave the photo folder where it is until you have saved. The app reads from it.
- Every ZIP starts at 001, and later ZIPs are named `batch-2`, `batch-3` and so on. Google Drive keeps counting up instead.
- An excluded or failed picture leaves a gap in the ZIP numbers, so file 012 is always design 012.
- If a picture fails, the rest still finish. Press Try again.

---

## Add your own border

1. In step 3, download the blank template for the layout you want.
2. Decorate it in Canva, Photoshop, GIMP or similar. Keep the photo areas see-through.
3. Export as **PNG with a transparent background**, at the same size.
4. In step 3, press **Upload your own PNG**.

| Print | Size in pixels | Photo areas |
|---|---|---|
| Single Photo, portrait | 1200 × 1800 | 1 |
| Single Photo, landscape | 1800 × 1200 | 1 |
| 3-Photo strip | 600 × 1800 | 3 |
| 3-Photo portrait | 1200 × 1800 | 3 |
| 3-Photo landscape | 1800 × 1200 | 3 |

If the photo areas are not found, press **Adjust photo areas** and place the boxes yourself. Borders are saved in this browser on this laptop.

To add another built-in border, add an entry to `BUILTINS` in `src/lib/builtinBorders.ts`.

---

## Google Drive setup

Without this, the Drive option stays hidden and downloads work as normal. Google sometimes renames these menus.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project, for example "Reunion Photobooth".
2. Open **APIs & Services → Library**, search for **Google Drive API** and press **Enable**.
3. Open **Google Auth Platform** (also called **OAuth consent screen**). Enter an app name and your email, and choose **External**.
4. Under **Data access**, add the scope `https://www.googleapis.com/auth/drive.file`. This lets the app see only the files it makes.
5. Under **Audience**, add your Google account as a **test user**.
6. Under **Clients**, create a client of type **Web application**.
7. Under **Authorized JavaScript origins**, add every address you use, with no slash at the end:
   - `http://localhost:4173`
   - `http://localhost:5173`
   - your `https://` address
8. Copy the **Client ID**. You do not need the client secret.
9. Copy `.env.example` to `.env.local` and paste the ID after `VITE_GOOGLE_CLIENT_ID=`.
10. Run `npm run build` again, and upload `dist` again if it is online.

Try one small upload before the event. The folder is private until you press **Allow anyone with the link to view**.

**If something goes wrong**
- *origin_mismatch:* the address in the browser is missing from step 7. Changes can take a few minutes.
- *Access blocked:* add your account as a test user in step 5.
- *Sign-in ran out:* this happens after about an hour. Press **Sign in again and continue**. Finished uploads are kept.

---

## Tests

```
npm test                                          rules, borders, naming and upload logic
npm run test:browser                              the whole workflow in Chrome and Edge
npm run test:batch -- "C:/path/to/photos" 50 200  speed and memory (run a build first)
```

The browser tests need both Chrome and Edge installed. Google Drive is simulated in them.

HEIF photos are opened with [libheif](https://github.com/strukturag/libheif) through `libheif-js` (LGPL-3.0). Borders with overlapping rectangular bounds, such as staggered circles, may show part of one photo in another's opening.
