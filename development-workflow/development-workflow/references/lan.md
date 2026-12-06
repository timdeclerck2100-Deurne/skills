# LAN over plain HTTP

Applies when `AGENTS.md` → Network target says the app is used over plain HTTP on a LAN (the default for this user's web apps). The app must work from another device at `http://<LAN-IP>:<port>` with no configuration step, in dev and built mode.

## Why apps break on LAN

Browsers treat `http://localhost` as a secure context but `http://192.168.x.x` as insecure. Code that works in every localhost check can fail the moment the user opens the LAN address. Security hardening often adds loopback-only bindings or origin lists, which also passes localhost checks.

## Rules

**Serving**
- Bind to all interfaces by default (`0.0.0.0`), on a fixed documented port; no random ports.
- Origin and host checks accept, by default, the server's own interface addresses (from `os.networkInterfaces()`) and loopback, at the served ports. An optional setting may replace that list exactly. Never require the user to edit configuration for LAN access.
- Framework dev servers allow LAN origins automatically: Next.js `allowedDevOrigins` (and `serverActions.allowedOrigins` if used) built from the interface addresses; Vite `server.host: true` and `allowedHosts` covering them.
- No HTTPS requirement: no `Strict-Transport-Security`, no `upgrade-insecure-requests`, no HTTPS redirects, no unconditional `Secure` cookies or `__Host-` prefixes, no `SameSite=None` (it requires `Secure`).

**Browser APIs that need a secure context**

Don't use these directly in browser code. Use a project helper that works over plain HTTP, or leave the feature out:

| API | Works-on-HTTP alternative |
|---|---|
| `crypto.randomUUID()` | helper `newId()` built on `crypto.getRandomValues()`, which works in insecure contexts and in Node |
| `navigator.clipboard` | helper `copyText()`: try the Clipboard API when `window.isSecureContext`, else a hidden textarea + `document.execCommand('copy')` |
| `crypto.subtle` | do hashing/signing on the server |
| service workers / PWA install, `navigator.mediaDevices`, Web Share, Notifications, geolocation | not available over LAN HTTP; leave out unless the spec explicitly requires them (then the spec must say HTTPS) |

## Enforcement

1. **Lint** (add to the project's ESLint flat config; the helper file is the only exception):

   ```js
   {
     files: ["**/*.{ts,tsx,js,jsx}"],
     ignores: ["src/lib/lan-safe.ts"],
     rules: {
       "no-restricted-syntax": ["error",
         { selector: "MemberExpression[property.name='randomUUID']", message: "Not available on LAN HTTP. Use newId() from lib/lan-safe." },
         { selector: "MemberExpression[property.name='clipboard']", message: "Not available on LAN HTTP. Use copyText() from lib/lan-safe." },
         { selector: "MemberExpression[property.name='subtle']", message: "Not available on LAN HTTP. Do this on the server." },
         { selector: "MemberExpression[property.name='serviceWorker']", message: "Requires HTTPS; not allowed on LAN HTTP." },
         { selector: "MemberExpression[property.name='mediaDevices']", message: "Requires HTTPS; not allowed on LAN HTTP." }
       ]
     }
   }
   ```

   Merge these entries with any existing `no-restricted-syntax` rule; a later rule object replaces earlier ones.

2. **Integration test** (`test/integration/lan.test.ts`): start the real app with its normal start command on the Test instance data folder and port, pick a non-internal IPv4 address from `os.networkInterfaces()`, and check that:
   - `GET http://<LAN-IP>:<port>/` returns 200;
   - a normal API write with header `Origin: http://<LAN-IP>:<port>` succeeds;
   - no response sets `Strict-Transport-Security`, a `Secure` cookie or `upgrade-insecure-requests`.

3. **Browser checks use the LAN address, never localhost**, so insecure-context failures show up in every check, not only at release.

4. **Review:** a secure-context API used without the helper, a loopback-only default, an HTTPS requirement or a LAN configuration step is a MAJOR finding. Loosening a check to accept the server's own LAN addresses is not a security regression.
