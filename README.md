# Masked email extension

Web extension to create and manage Fastmail [masked emails][0].

<img src="./images/masked_email.png" width="340" alt="Extension popup">

## Features

- Generate a masked email with one click — the address is copied to your
  clipboard automatically
- The description is pre-filled from the site you're on, and new aliases are
  associated with it (`forDomain`)
- Browse your existing masked emails, filter them by description or address,
  and copy any of them
- Aliases created for the current site are pinned to the top of the list
- Quick link to Fastmail's masked email settings for managing aliases

## Installing

Install from here: https://addons.mozilla.org/en-US/firefox/addon/masked-email-extension/

## Getting started

1. Create a [Fastmail API token][1] that contains the `Masked Email` scope
1. Save your token in this extension's settings: ![](./images/configure.png)
1. Click on the extension button in the toolbar and generate away

### Slow generation?

If creating an alias takes several seconds, Fastmail may be routing your API
calls to a datacenter far from where your account is hosted. Set the optional
"API host" in the extension's settings — for example `ams.api.fastmail.com`
for accounts hosted in Europe.

[0]: https://www.fastmail.help/hc/en-us/articles/4406536368911-Masked-Email
[1]: https://www.fastmail.help/hc/en-us/articles/5254602856719
