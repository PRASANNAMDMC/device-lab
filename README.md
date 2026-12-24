# Device Lab

See how any website looks on 35 phones, tablets and computers, and find layout problems, from your own computer. Works with live and `localhost` sites. Built on [Playwright](https://playwright.dev), with real Chromium, Firefox and WebKit (the engine behind Safari).

You can use it from a local page in your browser, from the command line, or through an AI coding assistant. Its reports are short on purpose: one entry per kind of problem, and only the pictures that changed.

## Install

Needs [Node.js](https://nodejs.org) 20 or newer, and about 1.6 GB for the browsers.

```sh
npm install
npm run setup
```

On Linux, also run `npx playwright install-deps`.

## Use the page

```sh
npm start
```

Open http://localhost:8230. On Windows you can double-click `Start Device Lab.cmd` instead. Type an address, choose devices, press **Test site**. **Open** beside a device gives you a real window to click around in. The page answers only to your own computer.

## Use the command

```sh
node lab.js example.com                       # 10 key devices
node lab.js localhost:3000 --devices all      # all 35
node lab.js example.com --pages about.html,contact.html
node lab.js example.com --devices iphone-16 --dark --full
node lab.js --list                            # every device
```

Exit code: 0 no problems, 1 problems found, 2 could not run. Run `node lab.js --help` for every option.

For a website you test often, copy `sites/example.json` to `sites/my-site.json` and run `node lab.js my-site`. Your own site files stay out of git.

## What it checks

- Sideways scrolling, and what causes it
- Broken images, script errors and files that fail to load
- Text that is too small, or covered by something else
- Buttons too small to tap, and form boxes that make an iPhone zoom in
- What looks different from the last run, with before and now side by side

## With an AI coding assistant

`CLAUDE.md` tells Claude Code how to use the lab with few tokens. In another project, add a line such as:

```text
After any visual change, test the page with Device Lab in <folder>. Read its CLAUDE.md first.
```

## Limits

This is emulation, not real hardware. WebKit here is close to Safari but not the same: check the on-screen keyboard, video and payments on a real phone. Samsung Internet and in-app browsers are approximated by their identity string. Firefox has no mobile mode in Playwright, so only size, touch and identity are imitated. The lab does not click or fill in forms.

Device and browser names belong to their owners. This project is not connected with them.

## Test the lab itself

```sh
npm test
```

MIT licence.
