# Repository-specific instructions

This repository distributes one self-contained browser userscript.

- Runtime entry point: `chatgpt-auto-scroll.user.js`
- Keep runtime behavior dependency-free and limited to ChatGPT conversation pages.
- Do not add network requests, telemetry, persistent storage, account/API integration, or privileged userscript grants without explicit scope review.
- Preserve the bounded retry window and route-change cancellation behavior.
- Automated tests use Node's built-in test runner and a mocked browser environment.
- Run `npm run check && npm test` before committing.
- The CI workflow must retain least-privilege permissions and immutable action commit references.
- Do not claim real-browser compatibility testing unless it has actually been performed and recorded.
