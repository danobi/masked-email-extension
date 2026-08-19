const tokenInput = document.querySelector("#token");
const savedIndicator = document.querySelector("#saved");
const toggleButton = document.querySelector("#toggle-token");
let savedTimer = null;

const EYE_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

toggleButton.innerHTML = EYE_ICON;
toggleButton.addEventListener("click", () => {
  const show = tokenInput.type === "password";
  tokenInput.type = show ? "text" : "password";
  toggleButton.innerHTML = show ? EYE_OFF_ICON : EYE_ICON;
  toggleButton.title = show ? "Hide token" : "Show token";
});

const apiHostInput = document.querySelector("#api-host");

// Store the currently selected settings using browser.storage.local.
function storeSettings() {
  browser.storage.local.set({
    token: tokenInput.value,
    apiHost: apiHostInput.value.trim()
  }).then(() => {
    savedIndicator.hidden = false;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      savedIndicator.hidden = true;
    }, 1500);
  }, onError);
}

// Update the options UI with the settings values retrieved from storage,
// or the default settings if the stored settings are empty.
function updateUI(restoredSettings) {
  tokenInput.value = restoredSettings.token || "";
  apiHostInput.value = restoredSettings.apiHost || "";
}

function onError(e) {
  console.error(e);
}

// On opening the options page, fetch stored settings and update the UI with them.
const gettingStoredSettings = browser.storage.local.get();
gettingStoredSettings.then(updateUI, onError);

// On blur, save the currently selected settings.
tokenInput.addEventListener("blur", storeSettings);
apiHostInput.addEventListener("blur", storeSettings);
