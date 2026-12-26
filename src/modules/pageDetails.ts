import type { ProviderInfo, UsageWindow } from "../utils/task";
import { validModel, type ModelInfo, type PageInfo } from "./pageStorage";
import type { TranslationServices } from "./services";

// Only copy allowlisted presentation fields. A nonstandard model name must
// never prevent saving the actual translation or leak a custom URL or key.
export function recordModel(
  info: ModelInfo & { mixed?: boolean },
  provider?: ProviderInfo,
) {
  if (!provider || info.mixed) return;
  const model = provider.model.trim();
  if (info.model && (info.model !== model || info.effort !== provider.effort)) {
    delete info.model;
    delete info.modelName;
    delete info.effort;
    info.mixed = true;
    return;
  }
  if (!validModel({ ...info, model })) return;
  info.model = model;
  const name = provider.modelName?.trim();
  if (name && name !== model && validModel({ ...info, modelName: name }))
    info.modelName = name;
  if (provider.effort && validModel({ ...info, effort: provider.effort }))
    info.effort = provider.effort;
}

function modelLabel(info?: ModelInfo & { mixed?: boolean }) {
  if (info?.mixed) return "Multiple models or settings";
  if (!info?.model) return "";
  return [info.modelName || info.model, info.effort]
    .filter(Boolean)
    .join(" · ");
}

function windowLabel(window: UsageWindow, name: string) {
  const minutes = window.windowMinutes;
  if (!minutes) return name;
  if (minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

/** The disclosure stays independent of transient reader and batch messages. */
export class PageDetails {
  private history: HTMLElement;
  private limits: HTMLElement;
  private usage: HTMLElement;
  private summary: HTMLElement;
  private expiry?: number;

  constructor(
    private body: HTMLElement,
    private services: TranslationServices,
  ) {
    this.history = body.querySelector(".page-history")!;
    this.limits = body.querySelector(".page-limits")!;
    this.usage = body.querySelector(".page-usage")!;
    this.summary = body.querySelector(".page-details summary")!;
  }

  label(service: string, info?: ModelInfo) {
    const name = this.services.getServiceNameByID(
      info?.service || service,
      false,
    );
    return [name, modelLabel(info)].filter(Boolean).join(" · ");
  }

  show(
    service: string,
    info?: PageInfo,
    state?: "saved" | "cached" | "partial",
    continuation?: number[],
  ) {
    const details = [this.label(service, info)];
    if (info) {
      if (info.modelName) details.push(`Model ID: ${info.model}`);
      details.push(
        `${info.from} → ${info.to} · ${info.image ? `AI page image: ${this.label(info.image.service, info.image)}` : "PDF text"}`,
      );
      if (info.service === "codex")
        details.push(
          info.titleUsed ? "Paper title included" : "No title context",
        );
      if (state !== "partial")
        details.push(
          `Translated: ${new Date(info.translatedAt).toLocaleString()}`,
        );
    } else if (state) details.push("Translation details were not recorded.");
    if (continuation && continuation.length > 1)
      details.push(
        `Includes continuation from pages ${continuation.join(", ")}`,
      );
    if (state === "cached")
      details.push("Opened a saved copy. No new translation request.");
    if (state === "partial")
      details.push("Incomplete · Retry sends only unfinished paragraphs.");
    this.history.textContent = details.join("\n");
    this.summary.title = this.history.textContent;
    this.showUsage(service === "codex" || info?.image?.service === "codex");
  }

  showUsage(enabled: boolean) {
    this.destroy();
    const observation = enabled && this.services.codexLimits;
    this.usage.textContent = "";
    this.limits.textContent = "";
    this.usage.removeAttribute("title");
    if (!observation) return;
    const { usage, at } = observation;
    const lines: string[] = [],
      short: string[] = [];
    const now = Date.now();
    let expires = at + 15 * 60_000;
    if (expires <= now) return;
    for (const key of ["primary", "secondary"] as const) {
      const window = usage[key];
      if (!window) continue;
      const reset = window.resetAt && window.resetAt * 1000;
      if (reset && reset <= now) continue;
      if (reset) expires = Math.min(expires, reset);
      const left = Math.floor(100 - window.usedPercent);
      const label = `${windowLabel(window, key)} ${left === 0 && window.usedPercent < 100 ? "<1" : left}%`;
      short.push(label);
      lines.push(
        `${label} left${reset ? ` · resets ${new Date(reset).toLocaleString()}` : ""}`,
      );
    }
    if (!short.length) return;
    this.usage.textContent = short.join(" · ") + " left";
    this.limits.textContent = `Codex limits · ${new Date(at).toLocaleTimeString()}\n${lines.join("\n")}`;
    this.usage.title = this.limits.textContent;
    this.expiry = this.body.ownerDocument.defaultView!.setTimeout(
      () => this.showUsage(true),
      expires - now,
    );
  }

  destroy() {
    if (this.expiry !== undefined)
      this.body.ownerDocument.defaultView?.clearTimeout(this.expiry);
    this.expiry = undefined;
  }
}
