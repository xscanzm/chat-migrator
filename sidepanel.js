const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const folderText = document.getElementById('folder-text');
const selectionText = document.getElementById('selection-text');
const conversationList = document.getElementById('conversation-list');
const progressText = document.getElementById('progress-text');
const resultList = document.getElementById('result-list');
const refreshBtn = document.getElementById('refresh-btn');
const folderBtn = document.getElementById('folder-btn');
const selectAllBtn = document.getElementById('select-all-btn');
const clearBtn = document.getElementById('clear-btn');
const exportMdBtn = document.getElementById('export-md-btn');
const exportCsvBtn = document.getElementById('export-csv-btn');
const itemTemplate = document.getElementById('conversation-item-template');
const exportModeInputs = Array.from(document.querySelectorAll('input[name="export-mode"]'));

const state = {
  tabId: null,
  platform: null,
  histories: [],
  selectedIds: new Set(),
  directoryHandle: null,
  exportJob: null,
  fileSystemSupported: typeof window.showDirectoryPicker === 'function',
  exportMode: 'full',
};

document.addEventListener('DOMContentLoaded', async () => {
  bindEvents();
  renderFolderState();
  chrome.runtime.onMessage.addListener((message) => {
    handleRuntimeMessage(message).catch((error) => {
      console.error('处理导出消息失败:', error);
    });
  });
  await refreshHistories();
});

function bindEvents() {
  refreshBtn.addEventListener('click', refreshHistories);
  folderBtn.addEventListener('click', chooseDirectory);
  selectAllBtn.addEventListener('click', () => {
    state.selectedIds = new Set(state.histories.map((item) => item.id));
    renderConversationList();
  });
  clearBtn.addEventListener('click', () => {
    state.selectedIds.clear();
    renderConversationList();
  });
  exportMdBtn.addEventListener('click', () => startExport('markdown'));
  exportCsvBtn.addEventListener('click', () => startExport('csv'));
  exportModeInputs.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) {
        state.exportMode = input.value;
      }
    });
  });
}

async function refreshHistories() {
  setBusy(true);
  setStatus('detecting', '正在读取当前页面与历史会话…');
  progressText.textContent = '等待开始';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      throw new Error('无法获取当前标签页');
    }

    state.tabId = tab.id;
    const response = await sendTabMessage({
      action: 'ppfuture:listHistories',
    });

    if (!response?.success) {
      throw new Error(response?.error || '未能读取历史会话');
    }

    state.platform = response.platform;
    state.histories = response.histories || [];

    const availableIds = new Set(state.histories.map((item) => item.id));
    state.selectedIds = new Set(
      Array.from(state.selectedIds).filter((id) => availableIds.has(id))
    );

    setStatus(
      'supported',
      state.histories.length > 0
        ? `已识别平台：${state.platform}，可迁移 ${state.histories.length} 条历史会话`
        : `已识别平台：${state.platform}，但当前页面未读取到历史会话`
    );
    renderConversationList();
  } catch (error) {
    state.platform = null;
    state.histories = [];
    state.selectedIds.clear();
    setStatus('unsupported', error.message || '当前页面暂不支持批量迁移');
    renderConversationList();
  } finally {
    setBusy(false);
  }
}

