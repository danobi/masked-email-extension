const defaultApiHost = "api.fastmail.com";
const maskedEmailCap = "https://www.fastmail.com/dev/maskedemail";

const setupSection = document.querySelector("#setup");
const generateSection = document.querySelector("#generate-section");
const listSection = document.querySelector("#list-section");
const input = document.querySelector("#description-input");
const button = document.querySelector("#generate-button");
const buttonLabel = button.querySelector(".btn-label");
const buttonSpinner = button.querySelector(".spinner");
const result = document.querySelector("#result");
const listEl = document.querySelector("#email-list");
const listCount = document.querySelector("#list-count");
const searchInput = document.querySelector("#search-input");

const COPY_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const CHECK_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

let apiInfoPromise = null;

async function getSettings() {
  const stored = await browser.storage.local.get(["token", "apiHost"]);
  const host = String(stored.apiHost || "")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  return { token: stored.token, host: host || defaultApiHost };
}

function requestHeaders(token) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

async function fetchSession({ token, host }) {
  const response = await fetch(`https://${host}/jmap/session`, {
    headers: requestHeaders(token),
  });
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "invalid API token"
        : `session request failed (HTTP ${response.status})`
    );
  }
  const session = await response.json();
  const accountId = session.primaryAccounts[maskedEmailCap];
  if (!accountId) {
    throw new Error("token is missing the Masked Email scope");
  }
  // With a custom host, keep API calls on that host too — the session
  // document may point at a different (slower) datacenter
  let apiUrl = session.apiUrl;
  if (host !== defaultApiHost) {
    const url = new URL(apiUrl);
    url.host = host;
    apiUrl = url.href;
  }
  return { apiUrl, accountId, token, host };
}

// The session rarely changes, so cache apiUrl/accountId in storage and skip
// the session round trip entirely on later popups. `refresh` forces a
// re-fetch when a cached session turns out to be stale.
function getApiInfo(settings, refresh = false) {
  if (refresh || !apiInfoPromise) {
    apiInfoPromise = (async () => {
      if (!refresh) {
        const stored = (await browser.storage.local.get("apiInfo")).apiInfo;
        if (stored && stored.token === settings.token && stored.host === settings.host) {
          return { ...stored, cached: true };
        }
      }
      const info = await fetchSession(settings);
      browser.storage.local.set({ apiInfo: info });
      return info;
    })().catch((err) => {
      apiInfoPromise = null;
      throw err;
    });
  }
  return apiInfoPromise;
}

function postJmap(info, method, params) {
  return fetch(info.apiUrl, {
    method: "POST",
    headers: requestHeaders(info.token),
    body: JSON.stringify({
      using: ["urn:ietf:params:jmap:core", maskedEmailCap],
      methodCalls: [[method, { accountId: info.accountId, ...params }, "0"]],
    }),
  });
}

// Run a single JMAP method call and return its response arguments
async function jmapCall(method, params) {
  const t0 = performance.now();
  const settings = await getSettings();
  const t1 = performance.now();
  let info = await getApiInfo(settings);
  const t2 = performance.now();
  let response = await postJmap(info, method, params);
  let retried = false;

  // A cached session can go stale (rotated token scope, moved apiUrl) —
  // re-fetch it once and retry
  if (!response.ok && info.cached && [401, 404, 410].includes(response.status)) {
    retried = true;
    info = await getApiInfo(settings, true);
    response = await postJmap(info, method, params);
  }

  const t3 = performance.now();
  console.log(
    `Masked Email timing: ${method} — storage ${Math.round(t1 - t0)}ms, ` +
      `session ${Math.round(t2 - t1)}ms (${info.cached ? "cached" : "fetched"}), ` +
      `request ${Math.round(t3 - t2)}ms${retried ? " (RETRIED after stale session)" : ""}, ` +
      `total ${Math.round(t3 - t0)}ms`
  );

  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "invalid API token"
        : `request failed (HTTP ${response.status})`
    );
  }

  const data = await response.json();
  const [name, args] = data.methodResponses[0];
  if (name === "error") {
    throw new Error(args.description || args.type || "unknown JMAP error");
  }
  return args;
}

async function copyToClipboard(text) {
  try {
    // Race a timeout so a stalled clipboard API can't wedge the popup
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise((_, reject) => setTimeout(reject, 1000)),
    ]);
    return true;
  } catch (e) {
    return false;
  }
}

