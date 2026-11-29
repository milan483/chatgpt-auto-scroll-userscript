# ChatGPT Auto Scroll to Bottom

A small userscript that moves a newly opened ChatGPT conversation to its latest message. It works on direct conversation loads and client-side navigation between conversations.

## Install

Install a userscript manager in your browser, then open the [raw userscript](https://raw.githubusercontent.com/milan483/chatgpt-auto-scroll-userscript/main/chatgpt-auto-scroll.user.js). Your manager should offer to install it.

You can also create a new userscript manually and paste the contents of [chatgpt-auto-scroll.user.js](chatgpt-auto-scroll.user.js).

## Behavior

- Runs on chatgpt.com and the legacy chat.openai.com host so it can detect client-side navigation, but only attempts scrolling on recognized conversation routes.
- Supports standard conversation routes (/c/{conversation-id}) and GPT conversation routes (/g/{gpt-id}/c/{conversation-id}).
- Waits 450 ms before the first attempt.
- Retries every 250 ms for up to 8 seconds while the native “Scroll to bottom” button is unavailable.
- Cancels pending attempts when navigation leaves a conversation or changes to another conversation.
- Clicks the native button once per detected conversation route. It does not continuously force the page to the bottom while you read.

## Privacy and permissions

The script requests no privileged userscript grants and does not make network requests, store data, collect telemetry, or read conversation contents. It checks the current URL and the native scroll button's DOM state, then clicks that button when it is usable.

The userscript manager itself may contact GitHub to install or check for updates. That is separate from the script's runtime behavior.

## Compatibility and limitations

The script depends on ChatGPT exposing a visible button with the accessible label “Scroll to bottom”. If ChatGPT changes that label, its navigation behavior, or the relevant page structure, the script may stop working until updated.

The retry window is bounded. If the button does not become available within 8 seconds, the script stops trying for that route. This project has automated tests for its route and retry logic, but those tests do not replace testing in a real browser. Browser-specific compatibility is therefore best-effort.

## Development

Requires Node.js 22 or newer. No runtime or development dependencies are required.

Run the checks:

    npm run check
    npm test

The test suite uses Node's built-in test runner and a controlled browser mock.
