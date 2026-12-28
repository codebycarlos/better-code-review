# Publishing to the Chrome Web Store

| File | For |
|---|---|
| [listing.md](listing.md) | Store listing text and which image goes where |
| [permissions.md](permissions.md) | Permission justifications |
| [data-use.md](data-use.md) | Data use answers |
| [reviewer-notes.md](reviewer-notes.md) | How a Google reviewer tests it |

Build the zip with `npm run store:zip`. It writes `store/dist/better-code-review.zip`, without the manifest `key`.

## Upload steps

1. Register at https://chrome.google.com/webstore/devconsole with the Google account that will own the item. You cannot
   change the developer email later.
2. Pay the one-time registration fee. The page shows the amount.
3. Turn on 2-step verification for that Google account. The store needs it to publish.
4. Run `npm run store:zip`, add a new item and upload the zip. Leave it as a draft. This gives the item its store ID.
5. Set the store ID in the helper. In the dashboard, open the item, then **Package**, then **View public key**. Put that
   key, on one line without the `BEGIN` and `END` lines, in `key` in `extension/manifest.json`. `./install` works out the
   ID the helper allows from it.
   - This changes the ID of unpacked copies too, and Chrome then starts them with empty storage. Press **Export data** in
     Preferences first, and **Import data** after.
   - Any provider you registered by hand needs the new ID in its file.
6. Run `./install` again, then `npm run store:zip` again. If the package changed since step 4, upload the new zip with a
   higher `version` in the manifest.
7. Fill in the listing and privacy tabs from the files above. Check that these open without signing in to GitHub, which
   needs the repository to be public:
   - Privacy policy: https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/privacy.md
   - Terms: https://github.com/codebycarlos/better-code-review/blob/main/TERMS.md
   - Support: https://github.com/codebycarlos/better-code-review/issues
8. Under **Distribution**, choose **Unlisted** for the first release.
9. Press **Submit for review**. When it is approved, install from the store link and check the helper connects.
