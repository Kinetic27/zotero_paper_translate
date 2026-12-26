import { config } from "../../package.json";
import { elementPrefix } from "../utils/elementIdentity";
import {
  getPref,
  setPref,
  registerPrefObserver,
  unregisterPrefObserver,
} from "../utils/prefs";
import type { TranslateTask } from "../utils/task";
import type Addon from "../addon";
import { renderPageImage, renderReadingMedia } from "./pdfMedia";
import { transcriptionPage } from "./visionPage";
import { alignTranscription } from "./visionAlignment";
import { PageDetails, recordModel } from "./pageDetails";
import { reconstructStructuredPage } from "./pdfRegions";
import { completeReadingPage } from "./pdfContinuation";
import {
  InvalidTranslation,
  pdfRunText,
  translateReadingBlock,
} from "./pageTranslation";
import type {
  ReadingBlock,
  ReadingPage,
  GeometryContent,
  TextOrigin,
} from "./pdfReadingTypes";
import type { ReadingPane } from "../elements/readingPane";
import {
  pageStorageContext,
  readSavedPage,
  type PageInfo,
  type SavedPage,
  validPageInfo,
  writeSavedPage,
} from "./pageStorage";

const sessions = new Map<HTMLElement, PageReader>();
const pdfInputs = [
  "wheel",
  "keydown",
  "pointerdown",
  "pointerup",
  "pointercancel",
];
type PageRequest = "auto" | "refresh";
function imageService() {
  const id = String(getPref("imageService"));
  return ["codex", "chatgpt", "gemini", "claude"].includes(id) ? id : undefined;
}
type PageUpdate = {
  tabID: string;
  page: number;
  error?: string;
  draft?: PageDraft;
};
type SourceJump = { tabID: string; page?: number };
type PageDraft = {
  identity: string;
  info: PageInfo;
  source: ReadingPage;
  translated: Map<ReadingBlock, ReadingBlock>;
};
type SourcePosition = {
  pageIndex?: number;
  rects?: number[][];
  nextPageRects?: number[][];
};
export function matchPDFSelection(
  reader: _ZoteroTypes.ReaderInstance,
  position: SourcePosition,
) {
  sendToPanels("match-selection", { reader, position });
}
function sendToPanels(name: string, detail: unknown, sender?: HTMLElement) {
  // Reader hooks live in the addon sandbox; custom elements live in windows.
  // Deliver through the actual DOM, not a module-local registry in another realm.
  const instance = (Zotero as unknown as Record<string, Addon>)[
    config.addonInstance
  ];
  const documents = Zotero.getMainWindows().map((win) => win.document);
  const standalone = instance?.data.panel.windowPanel;
  if (standalone && !standalone.closed) documents.push(standalone.document);
  for (const doc of documents)
    for (const panel of Array.from(
      doc.querySelectorAll(`${elementPrefix}-panel[data-personal-reader]`),
    ) as HTMLElement[]) {
      if (panel === sender) continue;
      const event = doc.createEvent("CustomEvent");
      event.initCustomEvent(`${config.addonRef}-${name}`, false, false, detail);
      panel.dispatchEvent(event);
    }
}
export function initPageReader(body: HTMLElement) {
  sessions.set(body, new PageReader(body));
}
export function renderPageReader(body: HTMLElement) {
  sessions.get(body)?.updateContext();
}
export function destroyPageReader(body: HTMLElement) {
  sessions.get(body)?.destroy();
  sessions.delete(body);
}
export function unregisterPageReader() {
  // The addon sandbox and custom-element windows have separate module maps.
  // Shutdown must reach the live DOM owners, not just this realm's empty map.
  sendToPanels("dispose-reader", null);
  for (const session of sessions.values()) session.destroy();
  sessions.clear();
}

class PageReader {
  private application?: _ZoteroTypes.Reader.PDFViewerApplication;
  private reader?: _ZoteroTypes.ReaderInstance;
  private generation = 0;
  private activeController?: AbortController;
  private timer?: number;
  private cache = new Map<number, SavedPage>();
  // One visible, unfinished page only. Never insert this into either cache.
  private draft?: PageDraft;
  private pages = new Map<number, { source: ReadingPage; rendered: boolean }>();
  private imagePages = new Map<number, ReadingPage>();
  private scanPermission?: boolean;
  private document?: _ZoteroTypes.Reader.PDFDocumentProxy;
  private automatic = getPref("autoTranslatePage") === true;
  private autoObserver: symbol;
  private visibilityObserver: IntersectionObserver;
  private section: Element | null;
  private inView = false;
  private pendingPage?: PageRequest;
  private toggle: HTMLButtonElement;
  private status: HTMLElement;
  private details: PageDetails;
  private image: HTMLButtonElement;
  private imageObservers: symbol[];
  private accountObserver: symbol;
  private progress: HTMLProgressElement;
  private source: ReadingPane;
  private result: ReadingPane;
  private win: Window;
  private destroyed = false;
  private contextReader?: _ZoteroTypes.ReaderInstance;
  private settings = "";
  private selectionDocument?: Document;
  private selectionTimer?: number;
  private navigationPage?: number;
  private navigationExpiry?: number;
  private lastPage?: number;
  private pointerStart?: [number, number];
  private imageReading = false;
  private scanDrag?: { id: number; page: HTMLElement; x: number; y: number };
  private sourceMatch: TextOrigin[] = [];
  private sourceMatchEpoch = 0;
  private clearSourceMatch = () => {
    ++this.sourceMatchEpoch;
    this.sourceMatch = [];
    this.removeSourceOverlay();
  };
  private removeSourceOverlay() {
    for (const layer of Array.from(
      this.selectionDocument?.querySelectorAll(
        `[data-personal-source-match="${this.owner}"]`,
      ) || [],
    ) as Element[])
      layer.remove();
  }
  private renderSourceMatch = () => {
    this.removeSourceOverlay();
    const doc = this.selectionDocument,
      viewer = this.application?.pdfViewer;
    if (!doc || !viewer || this.destroyed) return;
    for (const origin of this.sourceMatch) {
      const page = doc.querySelector<HTMLElement>(
        `.page[data-page-number="${origin.page}"]`,
      );
      const view = Components.utils.waiveXrays(
        viewer.getPageView(origin.page - 1),
      );
      if (!page || !view?.viewport) continue;
      const layer = doc.createElement("div");
      layer.dataset.personalSourceMatch = this.owner;
      layer.setAttribute("aria-hidden", "true");
      layer.style.cssText =
        "position:absolute;inset:0;pointer-events:none;z-index:5;overflow:hidden;";
      for (const rect of origin.rects || []) {
        const a = view.viewport.convertToViewportPoint(rect[0], rect[1]);
        const b = view.viewport.convertToViewportPoint(rect[2], rect[3]);
        const mark = doc.createElement("div");
        mark.style.cssText = `position:absolute;pointer-events:none;background:rgba(255,190,0,.32);left:${Math.min(a[0], b[0])}px;top:${Math.min(a[1], b[1])}px;width:${Math.abs(a[0] - b[0])}px;height:${Math.abs(a[1] - b[1])}px;`;
        layer.append(mark);
      }
      page.append(layer);
    }
  };
  private work: Promise<unknown> = Promise.resolve();
  private bulkRun?: symbol;
  private get bulk() {
    return this.bulkRun !== undefined;
  }
  private lastReadOK = true;
  private lastReadError = "";
  private sentRequest = false;
  private starting = false;
  private owner = Zotero.Utilities.randomString();
  private storageIdentity = "";
  private savedViewEpoch = 0;
  private bulkProgress = "";
  private visiblePageStatus = "";
  private showPageStatus(message: string) {
    this.visiblePageStatus = message;
    this.status.textContent = [this.bulk ? this.bulkProgress : "", message]
      .filter(Boolean)
      .join(" · ");
  }
  private listeners: {
    element: Element;
    type: string;
    listener: EventListener;
  }[] = [];