async function startExport(format) {
  if (state.exportJob?.running) {
    return;
  }

  const selectedItems = state.histories.filter((item) => state.selectedIds.has(item.id));
  if (selectedItems.length === 0) {
    progressText.textContent = '请先勾选要迁移的历史会话。';
    return;
  }

  if (state.fileSystemSupported && !state.directoryHandle) {
    const handle = await chooseDirectory();
    if (!handle) {
      progressText.textContent = '未选择文件夹，导出已取消。';
      return;
    }
  }

  resultList.innerHTML = '';

  const sessionId = `ppfuture-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  state.exportJob = {
    sessionId,
    format,
    mode: state.exportMode,
    running: true,
    total: selectedItems.length,
    processed: 0,
    success: 0,
    failed: 0,
    completedSignal: false,
    finalizing: false,
    usedNames: new Set(),
    questionGroups: [],
  };

  setActionDisabled(true);
  progressText.textContent = state.exportMode === 'questions-only'
    ? `准备汇总 ${selectedItems.length} 条会话中的提问…`
    : `准备导出 ${selectedItems.length} 条会话…`;

  try {
    const response = await sendTabMessage({
      action: 'ppfuture:exportSelected',
      sessionId,
      ids: selectedItems.map((item) => item.id),
    });

    if (!response?.success) {
      throw new Error(response?.error || '批量导出未成功启动');
    }
  } catch (error) {
    addResult('error', '启动失败', error.message || '无法开始导出');
    finishExport();
  }
}

async function chooseDirectory() {
  if (!state.fileSystemSupported) {
    folderText.textContent = '当前浏览器不支持直接写入文件夹，导出时将自动使用浏览器默认下载目录。';
    return null;
  }

  try {
    const handle = await window.showDirectoryPicker({
      id: 'ppfuture-migration-folder',
      mode: 'readwrite',
      startIn: 'documents',
    });
    state.directoryHandle = handle;
    renderFolderState();
    return handle;
  } catch {
    renderFolderState();
    return null;
  }
}

function renderFolderState() {
  if (state.directoryHandle) {
    folderText.textContent = `已选择文件夹：${state.directoryHandle.name}。批量导出时会按会话逐个写入文件。`;
    return;
  }

  folderText.textContent = state.fileSystemSupported
    ? '未选择文件夹。导出时将优先请求选择保存文件夹。'
    : '当前浏览器不支持直接选择文件夹，导出时将使用默认下载目录。';
}

function renderConversationList() {
  selectionText.textContent = `已选 ${state.selectedIds.size} 条`;

  if (!state.histories.length) {
    conversationList.innerHTML = `
      <div class="empty-state">
        <p class="empty-title">没有可迁移的历史会话</p>
        <p class="empty-desc">请先在 Kimi、豆包、DeepSeek、智谱清言或千问页面打开会话后，再点击“刷新列表”。</p>
      </div>
    `;
    return;
  }

  conversationList.innerHTML = '';

  state.histories.forEach((item, index) => {
    const fragment = itemTemplate.content.cloneNode(true);
    const checkbox = fragment.querySelector('.conversation-checkbox');
    const title = fragment.querySelector('.conversation-title');
    const meta = fragment.querySelector('.conversation-meta');

    checkbox.checked = state.selectedIds.has(item.id);
    checkbox.addEventListener('change', (event) => {
      if (event.target.checked) {
        state.selectedIds.add(item.id);
      } else {
        state.selectedIds.delete(item.id);
      }
      selectionText.textContent = `已选 ${state.selectedIds.size} 条`;
    });

    title.textContent = item.title;
    meta.textContent = `${state.platform || '当前平台'} · 序号 ${index + 1}`;
    conversationList.appendChild(fragment);
  });
}

function setStatus(type, text) {
  statusDot.className = `status-dot ${type}`;
  statusText.textContent = text;
}

function setBusy(isBusy) {
  refreshBtn.disabled = isBusy;
}

function setActionDisabled(disabled) {
  folderBtn.disabled = disabled;
  selectAllBtn.disabled = disabled;
  clearBtn.disabled = disabled;
  exportMdBtn.disabled = disabled;
  exportCsvBtn.disabled = disabled;
}

function addResult(type, title, detail) {
  const item = document.createElement('li');
  item.className = 'result-item';
  item.innerHTML = `
    <span class="result-tag ${type}">${type === 'success' ? '成功' : '失败'}</span>
    <div class="result-copy"><strong>${escapeHtml(title)}</strong><br>${escapeHtml(detail)}</div>
  `;
  resultList.prepend(item);
}

async function handleRuntimeMessage(message) {
  const job = state.exportJob;
  if (!job || message?.sessionId !== job.sessionId) {
    return;
  }

  if (message.type === 'ppfuture:export-progress') {
    progressText.textContent = `${message.current}/${message.total} · ${message.title} · ${message.statusText}`;
    return;
  }

  if (message.type === 'ppfuture:export-item-failed') {
    job.processed += 1;
    job.failed += 1;
    addResult('error', message.title, message.error);
    await maybeFinishExport();
    return;
  }

  if (message.type === 'ppfuture:export-conversation') {
    if (job.mode === 'questions-only') {
      const questionGroup = buildQuestionGroup(message.conversation);
      job.processed += 1;

      if (questionGroup.questions.length) {
        job.success += 1;
        job.questionGroups.push(questionGroup);
        addResult('success', message.conversation.title, `已收集 ${questionGroup.questions.length} 条提问`);
      } else {
        job.failed += 1;
        addResult('error', message.conversation.title, '未找到可导出的用户提问');
      }
    } else {
      await persistConversation(message.conversation, job.format, job.usedNames)
        .then((filename) => {
          job.processed += 1;
          job.success += 1;
          addResult('success', message.conversation.title, `已保存为 ${filename}`);
        })
        .catch((error) => {
          job.processed += 1;
          job.failed += 1;
          addResult('error', message.conversation.title, error.message || '写入文件失败');
        });
    }

    progressText.textContent = job.mode === 'questions-only'
      ? `已收集 ${job.processed}/${job.total} 条会话，成功 ${job.success}，失败 ${job.failed}`
      : `已完成 ${job.processed}/${job.total}，成功 ${job.success}，失败 ${job.failed}`;
    await maybeFinishExport();
    return;
  }

  if (message.type === 'ppfuture:export-complete') {
    job.completedSignal = true;
    await maybeFinishExport();
    return;
  }

  if (message.type === 'ppfuture:export-fatal') {
    addResult('error', '批量导出失败', message.error || '导出过程意外中断');
    progressText.textContent = `导出中断：${message.error || '导出过程意外中断'}`;
    finishExport();
  }
}

async function maybeFinishExport() {
  const job = state.exportJob;
  if (!job || !job.completedSignal || job.processed < job.total || job.finalizing) {
    return;
  }

  job.finalizing = true;

  if (job.mode === 'questions-only') {
    if (!job.questionGroups.length) {
      progressText.textContent = '导出完成，但没有收集到可用的用户提问。';
      finishExport();
      return;
    }

    try {
      const summary = buildQuestionSummary(job.questionGroups);
      const filename = await persistQuestionSummary(summary, job.format, job.usedNames);
      addResult('success', '我的提问汇总', `已保存为 ${filename}`);
      progressText.textContent = `导出完成：已汇总 ${summary.groupCount} 条会话、${summary.questionCount} 条提问。`;
    } catch (error) {
      addResult('error', '我的提问汇总', error.message || '写入汇总文件失败');
      progressText.textContent = `导出失败：${error.message || '写入汇总文件失败'}`;
    }

    finishExport();
    return;
  }

  progressText.textContent = `导出完成：成功 ${job.success} 条，失败 ${job.failed} 条。`;
  finishExport();
}

function finishExport() {
  setActionDisabled(false);
  state.exportJob = null;
}

function buildQuestionGroup(conversation) {
  const questions = (conversation.messages || [])
    .filter((message) => message.role === '用户' && String(message.content || '').trim())
    .map((message) => String(message.content || '').trim());

  return {
    title: conversation.title || '未命名会话',
    sourceUrl: conversation.sourceUrl || '',
    questions,
  };
}

function buildQuestionSummary(groups) {
  const platform = state.platform || inferPlatformName({ sourceUrl: groups[0]?.sourceUrl || '' });
  const normalizedGroups = groups
    .filter((group) => Array.isArray(group.questions) && group.questions.length)
    .map((group) => ({
      title: group.title || '未命名会话',
      sourceUrl: group.sourceUrl || '',
      questions: group.questions,
    }));

  return {
    platform,
    title: '我的提问汇总',
    exportedAt: new Date().toISOString(),
    exportMode: 'questions-only',
    groups: normalizedGroups,
    groupCount: normalizedGroups.length,
    questionCount: normalizedGroups.reduce((sum, group) => sum + group.questions.length, 0),
  };
}

async function persistConversation(conversation, format, usedNames) {
  const content = format === 'csv'
    ? buildCsv(conversation.messages)
    : buildMarkdown(conversation);

  const extension = format === 'csv' ? '.csv' : '.md';
  const filename = makeUniqueFilename(buildBaseFilename(conversation) + extension, usedNames);

  if (state.directoryHandle) {
    await writeToDirectory(filename, content);
    return filename;
  }

  await downloadFile(filename, content, format);
  return filename;
}

async function persistQuestionSummary(summary, format, usedNames) {
  const content = format === 'csv'
    ? buildQuestionSummaryCsv(summary)
    : buildQuestionSummaryMarkdown(summary);

  const extension = format === 'csv' ? '.csv' : '.md';
  const filename = makeUniqueFilename(buildBaseFilename(summary) + extension, usedNames);

  if (state.directoryHandle) {
    await writeToDirectory(filename, content);
    return filename;
  }

  await downloadFile(filename, content, format);
  return filename;
}

function inferPlatformName(conversation) {
  const explicit = String(conversation.platform || '').trim();
  const sourceUrl = String(conversation.sourceUrl || '');

  try {
    const host = new URL(sourceUrl).hostname;
    if (host.includes('deepseek.com')) return 'DeepSeek';
    if (host.includes('qianwen.com')) return '千问';
    if (host.includes('chatglm.cn')) return '智谱清言';
    if (host.includes('doubao.com')) return '豆包';
    if (host.includes('kimi.com') || host.includes('moonshot.cn')) return 'Kimi';
  } catch {
    // ignore invalid url
  }

  return explicit || 'AI平台';
}

function buildBaseFilename(conversation) {
  const day = (conversation.exportedAt || new Date().toISOString()).slice(0, 10);
  const platform = sanitizeFilename(inferPlatformName(conversation));
  const title = sanitizeFilename(conversation.title || '未命名会话');
  return `${day}_${platform}_${title}`;
}

function makeUniqueFilename(filename, usedNames) {
  const dotIndex = filename.lastIndexOf('.');
  const stem = dotIndex >= 0 ? filename.slice(0, dotIndex) : filename;
  const ext = dotIndex >= 0 ? filename.slice(dotIndex) : '';

  let nextName = filename;
  let counter = 2;
  while (usedNames.has(nextName)) {
    nextName = `${stem}_${counter}${ext}`;
    counter += 1;
  }
  usedNames.add(nextName);
  return nextName;
}

async function writeToDirectory(filename, content) {
  const handle = await state.directoryHandle.getFileHandle(filename, { create: true });
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function downloadFile(filename, content, format) {
  const mimeType = format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8';
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  try {
    await chrome.downloads.download({
      url,
      filename,
      saveAs: false,
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

function buildMarkdown(conversation) {
  const platform = inferPlatformName(conversation);
  const lines = [
    `# ${conversation.title || '未命名会话'}`,
    '',
    `- 平台：${platform || '未知平台'}`,
    `- 导出时间：${formatTimestamp(conversation.exportedAt)}`,
    `- 导出工具：皮皮未来 · AI 对话迁移助手`,
    `- 作者：周一`,
  ];

  if (conversation.sourceUrl) {
    lines.push(`- 来源地址：${conversation.sourceUrl}`);
  }

  lines.push('');

  conversation.messages.forEach((message) => {
    lines.push(`## ${message.role}`);
    lines.push('');
    lines.push(message.content || '');
    lines.push('');
  });

  return lines.join('\n').trim() + '\n';
}

