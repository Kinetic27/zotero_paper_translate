import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { getCodexModelCatalog, subscribeCodexAuthState } from "./codex";
import type { CodexModel } from "./codexHttp";

export function bindImagePreferences(
  root: Element,
  loadCatalog = getCodexModelCatalog,
) {
  const select = (name: string) =>
    root.querySelector<HTMLSelectElement>(`#${config.addonRef}-${name}`)!;
  const service = select("imageService");
  const model = select("imageModel");
  const effort = select("imageEffort");
  const override = root.querySelector<HTMLInputElement>(
    `#${config.addonRef}-imageModelOverride`,
  )!;
  const status = root.querySelector(`#${config.addonRef}-imageStatus`)!;
  const doc = root.ownerDocument!;
  void doc.l10n
    ?.formatValue(`${config.addonRef}-pref-reading-imageUseService`)
    .then((placeholder) => {
      if (placeholder) override.placeholder = placeholder;
    });
  let models: CodexModel[] = [];
  let pending: AbortController | undefined;

  function fill(
    control: HTMLSelectElement,
    choices: { value: string; label: string }[],
    value: string,
  ) {
    // Keep the localized automatic/default option from preferences.xhtml.
    control.replaceChildren(control.options[0]);
    const unavailable = value && !choices.some((item) => item.value === value);
    if (unavailable) {
      choices.push({
        value,
        label: getString("service-codex-unavailable", { args: { value } }),
      });
    }
    for (const item of choices) {
      const option = doc.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "option",
      ) as HTMLOptionElement;
      option.value = item.value;
      option.textContent = item.label;
      option.disabled = !!unavailable && item.value === value;
      control.appendChild(option);
    }
    control.value = value;
  }

  function showEfforts(modelChanged = false) {
    const selected = model.value
      ? models.find((item) => item.id === model.value)
      : models[0];
    const levels =
      service.value === "codex"
        ? selected?.reasoningEfforts || []
        : ["low", "medium", "high"];
    const key = `imageEffort.${service.value}`;
    let value = String(getPref(key) || "");
    if (modelChanged && value && !levels.includes(value)) {
      value = "";
      setPref(key, value);
    }
    fill(
      effort,
      levels.map((level) => ({ value: level, label: level })),
      value,
    );
    effort.disabled = !levels.length && !value;
  }

  async function refresh() {
    pending?.abort();
    const codex = service.value === "codex";
    model.hidden = !codex;
    override.hidden = codex;
    status.textContent = "";
    if (!codex) {
      override.value = String(getPref(`imageModel.${service.value}`) || "");
      showEfforts();
      return;
    }

    const active = new AbortController();
    pending = active;
    fill(model, [], String(getPref("imageModel.codex") || ""));
    fill(effort, [], String(getPref("imageEffort.codex") || ""));
    model.disabled = effort.disabled = true;
    status.textContent = getString("service-codex-loading");
    models = [];
    let message = "";
    try {
      const catalog = await loadCatalog(active.signal);
      if (active.signal.aborted) return;
      models = catalog.filter((item) => item.supportsImage);
      if (!catalog.length) message = getString("service-codex-signin-required");
      else if (!models.length)
        message = getString("service-codex-loaded", { args: { count: 0 } });
    } catch (error) {
      if (active.signal.aborted) return;
      message =
        error instanceof Error
          ? error.message
          : getString("service-codex-selection-invalid");
    }
    status.textContent = message;
    fill(
      model,
      models.map(({ id, name }) => ({
        value: id,
        label: id === name ? id : `${name} (${id})`,
      })),
      String(getPref("imageModel.codex") || ""),
    );
    model.disabled = !models.length;
    showEfforts();
  }

  service.value = String(getPref("imageService"));
  service.addEventListener("change", () => {
    if (service.value === getPref("imageService")) return;
    setPref("usePageImages", false);
    setPref("imageService", service.value);
    void refresh();
  });
  override.addEventListener("change", () => {
    override.value = override.value.trim();
    setPref(`imageModel.${service.value}`, override.value);
  });
  model.addEventListener("change", () => {
    setPref("imageModel.codex", model.value);
    showEfforts(true);
  });
  effort.addEventListener("change", () => {
    setPref(`imageEffort.${service.value}`, effort.value);
  });
  const unsubscribe = subscribeCodexAuthState(() => {
    if (service.value === "codex") void refresh();
  });
  void refresh();
  return () => {
    pending?.abort();
    unsubscribe();
  };
}