function setBusy(busy) {
  button.disabled = busy;
  input.disabled = busy;
  buttonLabel.hidden = busy;
  buttonSpinner.hidden = !busy;
}

function showError(message) {
  result.hidden = false;
  result.className = "result error";
  result.textContent = message;
}

function showSuccess(email, copiedPromise) {
  result.hidden = false;
  result.className = "result success";
  result.textContent = "";

  const emailEl = document.createElement("div");
  emailEl.className = "result-email";
  emailEl.textContent = email;
  emailEl.title = "Click to copy";

  const status = document.createElement("div");
  status.className = "result-status";
  const setStatus = (state) => {
    status.classList.toggle("copy-failed", state === false);
    if (state === "pending") {
      status.textContent = "Copying…";
    } else if (state) {
      status.innerHTML = `${CHECK_ICON} Copied to clipboard`;
    } else {
      status.textContent = "Couldn't copy automatically — click the address";
    }
  };
  setStatus("pending");
  copiedPromise.then(setStatus);

  emailEl.addEventListener("click", async () => {
    setStatus(await copyToClipboard(email));
  });

  const row = document.createElement("div");
  row.className = "result-row";
  row.append(emailEl, makeCopyButton(email, setStatus));
  result.append(row, status);
}

function makeCopyButton(email, onResult) {
  const copyButton = document.createElement("button");
  copyButton.className = "copy-button";
  copyButton.title = "Copy address";
  copyButton.innerHTML = COPY_ICON;

  let revertTimer = null;
  copyButton.addEventListener("click", async () => {
    const copied = await copyToClipboard(email);
    if (onResult) {
      onResult(copied);
    }
    if (copied) {
      copyButton.classList.add("copied");
      copyButton.innerHTML = CHECK_ICON;
      clearTimeout(revertTimer);
      revertTimer = setTimeout(() => {
        copyButton.classList.remove("copied");
        copyButton.innerHTML = COPY_ICON;
      }, 1200);
    }
  });

  return copyButton;
}

let allEmails = [];

function normalizeDomain(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

// True if this alias belongs to the site the popup was opened on
function matchesCurrentSite(item) {
  if (!currentDomain) {
    return false;
  }
  const domain = normalizeDomain(currentDomain);
  return (
    normalizeDomain(item.forDomain) === domain ||
    normalizeDomain(item.description) === domain
  );
}

function applyFilter() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = query
    ? allEmails.filter((item) =>
        (item.description || "").toLowerCase().includes(query) ||
        (item.forDomain || "").toLowerCase().includes(query) ||
        (item.email || "").toLowerCase().includes(query)
      )
    : allEmails;
  // Aliases for the current site first, then newest first
  const sorted = [...filtered].sort(
    (a, b) =>
      matchesCurrentSite(b) - matchesCurrentSite(a) ||
      new Date(b.createdAt) - new Date(a.createdAt)
  );
  renderList(sorted, query);
}

