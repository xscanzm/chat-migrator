const openButton = document.getElementById('open-panel-btn');
const tipText = document.getElementById('tip-text');

openButton.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    tipText.textContent = '无法读取当前标签页。';
    return;
  }

  try {
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  } catch (error) {
    tipText.textContent = `打开侧边面板失败：${error.message || error}`;
  }
});