  constructor(private body: HTMLElement) {
    this.body.dataset.personalReader = "true";
    this.win = body.ownerDocument.defaultView!;
    this.listen(this.body, `${config.addonRef}-dispose-reader`, () =>
      this.destroy(),
    );
    this.listen(this.body, `${config.addonRef}-source-jump`, (event) => {
      const { tabID, page } = (event as CustomEvent<SourceJump>).detail;
      if (this.reader?.tabID === tabID) this.markSourceJump(page);
    });
    this.listen(this.body, `${config.addonRef}-page-settled`, (event) => {
      const { tabID, page, error, draft } = (event as CustomEvent<PageUpdate>)
        .detail;
      if (
        this.destroyed ||
        this.bulk ||
        !this.application ||
        this.reader?.tabID !== tabID ||
        page !==
          (this.application.pdfViewer?.currentPageNumber ||
            this.application.page) ||
        (this.pendingPage && this.pendingPage !== "auto")
      )
        return;
      // The global queue serializes providers. Settle queued Auto work before
      // it can retry a failure in the other window.
      if (error && this.pendingPage !== "auto") return;
      if (!error) this.cache.delete(page);
      this.advanceGeneration();
      if (error) {
        // Closing the other window must not invalidate these blocks. Copy
        // only for a visible peer that was waiting on this exact page.
        if (draft && this.canAutoRead() && (!this.result.value || this.draft))
          this.displayDraft(structuredClone(draft));
        this.showPageStatus(`Page ${page}: ${error}`);
      } else void this.restoreSaved();
    });
    this.toggle = body.querySelector('[role="switch"]')!;
    this.status = body.querySelector('[role="status"]')!;
    this.details = new PageDetails(body, this.instance.data.translate.services);
    this.image = this.control("image-mode") as HTMLButtonElement;
    this.listen(this.image, "click", () => this.toggleImages());
    this.imageObservers = [
      registerPrefObserver("usePageImages", () => {
        this.scanPermission = undefined;
        this.imagePages.clear();
        this.showSwitch();
        if (this.pendingPage || this.bulk) {
          this.endBatch();
          this.advanceGeneration();
          this.showPageStatus(
            "Image setting changed. Click Translate to start with this setting.",
          );
        }
      }),
      registerPrefObserver("imageService", () => this.showSwitch()),
    ];
    this.accountObserver = registerPrefObserver("codex.accountRevision", () =>
      this.details.showUsage(false),
    );
    this.progress = body.querySelector(".page-progress")!;
    this.source = body.querySelector(".page-source")!;
    this.result = body.querySelector(".page-result")!;
    this.display([], []);
    this.showSwitch();
    this.autoObserver = registerPrefObserver("autoTranslatePage", () => {
      this.automatic = getPref("autoTranslatePage") === true;
      this.showSwitch();
      // Changing how page turns work must not cancel a manual request or a batch.
      if (
        !this.application ||
        this.bulk ||
        this.starting ||
        (this.pendingPage && this.pendingPage !== "auto")
      )
        return;
      if (this.automatic) this.schedule("auto");
      else if (this.pendingPage === "auto") {
        this.advanceGeneration();
        void this.restoreSaved();
      }
    });
    const win = this.win as Window & typeof globalThis;
    // Zotero animates the section's parent body to height zero on collapse;
    // the panel itself may keep its last measured size throughout.
    this.section = body.closest("collapsible-section");
    if (this.section)
      this.listen(this.section, "toggle", () => {
        if (this.pendingPage === "auto") this.schedule("auto");
      });
    this.visibilityObserver = new win.IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)!;
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.01;
        if (this.destroyed || visible === this.inView) return;
        this.inView = visible;
        if (this.pendingPage === "auto") this.schedule("auto");
      },
      { threshold: [0, 0.01] },
    );
    this.visibilityObserver.observe(body);
    this.listen(this.control("retranslate-page"), "click", () => {
      if (this.contextReader !== this.getReader()) this.updateContext();
      if (this.bulk) return;
      void this.bindAndRead("refresh");
    });
    this.listen(this.control("translate-all"), "click", () => {
      void this.translateAll().catch((error) =>
        this.taskFailure(this.generation, error),
      );
    });
    this.listen(this.body, `${config.addonRef}-match-selection`, ((
      event: CustomEvent<{
        reader: _ZoteroTypes.ReaderInstance;
        position: SourcePosition;
      }>,
    ) =>
      this.matchSelection(
        event.detail.reader,
        event.detail.position,
      )) as EventListener);
    this.listen(this.toggle, "click", () => {
      setPref("autoTranslatePage", !this.automatic);
    });
    this.listen(this.result, "pointerdown", ((event: PointerEvent) => {
      this.pointerStart = [event.clientX, event.clientY];
    }) as EventListener);
    this.listen(this.result, "click", ((event: MouseEvent) => {
      const pointerStart = this.pointerStart;
      this.pointerStart = undefined;
      if (event.button !== 0 || this.win.getSelection()?.isCollapsed === false)
        return;
      if (
        event.detail > 0 &&
        pointerStart &&
        Math.hypot(
          event.clientX - pointerStart[0],
          event.clientY - pointerStart[1],
        ) > 4
      )
        return;
      void this.navigateBlock(event.target as Element);
    }) as EventListener);
    for (const [id, pref] of [
      ["services", "translateSource"],
      ["langfrom", "sourceLanguage"],
      ["langto", "targetLanguage"],
    ]) {
      this.listen(this.control(id), "command", () => {
        setPref(pref, (this.control(id) as XUL.MenuList).value);
        this.refreshSettings();
      });
    }
    this.listen(this.control("swap-language"), "command", () => {
      const from = String(getPref("sourceLanguage"));
      setPref("sourceLanguage", String(getPref("targetLanguage")));
      setPref("targetLanguage", from);
      this.refreshSettings();
    });
    const copy = this.control("copy-menu") as HTMLButtonElement;
    const popup = this.control("copy-options") as XULMenuPopupElement;
    this.listen(copy, "click", () => {
      if (!copy.disabled && popup.state === "closed")
        popup.openPopup(copy, "before_end", 0, 0, false, false);
    });
    this.listen(popup, "popupshown", () =>
      copy.setAttribute("aria-expanded", "true"),
    );
    this.listen(popup, "popuphidden", () =>
      copy.setAttribute("aria-expanded", "false"),
    );
    for (const mode of ["raw", "result", "both"]) {
      this.listen(this.control(`copy-${mode}`), "command", () => {
        const text =
          mode === "raw"
            ? this.source.value
            : mode === "result"
              ? this.result.value
              : `${this.source.value}\n----\n${this.result.value}`;
        new this.instance.data.ztoolkit.Clipboard()
          .addText(text, "text/plain")
          .copy();
      });
    }
    this.win.addEventListener("unload", this.onUnload);
    this.updateContext();
  }
  private get instance() {
    return (Zotero as unknown as Record<string, Addon>)[config.addonInstance];
  }
  private control(id: string) {
    return this.body.querySelector(`#${config.addonRef}-${id}`)!;
  }
  private listen(element: Element, type: string, listener: EventListener) {
    element.addEventListener(type, listener);
    this.listeners.push({ element, type, listener });
  }
  private showSwitch() {
    const images = getPref("usePageImages") === true;
    const provider = imageService();
    this.image.setAttribute("aria-pressed", String(images));
    this.image.title = `Image extraction: ${images ? "ON" : "OFF"} · ${provider ? this.details.label(provider) : "Choose a service"}\nSet the image service, model and reasoning effort in Reading. Saved translations stay in use until you retranslate.`;
    this.toggle.setAttribute("aria-checked", String(this.automatic));
    this.toggle.title = this.automatic
      ? `Automatic page translation: ON. Unsaved ${images ? "images and text are sent to their selected services" : "text is sent to the selected service"}. Charges may apply.`
      : "Automatic page translation: OFF";
  }
  private displayDraft(draft: PageDraft) {
    const source = draft.source.blocks;
    this.display(
      source,
      source.map((block) => draft.translated.get(block) ?? block),
      draft,
    );
  }
  private display(
    source: ReadingBlock[],
    result: ReadingBlock[],
    draft?: PageDraft,
  ) {
    this.draft = draft;
    this.scanDrag = undefined;
    this.imageReading = !!draft?.info.image;
    const missing =
      draft &&
      new Set(
        source.filter(
          (block) => block.translate && !draft.translated.has(block),
        ),
      );
    this.source.setBlocks(source);
    this.result.setBlocks(result, missing);
    // XULElementBase can remove controls before invoking destroy().
    if (this.destroyed) return;
    if (draft) this.details.show(draft.info.service, draft.info, "partial");
    else if (!source.length)
      this.details.show(String(getPref("translateSource")));
    const refresh = this.control("retranslate-page") as HTMLButtonElement;
    refresh.textContent = draft
      ? "Retry"
      : result.length
        ? "Retranslate"
        : "Translate";
    refresh.title = draft
      ? "Retry unfinished paragraphs on this page"
      : "Request a new translation; replace the saved result only on success";
    refresh.setAttribute("aria-label", `${refresh.textContent} current page`);
    (this.control("copy-menu") as HTMLButtonElement).disabled =
      !source.length && !result.length;
    (this.control("copy-raw") as XUL.Button).disabled = !source.length;
    (this.control("copy-result") as XUL.Button).disabled =
      !result.length || !!draft;
    (this.control("copy-both") as XUL.Button).disabled =
      !source.length || !result.length || !!draft;
  }
  private displaySaved(
    page: number,
    record: SavedPage,
    cached = true,
    recomputed = false,
  ) {
    this.display(record.source.blocks, record.result);
    this.imageReading = !!record.info?.image;
    const service = String(getPref("translateSource"));
    const spans = [
      ...new Set(
        record.source.blocks.flatMap((block) =>
          block.origins.map((origin) => origin.page),
        ),
      ),
    ];
    this.details.show(service, record.info, cached ? "cached" : "saved", spans);
    const empty = "no extractable text · enable Image and click Translate";
    this.showPageStatus(
      [
        `Page ${page}/${this.application!.pdfDocument!.numPages}`,
        this.details.label(service, record.info),
        cached ? "saved copy" : "saved",
        !record.source.blocks.length && empty,
        recomputed && "invalid saved cache recomputed",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  private updateButtons(available: boolean) {
    this.toggle.disabled = !available;
    this.image.disabled = !available || this.bulk;
    (this.control("retranslate-page") as HTMLButtonElement).disabled =
      !available || this.bulk;
    const all = this.control("translate-all") as HTMLButtonElement;
    all.disabled = !available;
    all.textContent = this.bulk ? "Cancel" : "Translate all";
    all.title = this.bulk
      ? "Stop document translation and keep completed pages"
      : "Translate unsaved pages in this document. Charges may apply.";
  }
  private showProgress(completed: number, total: number) {
    this.progress.max = total;
    this.progress.value = completed;
    this.progress.hidden = false;
  }
  private advanceGeneration() {
    const generation = ++this.generation;
    if (this.timer !== undefined) this.win.clearTimeout(this.timer);
    this.timer = undefined;
    this.pendingPage = undefined;
    this.progress.hidden = true;
    const controller = this.activeController;
    this.activeController = undefined;
    controller?.abort();
    return generation;
  }
  private refreshSettings() {
    this.instance.hooks.onReaderTabPanelRefresh();
    this.updateContext();
  }
  private getReader() {
    const details = this.body.closest("item-details") as
      | (HTMLElement & { tabID: string })
      | null;
    const tabID =
      details?.tabID || Zotero.getMainWindow().Zotero_Tabs.selectedID;
    return tabID ? Zotero.Reader.getByTabID(tabID) : undefined;
  }
  updateContext() {
    if (this.destroyed) return;
    const reader = this.getReader();
    const changedReader = reader !== this.contextReader;
    if (changedReader) {
      this.stop();
      this.contextReader = reader;
    }
    const available = reader?.type === "pdf";
    this.updateButtons(available);
    if (!available) {
      this.status.textContent = "Page mode requires an open PDF reader tab.";
      return;
    }
    const settings = JSON.stringify([
      getPref("translateSource"),
      getPref("sourceLanguage"),
      getPref("targetLanguage"),
    ]);
    if (changedReader || settings !== this.settings) {
      this.settings = settings;
      if (!changedReader) {
        this.endBatch();
        this.advanceGeneration();
        this.display([], []);
      }
      void this.bindAndRead("follow");
    }
  }
  private configuration(document: _ZoteroTypes.Reader.PDFDocumentProxy) {
    const serviceID = String(getPref("translateSource"));
    const values = Services.prefs
      .getChildList(`${config.prefsPrefix}.`)
      .filter((key) => {
        const name = key.slice(config.prefsPrefix.length + 1);
        return (
          name.startsWith(`${serviceID}.`) ||
          [
            "translateSource",
            "sourceLanguage",
            "targetLanguage",
            "secretObj",
            "extraEngines",
            "resultRegex",
            "stripEmptyLines",
            "splitChar",
          ].includes(name) ||
          name.toLowerCase().startsWith(serviceID.toLowerCase())
        );
      })
      .sort()
      .map((key) => [key, Zotero.Prefs.get(key, true)]);
    return JSON.stringify([values, document.fingerprints]);
  }
  private async restoreSaved() {
    const application = this.application;
    if (!application?.pdfDocument || this.destroyed) return;
    const generation = this.generation;
    const viewEpoch = ++this.savedViewEpoch;
    const document = application.pdfDocument;
    const configuration = this.configuration(document);
    const page = application.pdfViewer?.currentPageNumber || application.page;
    try {
      const storage = await pageStorageContext(
        Zotero.Items.get(this.reader!.itemID!),
        configuration,
      );
      const saved = await readSavedPage(storage, page);
      if (saved.record)
        await this.restoreImagePositions(document, saved.record);
      if (
        this.destroyed ||
        viewEpoch !== this.savedViewEpoch ||
        generation !== this.generation ||
        document !== application.pdfDocument ||
        application !== this.application ||
        page !== (application.pdfViewer?.currentPageNumber || application.page)
      )
        return;
      if (configuration !== this.configuration(document)) {
        this.showPageStatus(
          "Translation settings changed. Click Translate to use the new settings.",
        );
        return;
      }
      if (saved.record) {
        this.displaySaved(page, saved.record);
      } else if (saved.invalid)
        this.showPageStatus(
          `Page ${page}: saved cache invalid. ${this.bulk ? "Waiting for document translation; no extra request sent." : "Click Translate to recompute; no request was sent."}`,
        );
      else
        this.showPageStatus(
          this.instance.data.pageBulkOwner
            ? `Page ${page} has not been translated yet. Waiting for document translation.`
            : `Page ${page} has not been translated for these settings. Click Translate.`,
        );
    } catch (error) {
      if (
        generation === this.generation &&
        viewEpoch === this.savedViewEpoch &&
        !this.destroyed
      )
        this.showPageStatus(
          `Saved page unavailable: ${String(error)}. Click Translate to retry.`,
        );
    }
  }
  private onUnload = () => this.destroy();
  private onReaderUnload = () => this.stop();
  private onPDFInput = (event: Event) => {
    const start = this.scanDrag;
    this.scanDrag = undefined;
    if (event.type === "pointerup") {
      const up = event as PointerEvent;
      if (
        !start ||
        start.id !== up.pointerId ||
        !this.reader ||
        !start.page.isConnected ||
        this.selectionDocument?.getSelection()?.isCollapsed === false
      )
        return;
      const box = start.page.getBoundingClientRect();
      const x = up.clientX - box.left,
        y = up.clientY - box.top;
      if (
        x < 0 ||
        y < 0 ||
        x > box.width ||
        y > box.height ||
        Math.hypot(x - start.x, y - start.y) < 5
      )
        return;
      const pageIndex = Number(start.page.dataset.pageNumber) - 1;
      const view = Components.utils.waiveXrays(
        this.application!.pdfViewer!.getPageView(pageIndex),
      );
      if (!view?.viewport) return;
      const a = view.viewport.convertToPdfPoint(start.x, start.y);
      const b = view.viewport.convertToPdfPoint(x, y);
      const pad = Math.max(
        1,
        Math.abs(view.viewport.convertToPdfPoint(x, y + 2)[1] - b[1]),
      );
      if (this.selectionTimer !== undefined)
        this.win.clearTimeout(this.selectionTimer);
      this.matchSelection(this.reader, {
        pageIndex,
        rects: [
          [
            Math.min(a[0], b[0]) - pad,
            Math.min(a[1], b[1]) - pad,
            Math.max(a[0], b[0]) + pad,
            Math.max(a[1], b[1]) + pad,
          ],
        ],
      });
      return;
    }
    this.navigationPage = undefined;
    if (event.type === "pointerdown" && this.imageReading) {
      const down = event as PointerEvent;
      const page = (down.target as Element)?.closest?.<HTMLElement>(
        ".page[data-page-number]",
      );
      // Scans have no selection range. Observe a drag without capturing it
      // or preventing Zotero's own selection, scrolling or annotation tools.
      if (
        down.button === 0 &&
        down.pointerType !== "touch" &&
        page &&
        !page.querySelector(".textLayer")?.textContent?.trim()
      ) {
        const box = page.getBoundingClientRect();
        this.scanDrag = {
          id: down.pointerId,
          page,
          x: down.clientX - box.left,
          y: down.clientY - box.top,
        };
      }
    }
    if (
      event.type === "pointerdown" ||
      (event as KeyboardEvent).key === "Escape"
    )
      this.selectionDocument?.dispatchEvent(
        new (this.selectionDocument.defaultView as any).Event(
          `${config.addonRef}-clear-source-match`,
        ),
      );
  };
  private clearMatches() {
    for (const block of Array.from(
      this.result.querySelectorAll(".reading-match"),
    ) as HTMLElement[])
      block.classList.remove("reading-match");
  }
  matchSelection(
    reader: _ZoteroTypes.ReaderInstance,
    position: SourcePosition | SourcePosition[],
  ) {
    if (this.destroyed || this.getReader() !== reader) return;
    this.selectionDocument?.dispatchEvent(
      new (this.selectionDocument.defaultView as any).Event(
        `${config.addonRef}-clear-source-match`,
      ),
    );
    this.clearMatches();
    let first: HTMLElement | undefined;
    const selections = (
      Array.isArray(position) ? position : [position]
    ).flatMap((part) => [
      { page: (part.pageIndex ?? -1) + 1, rects: part.rects || [] },
      { page: (part.pageIndex ?? -1) + 2, rects: part.nextPageRects || [] },
    ]);
    for (const element of Array.from(
      this.result.querySelectorAll("[data-origins]"),
    ) as HTMLElement[]) {
      const origins = JSON.parse(element.dataset.origins!) as TextOrigin[];
      if (
        origins.some((origin) =>
          selections.some(
            (selected) =>
              origin.page === selected.page &&
              origin.rects?.some((rect) =>
                selected.rects.some(
                  (other) =>
                    Math.min(rect[2], other[2]) - Math.max(rect[0], other[0]) >
                      0.5 &&
                    Math.min(rect[3], other[3]) - Math.max(rect[1], other[1]) >
                      0.5,
                ),
              ),
          ),
        )
      ) {
        element.classList.add("reading-match");
        first ||= element;
      }
    }
    if (first) {
      first.scrollIntoView({ block: "nearest", behavior: "auto" });
      this.showPageStatus("Matched PDF selection to displayed paragraphs.");
    } else
      this.showPageStatus(
        "No translated paragraph available for this selection. Use Translate on its page; matching sends no request.",
      );
  }
  private onSelectionChange = () => {
    if (this.selectionTimer !== undefined)
      this.win.clearTimeout(this.selectionTimer);
    this.selectionTimer = this.win.setTimeout(() => {
      this.selectionTimer = undefined;
      const selection = this.selectionDocument?.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) {
        this.clearMatches();
        return;
      }
      const reader = this.getReader();
      if (!reader || reader.type !== "pdf") return;
      const app = (reader as _ZoteroTypes.ReaderInstance<"pdf">)._internalReader
        ._primaryView._iframeWindow?.PDFViewerApplication;
      if (!app?.pdfViewer) return;
      const range = selection.getRangeAt(0);
      const clients = Array.from(range.getClientRects() || []).filter(
        (rect) => rect.width > 0 && rect.height > 0,
      );
      if (!clients.length) return;
      const matches: SourcePosition[] = [];
      for (const pageElement of Array.from(
        this.selectionDocument!.querySelectorAll(".page[data-page-number]"),
      ) as HTMLElement[]) {
        if (!range.intersectsNode(pageElement)) continue;
        const number = Number(pageElement.dataset.pageNumber);
        const view = Components.utils.waiveXrays(
          app.pdfViewer.getPageView(number - 1),
        );
        if (!view?.viewport) continue;
        const pageBox = pageElement.getBoundingClientRect();
        const rects: number[][] = [];
        for (const client of clients) {
          if (
            client.bottom <= pageBox.top ||
            client.top >= pageBox.bottom ||
            client.right <= pageBox.left ||
            client.left >= pageBox.right
          )
            continue;
          const a = view.viewport.convertToPdfPoint(
            Math.max(client.left, pageBox.left) - pageBox.left,
            Math.max(client.top, pageBox.top) - pageBox.top,
          );
          const b = view.viewport.convertToPdfPoint(
            Math.min(client.right, pageBox.right) - pageBox.left,
            Math.min(client.bottom, pageBox.bottom) - pageBox.top,
          );
          rects.push([
            Math.min(a[0], b[0]),
            Math.min(a[1], b[1]),
            Math.max(a[0], b[0]),
            Math.max(a[1], b[1]),
          ]);
        }
        if (rects.length) matches.push({ pageIndex: number - 1, rects });
      }
      // Gather all selected pages before highlighting, not just the last one.
      if (matches.length) this.matchSelection(reader, matches);
    }, 40);
  };
  private markSourceJump(page?: number) {
    if (this.navigationExpiry !== undefined)
      this.win.clearTimeout(this.navigationExpiry);
    this.navigationPage = page;
    this.navigationExpiry = undefined;
    if (page === undefined) return;
    this.navigationExpiry = this.win.setTimeout(() => {
      this.navigationPage = undefined;
      this.navigationExpiry = undefined;
    }, 1000);
  }
  private async navigateBlock(target: Element) {
    const element = target.closest<HTMLElement>("[data-origins]");
    const reader = this.getReader();
    if (
      !element ||
      !this.result.contains(element) ||
      !reader ||
      reader.type !== "pdf"
    )
      return;
    const origins = JSON.parse(element.dataset.origins!) as TextOrigin[];
    const first = origins.find((origin) => origin.rects?.length);
    if (!first) {
      this.showPageStatus(
        "PDF coordinates are unavailable for this paragraph.",
      );
      return;
    }
    const rects = origins
      .filter((origin) => origin.page === first.page)
      .flatMap((origin) => origin.rects || []);
    const nextPageRects = origins
      .filter((origin) => origin.page === first.page + 1)
      .flatMap((origin) => origin.rects || []);
    // Both the standalone window and the sidebar see PDF.js pagechanging.
    // A source jump is not a request to translate the destination page.
    if (first.page !== this.lastPage)
      sendToPanels("source-jump", {
        tabID: reader.tabID,
        page: first.page,
      } satisfies SourceJump);
    this.clearMatches();
    element.classList.add("reading-match");
    this.selectionDocument?.dispatchEvent(
      new (this.selectionDocument.defaultView as any).Event(
        `${config.addonRef}-clear-source-match`,
      ),
    );
    const matchEpoch = this.sourceMatchEpoch;
    try {
      await reader.navigate({
        position: {
          pageIndex: first.page - 1,
          rects,
          ...(nextPageRects.length ? { nextPageRects } : {}),
        },
      });
    } catch (error) {
      sendToPanels("source-jump", { tabID: reader.tabID } satisfies SourceJump);
      this.showPageStatus(`PDF source navigation failed: ${String(error)}`);
      return;
    }
    if (!this.destroyed && matchEpoch === this.sourceMatchEpoch) {
      this.sourceMatch = origins;
      this.renderSourceMatch();
      this.showPageStatus(
        `PDF page ${first.page} · Source highlight remains until you interact with the PDF.`,
      );
    }
  }
  private onPageChange = (event?: { pageNumber?: number }) => {
    const number =
      event?.pageNumber ||
      this.application?.pdfViewer?.currentPageNumber ||
      this.application?.page;
    if (number === this.lastPage) return;
    this.lastPage = number;
    if (this.navigationPage === number) {
      this.navigationPage = undefined;
      if (this.pendingPage === "auto") this.advanceGeneration();
      return;
    }
    this.navigationPage = undefined;
    this.clearSourceMatch();
    this.display([], []);
    if (this.bulk) {
      this.showPageStatus(`Page ${number}: checking saved translation…`);
      void this.restoreSaved();
      return;
    }
    this.requestPage("follow");
  };
  private requestPage(mode: PageRequest | "follow" | "batch") {
    if (mode === "batch" || this.bulk) return;
    if (mode === "follow" && !this.automatic) {
      this.advanceGeneration();
      this.status.textContent = "Checking saved translation…";
      void this.restoreSaved();
    } else this.schedule(mode === "follow" ? "auto" : mode);
  }
  private async bindAndRead(mode: "follow" | "refresh" | "batch") {
    if (this.destroyed) return;
    if (this.application) {
      this.requestPage(mode);
      return this.application;
    }
    const reader = this.getReader();
    if (!reader || reader.type !== "pdf") return;
    const generation = this.advanceGeneration();
    this.status.textContent = "Waiting for PDF reader…";
    try {
      await reader._initPromise;
      const view = (reader as _ZoteroTypes.ReaderInstance<"pdf">)
        ._internalReader._primaryView;
      await view.initializedPromise;
      if (
        generation !== this.generation ||
        this.destroyed ||
        reader !== this.getReader()
      )
        return;
      const application = view._iframeWindow?.PDFViewerApplication;
      if (!application?.pdfDocument || !application.eventBus)
        throw new Error("PDF.js page text API is unavailable in this reader.");
      this.reader = reader;
      this.application = application;
      this.lastPage =
        application.pdfViewer?.currentPageNumber || application.page;
      const doc = view._iframeWindow!.document;
      if (doc !== this.selectionDocument) {
        this.selectionDocument?.removeEventListener(
          "selectionchange",
          this.onSelectionChange,
        );
        this.selectionDocument?.removeEventListener(
          `${config.addonRef}-clear-source-match`,
          this.clearSourceMatch,
        );
        for (const type of pdfInputs)
          this.selectionDocument?.removeEventListener(
            type,
            this.onPDFInput,
            true,
          );
        this.selectionDocument?.defaultView?.removeEventListener(
          "unload",
          this.onReaderUnload,
        );
        this.selectionDocument = doc;
        doc.addEventListener("selectionchange", this.onSelectionChange);
        doc.addEventListener(
          `${config.addonRef}-clear-source-match`,
          this.clearSourceMatch,
        );
        for (const type of pdfInputs)
          doc.addEventListener(type, this.onPDFInput, true);
        doc.defaultView?.addEventListener("unload", this.onReaderUnload);
      }
      application.eventBus.on("pagechanging", this.onPageChange);
      for (const event of ["pagerendered", "scalechanging", "rotationchanging"])
        application.eventBus.on(event, this.renderSourceMatch);
      this.requestPage(mode);
      return application;
    } catch (error) {
      if (generation === this.generation)
        this.status.textContent = String(error);
    }
  }
  private canAutoRead() {
    return (
      this.automatic &&
      this.inView &&
      this.body.isConnected &&
      (!this.section || this.section.hasAttribute("open")) &&
      this.reader?.tabID === Zotero.getMainWindow().Zotero_Tabs.selectedID
    );
  }
  private toggleImages() {
    if (this.destroyed || this.bulk) return;
    if (getPref("usePageImages")) {
      setPref("usePageImages", false);
      return;
    }
    const provider = imageService();
    if (!provider) {
      this.showPageStatus("Choose an image service in Reading settings.");
      return;
    }
    if (
      this.win.confirm(
        `Use ${this.details.label(provider)} to read page images?\n\nNew translations, including Auto and Translate all, will send page images to this service and extracted text to the translation service. This applies to all PDFs until turned off, including after restart. Charges may apply.\n\nSaved pages are reused. Click Retranslate to replace one. Scanned page positions are approximate. Equations and tables are transcribed as text.`,
      ) &&
      !this.destroyed &&
      provider === imageService()
    )
      setPref("usePageImages", true);
  }
  private schedule(mode: PageRequest) {
    if (this.destroyed || this.bulk) return;
    const generation = this.advanceGeneration();
    if (mode === "auto" && !this.canAutoRead()) {
      // Zotero also constructs panels for collapsed sections and background
      // tabs. Defer work until the user can actually see this reader.
      this.pendingPage = mode;
      this.status.textContent =
        "Automatic translation paused while the panel is hidden.";
      return;
    }
    if (
      this.instance.data.pageBulkOwner &&
      this.instance.data.pageBulkOwner !== this.owner
    ) {
      if (mode === "auto") void this.restoreSaved();
      else
        this.status.textContent =
          "Whole-document translation is running in another panel. Cancel it there before translating.";
      return;
    }
    this.pendingPage = mode;
    this.status.textContent = "Loading current page…";
    const run = () => {
      this.timer = undefined;
      if (
        this.destroyed ||
        generation !== this.generation ||
        (mode === "auto" && !this.canAutoRead())
      )
        return;
      this.status.textContent = "Waiting for page translation queue…";
      this.work = this.work
        .then(() => this.enqueueRead(generation, undefined, mode))
        .catch((error) => this.taskFailure(generation, error))
        .finally(() => {
          if (generation !== this.generation) return;
          this.pendingPage = undefined;
          this.progress.hidden = true;
        });
    };
    if (mode === "auto") this.timer = this.win.setTimeout(run, 350);
    else run();
  }
  private endBatch() {
    if (!this.bulk) return;
    this.bulkRun = undefined;
    if (this.instance?.data.pageBulkOwner === this.owner)
      this.instance.data.pageBulkOwner = undefined;
    this.bulkProgress = "";
    this.progress.hidden = true;
    if (!this.destroyed) this.updateButtons(this.getReader()?.type === "pdf");
  }
  private async translateAll() {
    if (this.bulk) {
      this.advanceGeneration();
      this.endBatch();
      this.status.textContent =
        "Translate all stopped. Completed pages remain saved.";
      return;
    }
    if (this.starting) return;
    this.starting = true;
    this.status.textContent = "Translate all: preparing PDF…";
    const intendedReader = this.getReader();
    let bound;
    try {
      bound = await this.bindAndRead("batch");
    } finally {
      this.starting = false;
    }
    if (
      !bound?.pdfDocument ||
      bound !== this.application ||
      intendedReader !== this.getReader() ||
      this.destroyed
    )
      return;
    if (
      this.instance.data.pageBulkOwner &&
      this.instance.data.pageBulkOwner !== this.owner
    ) {
      this.status.textContent =
        "Whole-document translation is already running in another panel.";
      return;
    }
    this.instance.data.pageBulkOwner = this.owner;
    const generation = this.advanceGeneration();
    const run = Symbol();
    this.bulkRun = run;
    this.bulkProgress = "Translate all: starting";
    this.visiblePageStatus = "";
    this.updateButtons(true);
    const count = bound.pdfDocument.numPages;
    this.showProgress(0, count);
    this.work = this.work
      .then(async () => {
        let completed = 0;
        try {
          for (let page = 1; page <= count; page++) {
            if (this.bulkRun !== run) break;
            this.bulkProgress = `Translate all: page ${page}/${count}`;
            this.status.textContent = [
              this.bulkProgress,
              this.visiblePageStatus,
            ]
              .filter(Boolean)
              .join(" · ");
            await this.enqueueRead(generation, page);
            if (!this.lastReadOK || generation !== this.generation) break;
            completed++;
            this.progress.value = completed;
            if (page < count && this.sentRequest)
              await Zotero.Promise.delay(250);
          }
          if (!this.destroyed && this.bulkRun === run)
            this.status.textContent =
              completed === count
                ? `Translate all complete: ${completed}/${count} pages saved.`
                : `Translate all stopped: ${completed}/${count} pages completed; saved pages retained.${this.lastReadOK || !this.lastReadError ? "" : ` Failed page: ${this.lastReadError}`}`;
        } finally {
          if (this.bulkRun === run) this.endBatch();
        }
      })
      .catch((error) => this.taskFailure(generation, error));
    await this.work;
  }
  private enqueueRead(generation: number, page?: number, mode?: PageRequest) {
    return this.instance.enqueuePageWork(() =>
      this.read(generation, page, mode),
    );
  }
  private taskFailure(generation: number, error: unknown) {
    this.lastReadOK = false;
    this.lastReadError = String(error);
    if (!this.destroyed && generation === this.generation)
      this.status.textContent = `Page operation failed: ${String(error)}. Retry Translate.`;
  }
  // Previously saved image pages have the OCR text but no PDF positions.
  // Align them locally without modifying their text or invoking a provider.
  private async restoreImagePositions(
    document: _ZoteroTypes.Reader.PDFDocumentProxy,
    record: SavedPage,
  ) {
    if (
      !record.info?.image ||
      record.source.blocks.some((b) => b.origins.some((o) => o.rects?.length))
    )
      return;
    try {
      const local = await this.loadPDFPage(document, record.source.page, false);
      const aligned = alignTranscription(record.source, local);
      for (const [i, block] of aligned.blocks.entries()) {
        record.source.blocks[i].origins = block.origins;
        record.result[i].origins = block.origins;
      }
    } catch (error) {
      // A broken text layer should not prevent reading a saved translation.
      if (!this.destroyed)
        Zotero.debug(`PDF source positions unavailable: ${String(error)}`);
    }
  }
  private async loadPDFPage(
    document: _ZoteroTypes.Reader.PDFDocumentProxy,
    number: number,
    media: boolean,
    signal?: AbortSignal,
  ): Promise<ReadingPage> {
    const cached =
      this.document === document ? this.pages.get(number) : undefined;
    if (cached && (!media || cached.rendered)) return cached.source;
    const win = (this.reader as _ZoteroTypes.ReaderInstance<"pdf">)
      ._internalReader._primaryView._iframeWindow!;
    signal?.throwIfAborted();
    const page = Components.utils.waiveXrays(
      await document.getPage(number),
    ) as _ZoteroTypes.Reader.PDFPageProxy;
    signal?.throwIfAborted();
    let source = cached?.source;
    if (!source) {
      const geometry = (await page.getTextContent()) as GeometryContent;
      signal?.throwIfAborted();
      // Text transforms use unrotated PDF user space. Work inside the native
      // crop box for layout, then restore absolute PDF coordinates for jumps.
      const [left, bottom, right, top] = page.view;
      const normalized: GeometryContent = {
        ...geometry,
        items: geometry.items.map((item) =>
          "str" in item
            ? {
                ...item,
                str: pdfRunText(item.str),
                transform: item.transform.map((value, index) =>
                  index === 4
                    ? value - left
                    : index === 5
                      ? value - bottom
                      : value,
                ),
              }
            : item,
        ),
      };
      const operators = Components.utils.waiveXrays(
        await page.getOperatorList(),
      );
      signal?.throwIfAborted();
      source = reconstructStructuredPage(
        number,
        normalized,
        operators,
        win.pdfjsLib.OPS as unknown as Record<string, number>,
        right - left,
        top - bottom,
      );
      const absolute = (rect: number[]) => [
        rect[0] + left,
        rect[1] + bottom,
        rect[2] + left,
        rect[3] + bottom,
      ];
      for (const block of source.blocks) {
        for (const origin of block.origins)
          origin.rects = origin.rects?.map(absolute);
        for (const span of block.inlineMath || [])
          span.rect = absolute(span.rect);
      }
    }
    if (media) source = await renderReadingMedia(source, page, win);
    signal?.throwIfAborted();
    if (document === this.document) {
      this.pages.set(number, { source, rendered: media });
      if (this.pages.size > 10)
        this.pages.delete(this.pages.keys().next().value!);
    }
    return source;
  }
  private async read(
    generation: number,
    requestedPage?: number,
    mode?: PageRequest,
  ) {
    if (this.destroyed || generation !== this.generation) return;
    const auto = mode === "auto";
    const fresh = mode === "refresh";
    if (auto && !this.canAutoRead()) return;
    if (auto && this.instance.data.pageBulkOwner) return this.restoreSaved();
    this.lastReadOK = false;
    this.lastReadError = "";
    this.sentRequest = false;
    const application = this.application;
    if (!application?.pdfDocument) return;
    const pageNumber =
      requestedPage ??
      (application.pdfViewer?.currentPageNumber || application.page);
    const document = application.pdfDocument;
    if (document !== this.document) {
      this.document = document;
      this.pages.clear();
      this.imagePages.clear();
      this.scanPermission = undefined;
      this.cache.clear();
    }
    const configuration = this.configuration(document);
    const controller = new AbortController();
    this.activeController = controller;
    const current = () =>
      !this.destroyed &&
      generation === this.generation &&
      application === this.application &&
      document === application.pdfDocument &&
      (!auto || this.canAutoRead()) &&
      configuration === this.configuration(document) &&
      (requestedPage !== undefined ||
        pageNumber ===
          (application.pdfViewer?.currentPageNumber || application.page));
    const visible = () =>
      current() &&
      pageNumber ===
        (application.pdfViewer?.currentPageNumber || application.page);
    let fromDisk = false;
    let preview: PageDraft | undefined;
    try {
      const serviceID = String(getPref("translateSource"));
      const translator = this.instance.data.translate.services;
      const service = translator.getServiceById(serviceID);
      if (!service || service.type !== "sentence")
        throw new Error(
          "Choose a sentence translation provider in Zotero Translation Reader settings.",
        );
      const langfrom = String(getPref("sourceLanguage"));
      const langto = String(getPref("targetLanguage"));
      if (visible() && !this.bulk)
        this.status.textContent = `Loading page ${pageNumber}…`;
      const item = Zotero.Items.get(this.reader!.itemID!);
      const storage = await pageStorageContext(item, configuration);
      if (!current()) return;
      if (storage.identity !== this.storageIdentity) {
        this.storageIdentity = storage.identity;
        this.pages.clear();
        this.imagePages.clear();
        this.cache.clear();
        if (this.draft && storage.identity !== this.draft.identity)
          this.display([], []);
      }
      const saved = fresh ? {} : await readSavedPage(storage, pageNumber);
      if (!current()) return;
      if (saved.invalid) this.cache.delete(pageNumber);
      // Both caches are scoped to the validated document and settings above.
      // Never serialize all of a page's embedded images just to make a map key.
      const record =
        saved.record ??
        (fresh || saved.invalid ? undefined : this.cache.get(pageNumber));
      if (record) {
        fromDisk = !!saved.record;
        if (!fromDisk) {
          await writeSavedPage(storage, pageNumber, record);
          if (!current()) return;
          this.cache.delete(pageNumber);
          this.cache.set(pageNumber, record);
        }
        if (visible()) {
          await this.restoreImagePositions(document, record);
          if (!visible()) return;
          ++this.savedViewEpoch;
          this.displaySaved(pageNumber, record);
        }
        this.lastReadOK = true;
        return;
      }
      if (saved.invalid && visible())
        this.status.textContent = `Page ${pageNumber}: saved cache invalid; recomputing safely.`;
      else if (visible() && !this.bulk)
        this.status.textContent = `Page ${pageNumber}: extracting structured PDF text…`;
      const retry =
        this.draft?.identity === storage.identity &&
        this.draft.source.page === pageNumber
          ? this.draft
          : undefined;
      const info: PageInfo = retry?.info ?? {
        service: serviceID,
        from: langfrom,
        to: langto,
        translatedAt: Date.now(),
      };
      const vision = !retry && getPref("usePageImages") === true;
      const extractor = vision ? imageService() : undefined;
      if (vision && !extractor)
        throw new Error("Choose an image service in Reading settings.");
      const title =
        serviceID === "codex" && getPref("usePaperTitle")
          ? String(item.parentItem?.getField("title") || "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 400)
          : "";
      const translating = () => {
        if (visible() && !this.bulk)
          this.status.textContent = `Translating page ${pageNumber}/${document.numPages} · ${this.details.label(serviceID, info)}…`;
      };
      const request = async (
        raw: string,
        pageImage?: string,
        number = pageNumber,
      ) => {
        await Zotero.Promise.delay(100);
        if (!current()) throw new Error("Page read superseded");
        if (
          pageImage &&
          (!extractor ||
            extractor !== imageService() ||
            getPref("usePageImages") !== true)
        )
          throw new Error("Image settings changed. No page image was sent.");
        const task: TranslateTask = {
          id: `page-${number}`,
          type: "custom",
          raw,
          result: "",
          audio: [],
          service: pageImage ? extractor! : serviceID,
          candidateServices: [],
          itemId: this.reader?.itemID,
          langfrom,
          langto,
          status: "waiting",
          extraTasks: [],
          signal: controller.signal,
          ...(pageImage
            ? {
                pageImage,
                imageModel: String(getPref(`imageModel.${extractor}`)).trim(),
                imageEffort: String(getPref(`imageEffort.${extractor}`)).trim(),
              }
            : title && getPref("usePaperTitle")
              ? { paperTitle: title }
              : {}),
        };
        // Providers execute in the plugin sandbox, never the custom-element window.
        this.sentRequest = true;
        await translator.runTranslationTask(task, {
          noDisplay: true,
          noCache: true,
          noCheckZoteroItemLanguage: true,
        });
        if (!current()) throw new Error("Page read superseded");
        if (task.status !== "success") throw new Error(task.result);
        if (pageImage && number === pageNumber) {
          info.image = { service: task.service };
          recordModel(info.image, task.providerInfo);
        } else if (!pageImage) recordModel(info, task.providerInfo);
        if (task.paperTitle) info.titleUsed = true;
        if (task.service === "codex") this.details.showUsage(true);
        if (task.providerInfo) translating();
        return task.result;
      };
      const transcribe = async (number: number) => {
        if (visible() && !this.bulk)
          this.status.textContent = `Reading page image ${number} · ${this.details.label(extractor!)}…`;
        const page = Components.utils.waiveXrays(
          await document.getPage(number),
        ) as _ZoteroTypes.Reader.PDFPageProxy;
        if (!current()) throw new Error("Page read superseded");
        const { image, viewport } = await renderPageImage(
          page,
          this.selectionDocument!.defaultView!,
          controller.signal,
        );
        const text = await request("Transcribe this PDF page.", image, number);
        return transcriptionPage(number, text, viewport);
      };
      const remember = (source: ReadingPage) => {
        // Only raw, unjoined OCR can be used as a neighbor. Reusing a
        // completed paragraph would append this page's sentences twice.
        this.imagePages.set(source.page, source);
        if (this.imagePages.size > 7)
          this.imagePages.delete(this.imagePages.keys().next().value!);
        return source;
      };
      const load = async (number: number): Promise<ReadingPage> => {
        if (!extractor)
          return this.loadPDFPage(document, number, true, controller.signal);
        let local: ReadingPage;
        try {
          local = await this.loadPDFPage(
            document,
            number,
            false,
            controller.signal,
          );
        } catch (error) {
          if (!current()) throw error;
          // Broken text layers must not disable reading an otherwise renderable scan.
          Zotero.debug(
            `PDF layout unavailable on page ${number}: ${String(error)}`,
          );
          local = { page: number, blocks: [] };
        }
        if (number !== pageNumber) return local;
        const raw = await transcribe(number);
        return remember(alignTranscription(raw, local));
      };
      const loadScan = async (number: number) => {
        const cached = this.imagePages.get(number);
        if (cached) return cached;
        const saved = await readSavedPage(storage, number);
        if (!current()) return;
        if (
          saved.record?.info?.image &&
          !saved.record.source.blocks.some((b) => b.continued)
        )
          return remember(saved.record.source);
        if (this.scanPermission === undefined) {
          if (
            this.reader?.tabID !== Zotero.getMainWindow().Zotero_Tabs.selectedID
          )
            return;
          const accepted = this.win.confirm(
            `Page ${number} has no usable PDF text. Allow ${this.details.label(extractor!)} to read adjacent page images to complete split paragraphs in this PDF?\n\nThis can use additional requests, including during Auto and Translate all. Cancel to keep only available text. This choice lasts until you close this reader or turn Image off.`,
          );
          if (!current()) return;
          this.scanPermission = accepted;
        }
        if (!this.scanPermission) return;
        return remember(await transcribe(number));
      };
      const reading =
        retry?.source ??
        (await completeReadingPage(
          pageNumber,
          document.numPages,
          load,
          extractor ? loadScan : undefined,
        ));
      if (!current()) return;
      const text = reading.blocks.map((block) => block.text).join("\n\n");
      if (!text) {
        // A scan can have a successful image translation and no PDF text.
        // An empty local re-read must not replace it with a blank-page marker.
        if (fresh) {
          const previous = await readSavedPage(storage, pageNumber);
          if (!current()) return;
          if (
            previous.record?.result.length ||
            this.cache.get(pageNumber)?.result.length
          )
            throw new Error(
              "The PDF has no extractable text. The saved translation was kept.",
            );
        }
        const empty = { source: reading, result: [] };
        await writeSavedPage(storage, pageNumber, empty);
        if (visible()) {
          ++this.savedViewEpoch;
          this.displaySaved(pageNumber, empty, false);
        }
        this.lastReadOK = true;
        return;
      }
      if (text.length > 60000)
        throw new Error(
          "This page exceeds the 60,000-character page translation limit.",
        );
      translating();
      const draft = retry ?? {
        identity: storage.identity,
        info,
        source: reading,
        translated: new Map<ReadingBlock, ReadingBlock>(),
      };
      let failure: string | undefined;
      let consecutiveFailures = 0;
      for (const block of reading.blocks) {
        if (draft.translated.has(block)) continue;
        if (!this.bulk)
          this.showProgress(draft.translated.size, reading.blocks.length);
        try {
          const output = await translateReadingBlock(
            block,
            langfrom,
            langto,
            request,
          );
          if (!current()) return;
          draft.translated.set(block, output);
          if (output !== block) consecutiveFailures = 0;
        } catch (error) {
          if (!current()) return;
          // Never replace a successful reading with an incomplete retranslation.
          if (visible() && !this.draft && this.result.value) throw error;
          failure = error instanceof Error ? error.message : String(error);
          // Keep reading past an isolated malformed result, but don't keep
          // sending text on a provider outage or consecutive failures.
          if (
            !(error instanceof InvalidTranslation) ||
            ++consecutiveFailures >= 2
          )
            break;
        }
      }
      if (!current()) return;
      if (failure !== undefined) {
        if (visible()) {
          ++this.savedViewEpoch;
          preview = draft;
          this.displayDraft(draft);
        }
        throw new Error(
          `Incomplete translation. ${failure} Use Retry to resume.`,
        );
      }
      const translated = reading.blocks.map(
        (block) => draft.translated.get(block)!,
      );
      info.translatedAt = Date.now();
      const completed: SavedPage = { source: reading, result: translated };
      if (validPageInfo(info) && (this.sentRequest || retry))
        completed.info = info;
      await writeSavedPage(storage, pageNumber, completed);
      if (!current()) return;
      this.cache.set(pageNumber, completed);
      if (this.cache.size > 12)
        this.cache.delete(this.cache.keys().next().value!);
      this.lastReadOK = true;
      if (visible()) {
        ++this.savedViewEpoch;
        this.displaySaved(pageNumber, completed, false, saved.invalid);
      }
    } catch (error) {
      // Promise.all may have rejected before other PDF pages finished.
      controller.abort();
      this.lastReadError = String(error);
      if (visible()) {
        this.showPageStatus(`Page ${pageNumber}: ${String(error)}`);
      }
    } finally {
      if (this.activeController === controller)
        this.activeController = undefined;
      if (!fromDisk && (this.lastReadOK || this.lastReadError) && visible()) {
        sendToPanels(
          "page-settled",
          {
            tabID: this.reader!.tabID,
            page: pageNumber,
            error: this.lastReadError,
            draft: preview,
          } satisfies PageUpdate,
          this.body,
        );
      }
      if (
        !this.destroyed &&
        generation === this.generation &&
        !this.bulk &&
        configuration !== this.configuration(document)
      )
        this.showPageStatus(
          "Translation settings changed. Click Translate to use the new settings.",
        );
    }
  }
  private stop() {
    this.clearSourceMatch();
    ++this.savedViewEpoch;
    this.markSourceJump();
    this.endBatch();
    this.advanceGeneration();
    this.selectionDocument?.removeEventListener(
      "selectionchange",
      this.onSelectionChange,
    );
    this.selectionDocument?.removeEventListener(
      `${config.addonRef}-clear-source-match`,
      this.clearSourceMatch,
    );
    for (const type of pdfInputs)
      this.selectionDocument?.removeEventListener(type, this.onPDFInput, true);
    this.selectionDocument?.defaultView?.removeEventListener(
      "unload",
      this.onReaderUnload,
    );
    this.selectionDocument = undefined;
    if (this.selectionTimer !== undefined)
      this.win.clearTimeout(this.selectionTimer);
    this.selectionTimer = undefined;
    this.navigationPage = undefined;
    this.lastPage = undefined;
    this.application?.eventBus?.off("pagechanging", this.onPageChange);
    for (const event of ["pagerendered", "scalechanging", "rotationchanging"])
      this.application?.eventBus?.off(event, this.renderSourceMatch);
    this.application = undefined;
    this.reader = undefined;
    this.contextReader = undefined;
    this.cache.clear();
    this.pages.clear();
    this.imagePages.clear();
    this.scanPermission = undefined;
    this.document = undefined;
    this.display([], []);
    this.status.textContent = "Off.";
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    unregisterPrefObserver(this.autoObserver);
    unregisterPrefObserver(this.accountObserver);
    for (const observer of this.imageObservers)
      unregisterPrefObserver(observer);
    this.details.destroy();
    this.visibilityObserver.disconnect();
    delete this.body.dataset.personalReader;
    this.stop();
    for (const { element, type, listener } of this.listeners)
      element.removeEventListener(type, listener);
    this.listeners = [];
    this.win.removeEventListener("unload", this.onUnload);
  }
}