function timeAgo(iso) {
  const days = Math.floor((Date.now() - new Date(iso)) / 86400000);
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function renderList(emails, query) {
  listEl.textContent = "";
  listCount.hidden = allEmails.length === 0;
  listCount.textContent = query
    ? `${emails.length}/${allEmails.length}`
    : allEmails.length;

  if (emails.length === 0) {
    const empty = document.createElement("div");
    empty.className = "list-status";
    empty.textContent = query
      ? `No matches for “${searchInput.value.trim()}”`
      : "No masked emails yet.";
    listEl.append(empty);
    return;
  }

  for (const item of emails) {
    const row = document.createElement("div");
    row.className = "email-row";
    const isSiteMatch = matchesCurrentSite(item);
    if (isSiteMatch) {
      row.classList.add("site-match");
    }
    const titleParts = [];
    if (item.forDomain) {
      titleParts.push(`For ${item.forDomain}`);
    }
    if (item.createdAt) {
      titleParts.push(`Created ${new Date(item.createdAt).toLocaleDateString()}`);
    }
    titleParts.push(
      item.lastMessageAt
        ? `Last message ${new Date(item.lastMessageAt).toLocaleDateString()}`
        : "No messages received yet"
    );
    row.title = titleParts.join("\n");

    const info = document.createElement("div");
    info.className = "email-row-info";

    const desc = document.createElement("div");
    desc.className = "email-row-desc";
    const descText = document.createElement("span");
    descText.className = "desc-text";
    const label = item.description || item.forDomain;
    if (label) {
      descText.textContent = label;
    } else {
      descText.textContent = "No description";
      desc.classList.add("placeholder");
    }
    desc.append(descText);
    if (isSiteMatch) {
      const siteTag = document.createElement("span");
      siteTag.className = "tag tag-site";
      siteTag.textContent = "this site";
      desc.append(siteTag);
    }
    if (item.state !== "enabled") {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = item.state;
      desc.append(tag);
    }
    if (item.lastMessageAt) {
      const lastUsed = document.createElement("span");
      lastUsed.className = "last-used";
      lastUsed.textContent = timeAgo(item.lastMessageAt);
      desc.append(lastUsed);
    }

    const addr = document.createElement("div");
    addr.className = "email-row-addr";
    addr.textContent = item.email;

    info.append(desc, addr);
    row.append(info, makeCopyButton(item.email));
    listEl.append(row);
  }
}

function setListStatus(message) {
  listEl.textContent = "";
  const status = document.createElement("div");
  status.className = "list-status";
  status.textContent = message;
  listEl.append(status);
}

async function loadEmails() {
  try {
    const res = await jmapCall("MaskedEmail/get", { ids: null });
    allEmails = (res.list || []).filter(
      (item) =>
        item.state !== "deleted" &&
        // Hide bare pending aliases — leftovers from the old spare-alias
        // feature; Fastmail auto-deletes them within 24h
        !(item.state === "pending" && !item.description && !item.forDomain)
    );
    searchInput.hidden = allEmails.length === 0;
    applyFilter();
  } catch (err) {
    setListStatus(`Couldn't load emails: ${err.message}`);
  }
}

// Domain of the site the popup was opened on, used to pre-fill the
// description and to set forDomain on created aliases
let currentDomain = null;

async function prefillFromTab() {
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0] && tabs[0].url;
    if (!url) {
      console.warn("Masked Email: no tab URL — activeTab permission not granted? Reload the add-on.");
      return;
    }
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return;
    }
    currentDomain = parsed.hostname.replace(/^www\./, "");
    if (!input.value) {
      input.value = currentDomain;
      input.select();
    }
  } catch (e) {
    // No tab access (e.g. privileged page) — leave the field empty
  }
}

async function generate() {
  if (button.disabled) {
    return;
  }

  setBusy(true);
  result.hidden = true;

  const createArgs = {
    state: "enabled",
    description: input.value.trim(),
  };
  if (currentDomain) {
    createArgs.forDomain = currentDomain;
  }

  try {
    const res = await jmapCall("MaskedEmail/set", {
      create: { "masked-email-extension": createArgs },
    });
    const created = res.created && res.created["masked-email-extension"];
    if (!created) {
      const notCreated = res.notCreated && res.notCreated["masked-email-extension"];
      throw new Error(
        (notCreated && (notCreated.description || notCreated.type)) || "creation failed"
      );
    }
    const item = { ...createArgs, ...created };

    // Show the result right away; the clipboard status fills in when the
    // write resolves
    showSuccess(item.email, copyToClipboard(item.email));
    input.value = "";

    // Add to the list locally instead of re-fetching everything
    allEmails.unshift(item);
    searchInput.hidden = false;
    applyFilter();
  } catch (err) {
    showError(`Failed to create masked email: ${err.message}`);
  } finally {
    setBusy(false);
  }
}

async function init() {
  // Clean up the record left by the removed spare-alias feature; the alias
  // itself is auto-deleted by Fastmail
  browser.storage.local.remove("spare");

  const { token } = await getSettings();
  if (!token) {
    setupSection.hidden = false;
    generateSection.hidden = true;
    listSection.hidden = true;
    return;
  }

  input.focus();
  // Resolve the current site first (a fast tabs.query) so the initial list
  // render can pin this site's aliases to the top
  await prefillFromTab();
  loadEmails();
}

button.addEventListener("click", generate);
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    generate();
  }
});
searchInput.addEventListener("input", applyFilter);
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && searchInput.value) {
    searchInput.value = "";
    applyFilter();
    event.preventDefault();
  }
});
document.querySelector("#open-settings").addEventListener("click", () => {
  browser.runtime.openOptionsPage();
  window.close();
});

init();
