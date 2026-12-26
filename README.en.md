<p align="center">
  <img src="addon/chrome/content/icons/favicon.svg" width="96" height="96" alt="Zotero Translation Reader" />
</p>

# Zotero Translation Reader

[한국어](README.md) · [English](README.en.md)

Translate a page as you read in Zotero. Local extraction shows recognized equations, figures, and tables from the original PDF.

[Download the latest XPI](https://github.com/Kinetic27/zotero_paper_translate/releases/latest/download/zotero-translation-reader.xpi) · [Releases](https://github.com/Kinetic27/zotero_paper_translate/releases/latest) · [Report a bug](https://github.com/Kinetic27/zotero_paper_translate/issues)

## What it does

- Translates the current PDF page, or follows page changes when Auto is on.
- Shows recognized equations, figures, and tables from the original PDF. Inline equations stay inside translated paragraphs.
- Includes the rest of a paragraph when it continues across a page boundary.
- Saves successful translations locally and reuses them when you reopen a paper.
- Offers a translation-only view, an original-text toggle, and a separate reader window.
- Translates a whole document with cancellation and resume from saved pages.
- Connects to a ChatGPT account through browser sign-in, with model and reasoning-effort selection.

## Install

1. [Download `zotero-translation-reader.xpi`](https://github.com/Kinetic27/zotero_paper_translate/releases/latest/download/zotero-translation-reader.xpi). This link follows the latest stable release. Each release also includes `SHA256SUMS.txt`.
2. In Zotero, open **Tools → Plugins → gear menu → Install Plugin From File** and select the XPI.
3. Before opening a PDF, review the options below in **Zotero Settings → Zotero Translation Reader**.
4. Zotero can check the plugin's published update feed for later versions. Use the gear menu's update check to check immediately. Stable builds use `update.json`; beta builds use `update-beta.json`.

Installing the XPI does not require Node, npm, or a Codex executable.

## Use

**Automatic page translation (Auto) defaults to on for new installations and upgrades from 2.4.43 or earlier.** Upgrades preserve a saved Auto preference. This is separate from automatic translation of selected text.

1. Under **Service**, choose a translation service and source and target languages (e.g., **English → Korean**). For services that require a key or sign-in, see [Translation services](#translation-services).
2. Under **Reading**, choose whether to translate pages automatically and whether to send the paper title with OpenAI Auth. **Turn Auto off here before opening a sensitive PDF.** You can also adjust font size and line spacing.
3. Open a PDF and select **Zotero Translation Reader** in the right sidebar. While the pane is visible, it first looks for a matching local translation of the current page in the selected tab. Only if none exists and Auto is on does it automatically request a new translation. With **Image** on, this also sends a page image. Fees or usage limits may apply.

With Auto off, opening or navigating a PDF only displays saved translations. Settings, the sidebar, and the standalone window share the same Auto setting, which persists across Zotero restarts.

| Control                         | Action                                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Translate** / **Retranslate** | Always requests a new translation and replaces the saved result only on success. The button reads **Retranslate** when a successful translation is displayed.   |
| **Image**                       | Switches new translations between local text extraction (default) and AI transcription of page images.                                                          |
| **Translate all**               | Translates pages in order, skipping saved pages and showing progress. Changing Auto does not stop this job. Use **Cancel** to stop it and keep completed pages. |
| **Original**                    | Shows or hides the extracted original text.                                                                                                                     |
| **Copy**                        | Opens a dropdown menu to copy the original text, the translation, or both.                                                                                      |
| Font size                       | Updates the same value as in settings without requesting a new translation.                                                                                     |
| **Open in standalone window**   | Opens a separate reading window.                                                                                                                                |

**Status at the bottom of the reader:** In `Page 1/16 · Google(API) · saved`, `saved` means the reader just saved the translation. `saved copy` means it loaded an existing translation. OpenAI Auth shows the requested model (the one picked for **Automatic**) and any explicitly requested reasoning effort. With **Default**, the reader does not guess which effort the server used.

Expand the status line to see the service, model, languages, time of translation, and whether the text was extracted locally or by AI. The reader still reuses older copies without guessing missing details.

**Partial translations:** Unfinished paragraphs are marked and shown in the original language. On the same page, **Retry** sends only the unfinished paragraphs as text, never another page image. Partial results are not saved; leaving the page or changing settings may require translating them again. A failed retranslation never replaces a completed translation.

**Saved translations:** **Auto** and **Translate all** reuse copies that match the PDF content, translation service, languages, and translation model, regardless of how the text was extracted. To replace a saved copy using a different method, turn **Image** on or off, then click **Retranslate**.

PDF modification times, API-key changes, and login-state changes can also prevent it from finding an earlier result, even if the PDF text is unchanged. The saved file stays on disk.

### Reading scans and other pages as images

1. Under **Reading**, choose an image service and set the transcription model and reasoning effort independently of translation. The reader uses that service's existing sign-in or API key. Without a model override, **OpenAI Auth** picks the first model in the account catalog that explicitly supports image input. **ChatGPT** (API), **Claude**, and **Gemini** use the model configured for that service. The reader sends the transcribed text to the translation service selected under **Service**.
2. Turn on **Image** in the toolbar (off by default) and confirm the upload. **Until you turn it off, every new page translation request, including Auto and Translate all, sends a full-page image to the image service.** Changing the image service turns Image off.

**Source matching:** Drag over PDF text to highlight the matching translation. Click a translated paragraph or its page number to jump back. The reader prefers PDF text positions. For scans without a text layer, drag over an area to match the image model's paragraph boxes. Missing or inaccurate boxes can prevent accurate matching. Matching and navigation do not request translation.

**Split paragraphs:** As in local PDF mode, the reader joins adjacent fragments before translation (up to three pages and 1,200 characters). If adjacent PDF prose or a usable transcription is unavailable, the reader asks before sending additional images. Decline to use only available text. Older image translations regain local positions where possible. Turn on **Image** and click **Retranslate** to include new context or obtain scan positions.

Transcription may cost extra and can misread text. If it fails, the reader does not automatically switch to local extraction. This mode does not preserve equations and tables as images.

## Translation services

There are eight sentence-translation services. Dictionary services remain separate.

| Service         | Setup                                                                           |
| --------------- | ------------------------------------------------------------------------------- |
| **Google**      | No API key required.                                                            |
| **Google(API)** | No API key required.                                                            |
| **Bing**        | No API key required.                                                            |
| **DeepLX**      | Set the request URL in Config.                                                  |
| **ChatGPT**     | API key, endpoint, and model. Supports OpenAI-compatible and Anthropic formats. |
| **Claude**      | API key, Messages API endpoint, and model.                                      |
| **Gemini**      | API key, base URL, and model.                                                   |
| **OpenAI Auth** | Sign in to a ChatGPT account in your browser.                                   |

For **Google** and **Google(API)**, leave the optional base URL blank to use the default server. A custom URL receives the text to translate. Clear the field and leave it to restore that service's default.

Choose **ChatGPT** for an API-key connection, or **OpenAI Auth** to sign in to your ChatGPT account and use its Codex access and limits. A ChatGPT subscription does not provide ordinary OpenAI API credits.

### ChatGPT account sign-in

1. Select **OpenAI Auth** and open **Config**.
2. Click **Sign in with ChatGPT** and finish signing in in your browser.
3. The model list loads after sign-in. Choose **Model** and **Reasoning effort**, then click **Save**.

With Model set to **Automatic**, the reader picks the first available text model in the account catalog's priority order. **Default** effort leaves the override unset and uses the model or server default.

When the server returns usage limits, the reader shows the last reported percentage remaining and reset time. It keeps these figures only in memory. They are not a live balance, token count, or subscription credits.

Only advertised effort levels appear in the list. A model without capability information has Default only. If you switch to a model that does not support your selected effort, the choice resets to Default.

Use **Check account and models** to reload the catalog, **Cancel sign-in** to cancel an unfinished login, and **Sign out** to disconnect.

Sign-in temporarily uses `localhost:1455`. If that port is busy, close the other login attempt and retry. The plugin does not ask you to paste passwords or tokens, or import another program's login files.

### API keys

For **ChatGPT**, **Claude**, or **Gemini**, enter the key in the **API key** field in settings. The key is saved when you leave the field. Set the endpoint and model in **Config**, then click **Save**.

- ChatGPT supports OpenAI Chat Completions, Responses, and Anthropic-compatible request formats. Select the format your server expects.
- Claude accepts a Messages API base URL or full endpoint and a model ID.
- Gemini has separate base-URL and model fields. Check both manually if an older configuration included the model in the URL.

Pricing, rate limits, and endpoint compatibility depend on the provider and server.

## Data and limitations

Opening a saved translation alone sends no source text or images. Even with Auto off, manually requesting a new translation or automatically translating selected text sends that text to the translation service. With Image on, new page translations also send the page image to the image service. Check your document's restrictions first.

For new PDF translations, OpenAI Auth includes only the parent Zotero item's title as extra context by default, not the item's abstract. You can turn off title sharing under **Reading**. Saved pages are not automatically retranslated. Use **Retranslate** to apply the new prompt.

OpenAI Auth uses Zotero's encrypted login manager to store credentials. Ordinary API keys remain in plugin preferences and do not have the same protection.

**Sign out** removes only this plugin's OAuth credentials, leaving other programs' logins unchanged. OpenAI Auth does not run a local agent or give the model file-reading or shell tools.

Local extraction renders PDF regions for equations, figures, and tables. It does not perform OCR or reconstruct LaTeX. Check the translation and reading order against the PDF, especially around complex layouts, scans, captions, and references that may be misread.

Account and service changes can break connectivity. Development checks used synthetic responses. Authenticated translation, usage limits, and image transcription have not been verified with a real ChatGPT account.

## Development

Node and npm are needed for development, not for installing the XPI.

```bash
npm ci
npm run build
```

The package is written to `build/zotero-translation-reader.xpi`.

### Releases

Update the versions in `package.json` and `package-lock.json`, commit, and push to main. Push a matching version tag, such as `v2.4.38`. GitHub Actions runs native checks before publishing the XPI, `SHA256SUMS.txt`, and the update feed for the stable or beta channel.

### Tests

Native tests use a dedicated profile and synthetic accounts and responses, not your normal Zotero profile.

```bash
env -u CI -u GITHUB_ACTIONS ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm test -- --no-watch
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm run test:codex-quit
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm run test:reader-restart
```

For headless Linux menu tests, run Xvfb with a window manager. The scaffold's default CI mode starts its own unmanaged Xvfb. GTK menus can close before they appear in that display. Unset CI and GITHUB_ACTIONS only in the GUI test child process so it uses the managed display already running.

```bash
xvfb-run -a sh -c 'xfwm4 --compositor=off & env -u CI -u GITHUB_ACTIONS ZOTERO_PLUGIN_ZOTERO_BIN_PATH=/path/to/zotero npm test -- --no-watch'
```

`test:codex-quit` exits Zotero during encrypted writes and logout, then checks the completion records left outside the application.

`test:reader-restart` opens the same saved attachment in two separate Zotero processes. The second process must restore the first one's translation without another request. Because the scaffold resets its directories, the test restores the first process's test data and preferences between runs. Both checks are separate from the ordinary test count and use no personal Zotero profile.

When reporting a bug, include your OS, Zotero version, plugin version, and reproduction steps. Do not upload API keys, tokens, personal documents, or unredacted logs.

## License

[AGPL-3.0-or-later](LICENSE)