function buildQuestionSummaryMarkdown(summary) {
  const lines = [
    '# 我的提问汇总',
    '',
    `- 平台：${summary.platform || '未知平台'}`,
    '- 导出模式：只导出我的提问',
    `- 导出时间：${formatTimestamp(summary.exportedAt)}`,
    `- 会话数量：${summary.groupCount}`,
    `- 提问数量：${summary.questionCount}`,
    '',
  ];

  summary.groups.forEach((group) => {
    lines.push(`## ${group.title || '未命名会话'}`);
    lines.push('');
    group.questions.forEach((question, index) => {
      lines.push(`${index + 1}. ${question}`);
    });
    lines.push('');
  });

  return lines.join('\n').trim() + '\n';
}

function buildCsv(messages) {
  const header = '用户提问,AI回答';
  const pairs = [];
  let userMsg = null;

  messages.forEach((message) => {
    if (message.role === '用户') {
      userMsg = userMsg ? `${userMsg}\n${message.content}` : message.content;
      return;
    }

    pairs.push({ user: userMsg || '', ai: message.content || '' });
    userMsg = null;
  });

  if (userMsg) {
    pairs.push({ user: userMsg, ai: '' });
  }

  const rows = pairs.map((pair) => [pair.user, pair.ai].map(csvEscape).join(','));
  return '\uFEFF' + [header, ...rows].join('\r\n');
}

function buildQuestionSummaryCsv(summary) {
  const rows = ['会话标题,序号,我的提问'];

  summary.groups.forEach((group) => {
    group.questions.forEach((question, index) => {
      rows.push([
        csvEscape(group.title || '未命名会话'),
        csvEscape(index + 1),
        csvEscape(question),
      ].join(','));
    });
  });

  return '\uFEFF' + rows.join('\r\n');
}

function csvEscape(value) {
  const text = String(value || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatTimestamp(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return value || '';
  }

  const pad = (item) => String(item).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function sanitizeFilename(value) {
  return String(value || '未命名会话')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || '未命名会话';
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

async function sendTabMessage(payload) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(state.tabId, payload, async (response) => {
      if (!chrome.runtime.lastError) {
        resolve(response);
        return;
      }

      const message = chrome.runtime.lastError.message || '';
      if (!message.includes('Receiving end does not exist')) {
        reject(new Error(message));
        return;
      }

      try {
        await chrome.scripting.executeScript({
          target: { tabId: state.tabId },
          files: ['content.js'],
        });

        chrome.tabs.sendMessage(state.tabId, payload, (retryResponse) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(retryResponse);
        });
      } catch (error) {
        reject(error);
      }
    });
  });
}
