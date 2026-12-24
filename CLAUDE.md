# Device Lab
Tests a website on 35 phone, tablet and desktop profiles in Chromium, Firefox and WebKit (Playwright). Works on live and localhost sites.

## Testing a site (use few tokens)
For all websites: never put anything about one website in the main code. That goes in `sites/<name>.json`.
1. Run `node lab.js <address or site name>`: 10 key devices, one short report for all pages. Exit 0 = no problems, 1 = problems, 2 = could not run.
2. Open only the pictures the report says `open:`. `changed.jpg` shows before and now for up to 6 changed devices. If it says nothing changed, open nothing.
3. Fix, then re-run only what was affected: `--pages cart.html --devices iphone-se,fold-closed`.
4. Before finishing: `--devices all`. Avoid `--json` and `report.json` unless the short report is not enough.

Site file: `{ "address": "https://...", "pages": ["", "about.html"], "ignore": [".slider"] }`. `ignore` hides parts that change by themselves (dates, sliders) from the comparison. Without a file, use an address, with `--pages a.html,b.html` if needed.

"Changed" compares the whole page with the last run that had no problem on that device (kept in `baselines/`, one per website, page and view). A wanted change becomes the new normal after that one run.
`covered-text` warns when a button or another item partly hides text, or a fixed bar hides it for good. Check it by eye; it can be a design choice.

Settings (optional environment variables): `DEVICE_LAB_LOCALE` (visitor's language, such as `en-US`; default is this computer's), `DEVICE_LAB_DATA` (where `runs/` and `baselines/` go), `PORT` for the page.

Options: `--pages a,b`, `--all-pictures`, `--devices quick|phones|iphone|android|foldable|tablets|desktops|all|<ids>`, `--browsers default,chrome,safari,firefox,edge,samsung,instagram`, `--landscape --dark --slow --full`, `--open` (clickable window for the user), `--list`.

With `--full`, `<device>--<browser>-full.jpg` has pink dashed lines numbered where each visible screen ends. They are drawn by the lab, not part of the site.

## Limits
Emulation, not real hardware. WebKit on Windows is close to Safari but not identical (keyboard, notch areas, video, Apple Pay need a real iPhone). Samsung Internet and Instagram are Chromium/WebKit with that app's identity string. Firefox has no mobile mode, only the size, touch and identity. The checks do not submit forms or click.

## Code
`compare.js` changes, `covered.js` covered text, `devices.js` list and identities, `engine.js` testing, `lab.js` command, `server.js` + `public/` local page on 127.0.0.1:8230. The newest 40 runs are kept in `runs/`.
