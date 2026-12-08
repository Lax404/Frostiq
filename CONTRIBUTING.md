# Contributing

Thanks for helping improve Frostiq.

## Before you start

- Search existing issues to avoid duplicates.
- Open an issue before a large feature or behavior change.
- Never include Wi-Fi passwords, device keys, personal inventory, or uploaded camera images.

## Local setup

1. Install Node.js 18 or newer.
2. Run `npm ci`.
3. Copy `.env.example` to `.env` and set a private `FROSTIQ_DEVICE_KEY`.
4. Run `npm start` and open `http://localhost:4173`.

## Making a change

1. Create a focused branch.
2. Keep changes small and follow the existing JavaScript and CSS style.
3. Run `npm run check` and `npm test`.
4. Test affected UI and API behavior locally. Do not commit generated `data/fridge.json`, camera images, `.env`, or firmware `device_config.h` files.
5. Open a pull request with a clear summary, test results, and screenshots for visible changes.

## Commit and pull request notes

Use descriptive commit messages, explain any user-visible behavior changes, and link related issues. Keep credentials and unrelated formatting changes out of the pull request.
