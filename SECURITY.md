# Security

This app can handle an OpenFinance key, and that key can authorize trades elsewhere, so we take reports seriously.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Open the **Security** tab of this repository and choose **Report a vulnerability**.

Include what you found, how to reproduce it, and what an attacker could do with it.

## What is in scope

- Anything that lets a key leave the visitor's browser tab other than to this app's own `/api`.
- Anything that gets a route other than the three listed in the [README](README.md#your-key-and-safety) through `/api`.
- Anything that lets another website use a visitor's key through this app.
- Script injection through market data or AI replies.

## Keep your key private

Treat your key like a password. Only enter it in a copy you deployed yourself.
