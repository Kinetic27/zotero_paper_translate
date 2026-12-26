import { config, homepage } from "../../package.json";
import { LANG_CODE } from "../utils/config";
import { getString } from "../utils/locale";
import {
  getPref,
  setPref,
  registerPrefObserver,
  unregisterPrefObserver,
} from "../utils/prefs";
import { getServiceSecret, setServiceSecret } from "../utils/secret";
import { createServiceSettingsDialog } from "../utils";
import { services } from "./services";
import { bindImagePreferences } from "./imagePreferences";
import {
  getReaderFontSize,
  setReaderFontSize,
  getReaderLineHeight,
  setReaderLineHeight,
} from "../utils/readerSettings";

export function registerPrefsWindow() {
  Zotero.PreferencePanes.register({
    pluginID: config.addonID,
    src: rootURI + "chrome/content/preferences.xhtml",
    label: getString("pref-title"),
    image: `chrome://${config.addonRef}/content/icons/favicon.png`,
    helpURL: homepage,
  });
}

export function registerPrefsScripts(window: Window) {
  addon.data.prefs.window = window;
  const doc = window.document;
  const observers: symbol[] = [];
  for (const key of ["autoTranslatePage", "usePaperTitle"] as const) {
    const input = doc.getElementById(makeId(key)) as HTMLInputElement;
    const update = () => {
      input.checked = getPref(key) === true;
    };
    update();
    input.addEventListener("change", () => setPref(key, input.checked));
    observers.push(registerPrefObserver(key, update));
  }

  const typography = [
    ["fontSize", getReaderFontSize, setReaderFontSize],
    ["lineHeight", getReaderLineHeight, setReaderLineHeight],
  ] as const;
  const updateTypography = () => {
    for (const [id, get] of typography) {
      const input = doc.getElementById(makeId(id)) as HTMLInputElement | null;
      if (input) input.value = String(get());
    }
  };
  for (const [id, get, set] of typography) {
    const input = doc.getElementById(makeId(id)) as HTMLInputElement;
    input.value = String(get());
    input.addEventListener("change", () => {
      set(input.valueAsNumber);
      input.value = String(get());
    });
  }
  ztoolkit.UI.replaceElement(
    {
      tag: "menulist",
      id: makeId("sentenceServices"),
      attributes: {
        value: getPref("translateSource") as string,
        native: "true",
      },
      listeners: [
        {
          type: "command",
          listener: (event: Event) => {
            setPref(
              "translateSource",
              (event.currentTarget as XUL.MenuList).value,
            );
            addon.hooks.onReaderTabPanelRefresh();
          },
        },
      ],
      children: [
        {
          tag: "menupopup",
          children: services
            .getAllServicesWithType("sentence")
            .map((service) => ({
              tag: "menuitem",
              attributes: {
                label: services.getServiceNameByID(service.id),
                value: service.id,
              },
            })),
        },
      ],
    },
    doc.getElementById(makeId("sentenceServices-placeholder"))!,
  );

  for (const [id, preference] of [
    ["langfrom", "sourceLanguage"],
    ["langto", "targetLanguage"],
  ] as const) {
    ztoolkit.UI.replaceElement(
      {
        tag: "menulist",
        id: makeId(id),
        attributes: {
          value: getPref(preference) as string,
          native: "true",
        },
        listeners: [
          {
            type: "command",
            listener: (event: Event) => {
              setPref(preference, (event.currentTarget as XUL.MenuList).value);
              addon.hooks.onReaderTabPanelRefresh();
            },
          },
        ],
        styles: { maxWidth: "250px" },
        children: [
          {
            tag: "menupopup",
            children: LANG_CODE.map((language) => ({
              tag: "menuitem",
              attributes: { label: language.name, value: language.code },
            })),
          },
        ],
      },
      doc.getElementById(makeId(`${id}-placeholder`))!,
    );
    const menu = doc.querySelector<XUL.MenuList>(`#${makeId(id)}`)!;
    observers.push(
      registerPrefObserver(preference, () => {
        menu.value = String(getPref(preference));
      }),
    );
  }

  const serviceMenu = doc.querySelector<XUL.MenuList>(
    `#${makeId("sentenceServices")}`,
  )!;
  const secret = doc.getElementById(
    makeId("sentenceServicesSecret"),
  ) as HTMLInputElement;
  const label = doc.querySelector<HTMLElement>(
    `label[control="${secret.id}"]`,
  )!;
  const url = doc.getElementById(makeId("googleURL")) as HTMLInputElement;
  const urlLabel = doc.querySelector<HTMLElement>(
    `label[control="${url.id}"]`,
  )!;
  const urlError = doc.getElementById(makeId("googleURLError"))!;
  const hints = doc.getElementById(makeId("sentenceServicesHint"))!;
  const status = doc.querySelector<XUL.Button>(
    `#${makeId("sentenceServicesStatus")}`,
  )!;
  let owner: string | undefined;
  let activeInput: HTMLInputElement | undefined;
  url.addEventListener("input", () => {
    urlError.textContent = "";
  });
  for (const input of [secret, url]) {
    input.addEventListener("blur", () => {
      if (!owner || input !== activeInput) return;
      input.value = input.value.trim();
      if (input === url) {
        urlError.textContent = url.validationMessage;
        if (!url.validity.valid) return;
      }
      if (input.value !== getServiceSecret(owner))
        setServiceSecret(owner, input.value);
    });
  }

  const updateService = () => {
    const serviceId = getPref("translateSource") as string;
    const service = services.getServiceById(serviceId);
    // Save a focused edit to its original service before a reader-side switch.
    if (owner !== serviceId) activeInput?.blur();
    serviceMenu.value = serviceId;
    const isGoogle = serviceId === "google" || serviceId === "googleapi";
    const needsKey =
      !isGoogle && (!!service?.defaultSecret || !!service?.secretValidator);
    owner = serviceId;
    activeInput = isGoogle ? url : needsKey ? secret : undefined;
    secret.value = needsKey ? getServiceSecret(serviceId) : "";
    secret.hidden = label.hidden = !needsKey;
    url.value = isGoogle ? getServiceSecret(serviceId) : "";
    url.hidden = urlLabel.hidden = !isGoogle;
    urlError.textContent = url.validationMessage;
    const hint = needsKey
      ? "apiKey"
      : serviceId === "codex"
        ? "login"
        : serviceId === "deeplx"
          ? "endpoint"
          : "noKey";
    for (const span of Array.from(
      hints.querySelectorAll("span"),
    ) as HTMLElement[]) {
      span.hidden = !span.dataset.l10nId?.endsWith(`pref-service-${hint}`);
    }
    status.hidden = !service?.config;
    status.onclick = null;
    if (service?.config) {
      status.label = getString("service-dialog-config");
      status.onclick = () => {
        void createServiceSettingsDialog(service);
      };
    }
  };
  updateService();
  const releaseImagePreferences = bindImagePreferences(
    doc.getElementById(makeId("imagePreferences"))!,
  );
  observers.push(
    ...typography.map(([id]) => registerPrefObserver(id, updateTypography)),
    registerPrefObserver("translateSource", updateService),
  );
  window.addEventListener(
    "unload",
    () => {
      releaseImagePreferences();
      for (const observer of observers) unregisterPrefObserver(observer);
    },
    { once: true },
  );
}

function makeId(type: string) {
  return `${config.addonRef}-${type}`;
}
