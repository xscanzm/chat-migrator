const SUPPORTED_HOSTS = ['chatglm.cn', 'chat.deepseek.com', 'doubao.com', 'kimi.com', 'moonshot.cn', 'kimi.moonshot.cn', 'qianwen.com'];

function isSupportedUrl(url) {
  if (!url) return false;

  try {
    const host = new URL(url).hostname;
    return SUPPORTED_HOSTS.some((item) => host.includes(item));
  } catch {
    return false;
  }
}

async function syncSidePanel(tabId, url) {
  if (!tabId) return;

  await chrome.sidePanel.setOptions({
    tabId,
    path: 'sidepanel.html',
    enabled: true,
  });

  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  if (!isSupportedUrl(url)) {
    return;
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId);
  await syncSidePanel(tab.id, tab.url);
});

chrome.tabs.onUpdated.addListener(async (tabId, _changeInfo, tab) => {
  await syncSidePanel(tabId, tab.url);
});
