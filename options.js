const DEFAULTS = {
  groups: {
    "github-prs": {
      enabled: true,
      queries: [
        "is:pr is:open review-requested:@me",
        "is:pr is:open assignee:@me",
        "is:pr is:open mentions:@me",
        "is:pr is:open author:@me"
      ],
      groupTitle: "GitHub PRs",
      groupColor: "blue",
      sortOrder: "oldest",
      maxAge: 0,
      maxAgeUnit: "months",
      pollMinutes: 5,
      closeMissing: true
    }
  }
};

let loadedConfig = DEFAULTS;

async function loadOptions() {
  const { cfg } = await browser.storage.local.get("cfg");
  const config = cfg || DEFAULTS;
  loadedConfig = config;

  // Load GitHub PRs configuration
  const githubConfig = config.groups?.["github-prs"] || DEFAULTS.groups["github-prs"];

  document.getElementById("github-prs-enabled").checked = githubConfig.enabled !== false;
  const provider = window.LiveTabGroupsProviders["github-prs"];
  const hasQueries = Array.isArray(githubConfig.queries) || githubConfig.query !== undefined;
  document.getElementById("github-prs-queries").value = provider.getQueries(
    hasQueries ? githubConfig : DEFAULTS.groups["github-prs"]
  ).join("\n");

  document.getElementById("github-prs-groupTitle").value = githubConfig.groupTitle || "";
  document.getElementById("github-prs-groupColor").value = githubConfig.groupColor || "blue";
  document.getElementById("github-prs-sortOrder").value = githubConfig.sortOrder || "oldest";
  document.getElementById("github-prs-maxAge").value = githubConfig.maxAge || 0;
  document.getElementById("github-prs-maxAgeUnit").value = githubConfig.maxAgeUnit || "months";
  document.getElementById("github-prs-pollMinutes").value = githubConfig.pollMinutes || 5;
  document.getElementById("github-prs-closeMissing").checked = githubConfig.closeMissing !== false;
}

async function saveOptions() {
  const cfg = {
    ...loadedConfig,
    groups: {
      ...loadedConfig.groups,
      "github-prs": {
        enabled: document.getElementById("github-prs-enabled").checked,
        queries: document.getElementById("github-prs-queries").value.split("\n")
          .map(query => query.trim()).filter(Boolean),
        groupTitle: document.getElementById("github-prs-groupTitle").value.trim() || "GitHub PRs",
        groupColor: document.getElementById("github-prs-groupColor").value,
        sortOrder: document.getElementById("github-prs-sortOrder").value,
        maxAge: Math.max(0, parseInt(document.getElementById("github-prs-maxAge").value || "0", 10) || 0),
        maxAgeUnit: document.getElementById("github-prs-maxAgeUnit").value,
        pollMinutes: Math.max(1, parseInt(document.getElementById("github-prs-pollMinutes").value || "5", 10)),
        closeMissing: document.getElementById("github-prs-closeMissing").checked
      }
    }
  };

  await browser.storage.local.set({ cfg });
  loadedConfig = cfg;

  // Clear and recreate alarms
  for (const [providerId, config] of Object.entries(cfg.groups)) {
    await browser.alarms.clear(`sync-${providerId}`);
    if (config.enabled) {
      await browser.alarms.create(`sync-${providerId}`, { periodInMinutes: config.pollMinutes });
    }
  }
}

async function autoSave() {
  try {
    await saveOptions();
  } catch (error) {
    showStatus(`Could not save settings: ${error.message}`, true);
  }
}

function showStatus(message, isError = false) {
  const statusEl = document.getElementById("syncStatus");
  statusEl.textContent = message;
  statusEl.className = "status-message " + (isError ? "error" : "success");
  statusEl.style.display = "block";

  clearTimeout(showStatus.timeout);
  if (!isError) {
    showStatus.timeout = setTimeout(() => {
      statusEl.style.display = "none";
    }, 3000);
  }
}

async function syncNow() {
  const button = document.getElementById("syncNow");
  button.disabled = true;
  button.textContent = "Syncing...";

  try {
    // Send message to background script to trigger sync
    await saveOptions();
    const result = await browser.runtime.sendMessage({ action: "syncNow" });
    if (!result?.success) {
      throw new Error(result?.error || "The background script did not return a sync result.");
    }
    showStatus(result.message);
  } catch (error) {
    showStatus(`Sync failed: ${error.message}`, true);
    console.error("Sync error:", error);
  } finally {
    button.disabled = false;
    button.textContent = "Sync Now";
  }
}

// Set up event listeners
document.addEventListener("DOMContentLoaded", async () => {
  try {
    await loadOptions();
  } catch (error) {
    showStatus(`Could not load settings: ${error.message}`, true);
    return;
  }

  // Auto-save on any change
  const inputs = [
    "github-prs-enabled",
    "github-prs-queries",
    "github-prs-groupTitle",
    "github-prs-groupColor",
    "github-prs-sortOrder",
    "github-prs-maxAge",
    "github-prs-maxAgeUnit",
    "github-prs-pollMinutes",
    "github-prs-closeMissing"
  ];

  inputs.forEach(id => {
    const element = document.getElementById(id);
    if (element) {
      element.addEventListener("change", autoSave);
      // Also save on input for text fields (more responsive)
      if (element.type === "text" || element.type === "password" || element.tagName === "TEXTAREA") {
        element.addEventListener("input", debounce(autoSave, 500));
      }
    }
  });

  document.getElementById("syncNow").addEventListener("click", syncNow);
});

// Debounce helper for auto-save
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}
