const HISTORY_EXCLUDE_WORDS = new Set([
  '新建对话',
  '创建对话',
  '开始新对话',
  '新对话',
  '搜索',
  '设置',
  '帮助',
  '反馈',
  '发现',
  '探索',
  '智能体',
  '应用',
  '插件',
  '返回',
  '更多',
  '我的',
  '最近使用',
  '全部会话',
  '查看全部',
  'AI创作',
  'AI 创作',
  '云盘',
]);

const PLATFORMS = {
  qianwen: {
    name: '千问',
    matches: ['qianwen.com'],
    historySelectors: [
      '.sider-scrollbar [class*="cursor-pointer"]',
      '.sider-scrollbar [class*="rounded-8"]',
      '.sider-scrollbar [class*="mobile:pr-3"]',
      '[class*="overflow-y-auto"] [class*="cursor-pointer"]',
    ],
    messageSelectors: [
      '.questionItem-u8_ahH',
      '.answerItem-sQ6QT6',
      '.qk-markdown',
      '.qk-md-paragraph',
    ],
  },
  chatglm: {
    name: '智谱清言',
    matches: ['chatglm.cn'],
    historySelectors: [
      '.history-item',
      '.history-list .history-item',
      'aside .history-item',
      '[class*="history"] [class*="item"]',
      '[class*="history"] [class*="title"]',
    ],
    messageSelectors: [
      '.item.conversation-item',
      '.conversation.question',
      '.answer-content',
      '.answer',
    ],
  },
  deepseek: {
    name: 'DeepSeek',
    matches: ['chat.deepseek.com'],
    historySelectors: [
      'aside a',
      'aside button',
      'nav a',
      'nav button',
      '[class*="history"] a',
      '[class*="history"] button',
      '[class*="conversation"] a',
      '[class*="conversation"] button',
      '[class*="chat-list"] a',
      '[class*="chat-list"] button',
    ],
    messageSelectors: [
      '[data-role]',
      '[data-testid*="message"]',
      '[class*="message"]',
      '[class*="Message"]',
      '[class*="assistant"]',
      '[class*="Assistant"]',
      '[class*="user"]',
      '[class*="User"]',
      'article',
    ],
  },
  doubao: {
    name: '豆包',
    matches: ['doubao.com'],
    historySelectors: [
      '[class*="history"] a',
      '[class*="history"] button',
      '[class*="conversation"] a',
      '[class*="conversation"] button',
      '[class*="chat"] a',
      '[class*="chat"] button',
      'aside a',
      'aside button',
      'nav a',
      'nav button',
    ],
    messageSelectors: [
      '[data-role]',
      '[class*="ChatMessage"]',
      '[class*="MessageItem"]',
      '[class*="messageItem"]',
      '[class*="chat_message"]',
      '[class*="chatMessage"]',
      '[class*="bubble_"]',
      '[class*="msg-item"]',
    ],
  },
  kimi: {
    name: 'Kimi',
    matches: ['kimi.com', 'kimi.moonshot.cn', 'moonshot.cn'],
    historySelectors: [
      'a[href*="/chat/history"]',
      'a[href*="/chat/"]',
      'main a',
      'main button',
      '[class*="history"] [class*="item"]',
      '[class*="history"] [class*="card"]',
      '[class*="history"] [class*="row"]',
      '[class*="history"] a',
      '[class*="history"] button',
      '[class*="session"] a',
      '[class*="session"] button',
      '[class*="chat-list"] a',
      '[class*="chat-list"] button',
      'aside a',
      'aside button',
      'nav a',
      'nav button',
    ],
    messageSelectors: [
      '[class*="chat-message"]',
      '[class*="MessageItem"]',
      '[class*="message-item"]',
      '[class*="segment"]',
      '[class*="ChatItem"]',
      '[class*="bubble"]',
    ],
  },
};

const QIANWEN_API_ORIGIN = 'https://chat2-api.qianwen.com';
const DEEPSEEK_API_ORIGIN = 'https://chat.deepseek.com';
const CHATGLM_API_EVENT = 'ppfuture:chatglm-api';
const DOUBAO_API_EVENT = 'ppfuture:doubao-api';
const chatGlmApiCache = {
  bridgeInjected: false,
  listenerBound: false,
  histories: new Map(),
  messages: new Map(),
};
const kimiApiCache = {
  histories: new Map(),
  fetchedAt: 0,
};
const doubaoApiCache = {
  bridgeInjected: false,
  listenerBound: false,
  histories: new Map(),
  conversations: new Map(),
};

function detectPlatform() {
  const host = window.location.hostname;
  return Object.values(PLATFORMS).find((platform) =>
    platform.matches.some((item) => host.includes(item))
  ) || null;
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function isUiNoiseLine(line) {
  const compact = normalizeText(line).replace(/\s+/g, '');
  if (!compact) return true;
  if (compact === '编辑复制分享') return true;
  if (/^已思考（.*）$/u.test(normalizeText(line))) return true;
  if (/^本回答由AI生成，内容仅供参考，请仔细甄别。?$/u.test(compact)) return true;
  if (/^内容由AI生成，请仔细甄别。?$/u.test(compact)) return true;
  if (/^(编辑|复制|分享|重试|朗读|点赞|点踩|收藏|展开|收起)$/u.test(compact)) return true;
  return false;
}

function cleanMessageText(value) {
  const lines = String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u00A0/g, ' '))
    .map((line) => line.trim())
    .filter((line) => !isUiNoiseLine(line));

  return lines.join('\n').trim();
}

function isKimiHistoryPage() {
  return window.location.hostname.includes('kimi') && window.location.pathname.includes('/chat/history');
}

function getKimiCurrentConversationId() {
  const match = window.location.pathname.match(/\/chat\/([^/?]+)/i);
  return normalizeText(match?.[1]);
}

function buildKimiConversationUrl(conversationId = '') {
  const url = new URL(window.location.origin);
  url.pathname = conversationId ? `/chat/${conversationId}` : '/chat/history';
  if (conversationId) {
    url.searchParams.set('chat_enter_method', 'history');
  }
  return url.toString();
}

function getKimiAccessToken() {
  return normalizeText(localStorage.getItem('access_token'));
}

function cacheKimiHistoryItems(items = []) {
  items.forEach((item) => {
    const conversationId = normalizeText(item?.conversationId || item?.id);
    const title = normalizeText(item?.title);
    if (!conversationId || !isLikelyHistoryTitle(title)) {
      return;
    }

    const previous = kimiApiCache.histories.get(conversationId) || {};
    kimiApiCache.histories.set(conversationId, {
      id: conversationId,
      conversationId,
      title,
      sourceUrl: item?.sourceUrl || previous.sourceUrl || buildKimiConversationUrl(conversationId),
      element: item?.element || previous.element || null,
      createTime: normalizeText(item?.createTime || previous.createTime),
      updateTime: normalizeText(item?.updateTime || previous.updateTime),
    });
  });
  kimiApiCache.fetchedAt = Date.now();
}

function getKimiCachedHistoryItems() {
  return Array.from(kimiApiCache.histories.values());
}

async function requestKimiApi(path, body = {}) {
  const accessToken = getKimiAccessToken();
  if (!accessToken) {
    throw new Error('未找到 Kimi 登录凭证');
  }

  const response = await fetch(new URL(path, window.location.origin).toString(), {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = null;
  }

  if (!response.ok) {
    const reason = normalizeText(
      json?.details?.[0]?.debug?.localizedMessage?.message ||
      json?.details?.[0]?.debug?.reason ||
      json?.code
    );
    throw new Error(reason || `Kimi 接口请求失败（${response.status}）`);
  }

  return json || {};
}

async function fetchKimiHistoryItemsApi(force = false) {
  if (!force && kimiApiCache.histories.size && Date.now() - kimiApiCache.fetchedAt < 30000) {
    return getKimiCachedHistoryItems();
  }

  const seen = new Map();
  let nextPageToken = '';

  for (let round = 0; round < 80; round += 1) {
    const json = await requestKimiApi('/apiv2/kimi.chat.v1.ChatService/ListChats', {
      project_id: '',
      page_size: 50,
      query: '',
      ...(nextPageToken ? { page_token: nextPageToken } : {}),
    });

    const chats = Array.isArray(json?.chats) ? json.chats : [];
    chats.forEach((chat) => {
      const conversationId = normalizeText(chat?.id);
      const title = normalizeText(chat?.name);
      if (!conversationId || !isLikelyHistoryTitle(title)) {
        return;
      }

      seen.set(conversationId, {
        id: conversationId,
        conversationId,
        title,
        sourceUrl: buildKimiConversationUrl(conversationId),
        element: null,
        createTime: normalizeText(chat?.createTime),
        updateTime: normalizeText(chat?.updateTime),
      });
    });

    nextPageToken = normalizeText(json?.nextPageToken);
    if (!chats.length || !nextPageToken) {
      break;
    }
  }

  if (seen.size) {
    kimiApiCache.histories.clear();
    cacheKimiHistoryItems(Array.from(seen.values()));
  }

  return getKimiCachedHistoryItems();
}

function isDeepSeekSignInPage() {
  return window.location.hostname.includes('chat.deepseek.com') &&
    window.location.pathname.includes('/sign_in');
}

function getDeepSeekCurrentSessionId() {
  const match = window.location.pathname.match(/\/a\/chat\/s\/([a-z0-9-]+)/i);
  return match?.[1] || '';
}

function isChatGlmPage() {
  return window.location.hostname.includes('chatglm.cn');
}

function getChatGlmCurrentConversationId() {
  return normalizeText(new URL(window.location.href).searchParams.get('cid'));
}

function buildChatGlmConversationUrl(conversationId = '') {
  const url = new URL(window.location.href);
  if (!/\/main\/alltoolsdetail$/u.test(url.pathname)) {
    url.pathname = '/main/alltoolsdetail';
  }
  if (!url.searchParams.get('lang')) {
    url.searchParams.set('lang', 'zh');
  }
  if (conversationId) {
    url.searchParams.set('cid', conversationId);
  }
  return url.toString();
}

function cacheChatGlmHistoryItems(items = []) {
  items.forEach((item) => {
    const conversationId = normalizeText(item?.conversationId || item?.id);
    const title = normalizeText(item?.title);
    if (!conversationId || !isLikelyHistoryTitle(title)) {
      return;
    }

    const previous = chatGlmApiCache.histories.get(conversationId) || {};
    chatGlmApiCache.histories.set(conversationId, {
      id: conversationId,
      conversationId,
      assistantId: normalizeText(item?.assistantId || previous.assistantId),
      title,
      sourceUrl: item?.sourceUrl || previous.sourceUrl || buildChatGlmConversationUrl(conversationId),
      element: item?.element || previous.element || null,
    });
  });
}

function getChatGlmCachedHistoryItems() {
  return Array.from(chatGlmApiCache.histories.values());
}

function cacheChatGlmConversation(conversationId, messages, title = '', sourceUrl = '') {
  const normalizedId = normalizeText(conversationId);
  if (!normalizedId || !Array.isArray(messages) || !messages.length) {
    return;
  }

  const previous = chatGlmApiCache.messages.get(normalizedId) || {};
  chatGlmApiCache.messages.set(normalizedId, {
    conversationId: normalizedId,
    title: normalizeText(title || previous.title),
    sourceUrl: sourceUrl || previous.sourceUrl || buildChatGlmConversationUrl(normalizedId),
    messages,
    updatedAt: Date.now(),
  });
}

function getChatGlmCachedConversation(conversationId) {
  return chatGlmApiCache.messages.get(normalizeText(conversationId)) || null;
}

function extractChatGlmInputText(input = {}) {
  const contentList = Array.isArray(input?.content) ? input.content : [];
  const fragments = [];

  contentList.forEach((block) => {
    const type = normalizeText(block?.type).toLowerCase();
    const text = cleanChatGlmText(block?.text || block?.content || '');
    if (!text) return;
    if (!type || type === 'text') {
      fragments.push(text);
    }
  });

  return cleanChatGlmText(fragments.join('\n\n'));
}

function extractChatGlmAssistantText(output = {}) {
  const parts = Array.isArray(output?.parts) ? output.parts : [];
  const fragments = [];

  parts.forEach((part) => {
    const role = normalizeText(part?.role).toLowerCase();
    if (role && role !== 'assistant') {
      return;
    }

    const contentBlocks = Array.isArray(part?.content) ? part.content : [];
    contentBlocks.forEach((block) => {
      const type = normalizeText(block?.type).toLowerCase();
      if (type === 'think' || type === 'tool_result') {
        return;
      }

      const text = cleanChatGlmText(block?.text || '');
      if (text && !fragments.includes(text)) {
        fragments.push(text);
      }
    });
  });

  return cleanChatGlmText(fragments.join('\n\n'));
}

function extractChatGlmMessagesFromApi(result = {}) {
  const entries = Array.isArray(result?.messages) ? result.messages : [];
  const messages = [];

  entries.forEach((entry) => {
    const userContent = extractChatGlmInputText(entry?.input || {});
    if (userContent) {
      messages.push({
        role: '用户',
        content: userContent,
        time: normalizeText(entry?.create_time || entry?.update_time),
      });
    }

    const assistantContent = extractChatGlmAssistantText(entry?.output || {});
    if (assistantContent) {
      messages.push({
        role: 'AI',
        content: assistantContent,
        time: normalizeText(entry?.update_time || entry?.create_time),
      });
    }
  });

  return dedupeMessages(mergeAdjacentMessages(messages));
}

function handleChatGlmApiPayload(detail) {
  if (!detail?.url || !detail?.responseText) {
    return;
  }

  let url;
  let json;
  try {
    url = new URL(detail.url, window.location.origin);
    json = JSON.parse(detail.responseText);
  } catch {
    return;
  }

  if (json?.status !== 0 || !json?.result) {
    return;
  }

  if (url.pathname.includes('/chatglm/mainchat-api/conversation/recent_list')) {
    const list = Array.isArray(json?.result?.conversation_list) ? json.result.conversation_list : [];
    cacheChatGlmHistoryItems(list.map((item) => ({
      id: normalizeText(item?.conversation_id),
      conversationId: normalizeText(item?.conversation_id),
      assistantId: normalizeText(item?.assistant_id),
      title: normalizeText(item?.title),
      sourceUrl: buildChatGlmConversationUrl(normalizeText(item?.conversation_id)),
      element: null,
    })));
    return;
  }

  if (url.pathname.includes('/chatglm/mainchat-api/conversation/messages')) {
    const conversationId = normalizeText(
      json?.result?.conversation_id || url.searchParams.get('conversation_id')
    );
    const messages = extractChatGlmMessagesFromApi(json.result);
    if (!messages.length) {
      return;
    }

    const historyMeta = chatGlmApiCache.histories.get(conversationId);
    cacheChatGlmConversation(
      conversationId,
      messages,
      historyMeta?.title || getCurrentConversationTitle(),
      historyMeta?.sourceUrl || buildChatGlmConversationUrl(conversationId)
    );
  }
}

function ensureChatGlmApiBridge() {
  if (!isChatGlmPage()) {
    return;
  }

  if (!chatGlmApiCache.listenerBound) {
    window.addEventListener(CHATGLM_API_EVENT, (event) => {
      handleChatGlmApiPayload(event.detail);
    });
    chatGlmApiCache.listenerBound = true;
  }

  if (chatGlmApiCache.bridgeInjected || document.documentElement.dataset.ppfutureChatglmBridge === '1') {
    chatGlmApiCache.bridgeInjected = true;
    return;
  }

  const script = document.createElement('script');
  script.textContent = `
    (() => {
      if (window.__PPFUTURE_CHATGLM_BRIDGE__) return;
      window.__PPFUTURE_CHATGLM_BRIDGE__ = true;
      const EVENT_NAME = ${JSON.stringify(CHATGLM_API_EVENT)};
      const matchUrl = (url) =>
        typeof url === 'string' &&
        /\\/chatglm\\/mainchat-api\\/conversation\\/(recent_list|messages)/.test(url);
      const emit = (detail) => {
        try {
          window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
        } catch {}
      };

      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function(method, url, ...rest) {
        this.__ppfutureMeta = { method, url };
        return originalOpen.call(this, method, url, ...rest);
      };
      XMLHttpRequest.prototype.send = function(body) {
        const meta = this.__ppfutureMeta || {};
        if (matchUrl(meta.url)) {
          this.addEventListener('loadend', () => {
            emit({
              url: meta.url,
              method: meta.method || 'GET',
              status: this.status,
              responseText: typeof this.responseText === 'string' ? this.responseText : '',
            });
          });
        }
        return originalSend.call(this, body);
      };
    })();
  `;
  (document.head || document.documentElement).appendChild(script);
  script.remove();
  document.documentElement.dataset.ppfutureChatglmBridge = '1';
  chatGlmApiCache.bridgeInjected = true;
}

function isQianwenPage() {
  return window.location.hostname.includes('qianwen.com');
}

function isDoubaoPage() {
  return window.location.hostname.includes('doubao.com');
}

function getDoubaoCurrentConversationId() {
  const match = window.location.pathname.match(/\/chat\/(\d+)/);
  return normalizeText(match?.[1]);
}

function buildDoubaoConversationUrl(conversationId = '') {
  return conversationId
    ? `${window.location.origin}/chat/${conversationId}`
    : `${window.location.origin}/chat/`;
}

function extractDoubaoMessageText(message = {}) {
  const parts = [];

  const content = message?.content;
  if (typeof content === 'string' && content.trim()) {
    try {
      const parsed = JSON.parse(content);
      const text = cleanMessageText(
        parsed?.text ||
        parsed?.content ||
        parsed?.rich_text ||
        ''
      );
      if (text) {
        parts.push(text);
      }
    } catch {
      const text = cleanMessageText(content);
      if (text) {
        parts.push(text);
      }
    }
  }

  const contentBlocks = Array.isArray(message?.content_block) ? message.content_block : [];
  contentBlocks.forEach((block) => {
    const text = cleanMessageText(
      block?.text ||
      block?.content ||
      block?.paragraph?.text ||
      ''
    );
    if (text) {
      parts.push(text);
    }
  });

  const brief = cleanMessageText(message?.brief || '');
  if (brief) {
    parts.push(brief);
  }

  const deduped = Array.from(new Set(parts.filter(Boolean)));
  return deduped.join('\n\n').trim();
}

function cacheDoubaoHistoryItemsFromApi(cells = []) {
  cells.forEach((cell) => {
    const conversation = cell?.conversation || {};
    const conversationId = normalizeText(conversation?.conversation_id || cell?.id);
    const title = normalizeText(conversation?.name);
    if (!conversationId || !isLikelyHistoryTitle(title)) {
      return;
    }

    const previous = doubaoApiCache.histories.get(conversationId) || {};
    doubaoApiCache.histories.set(conversationId, {
      id: conversationId,
      conversationId,
      title,
      sourceUrl: previous.sourceUrl || buildDoubaoConversationUrl(conversationId),
      element: previous.element || null,
    });
  });
}

function getDoubaoCachedHistoryItems() {
  return Array.from(doubaoApiCache.histories.values());
}

function getDoubaoConversationCache(conversationId) {
  const normalizedId = normalizeText(conversationId);
  if (!normalizedId) return null;
  if (!doubaoApiCache.conversations.has(normalizedId)) {
    doubaoApiCache.conversations.set(normalizedId, {
      pages: new Map(),
      hasMore: true,
      nextIndex: null,
      title: '',
      sourceUrl: buildDoubaoConversationUrl(normalizedId),
    });
  }
  return doubaoApiCache.conversations.get(normalizedId);
}

function cacheDoubaoSinglePage(conversationId, payload = {}, requestBody = {}) {
  const normalizedId = normalizeText(conversationId);
  if (!normalizedId) return;

  const cache = getDoubaoConversationCache(normalizedId);
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  const anchorIndex = normalizeText(
    requestBody?.uplink_body?.pull_singe_chain_uplink_body?.anchor_index
  ) || 'latest';
  cache.pages.set(anchorIndex, messages);

  const nextIndexValue = Number(payload?.next_index);
  if (Number.isFinite(nextIndexValue) && nextIndexValue > 0) {
    if (!Number.isFinite(Number(cache.nextIndex)) || nextIndexValue < Number(cache.nextIndex)) {
      cache.nextIndex = nextIndexValue;
    }
  }

  if (payload?.has_more === false) {
    cache.hasMore = false;
  }
}

function getDoubaoCachedMessages(conversationId) {
  const cache = getDoubaoConversationCache(conversationId);
  if (!cache) return [];

  const uniqueByIndex = new Map();
  Array.from(cache.pages.values()).forEach((pageMessages) => {
    pageMessages.forEach((message) => {
      const index = normalizeText(message?.index_in_conv || message?.message_id);
      if (!index || uniqueByIndex.has(index)) {
        return;
      }
      uniqueByIndex.set(index, message);
    });
  });

  return Array.from(uniqueByIndex.values()).sort((left, right) => {
    const leftIndex = Number(left?.index_in_conv || 0);
    const rightIndex = Number(right?.index_in_conv || 0);
    return leftIndex - rightIndex;
  });
}

function extractDoubaoMessagesFromApi(conversationId) {
  const rawMessages = getDoubaoCachedMessages(conversationId);
  const messages = rawMessages
    .map((message) => {
      const userType = Number(message?.user_type);
      const role = userType === 2 ? 'AI' : '用户';
      return {
        role,
        content: extractDoubaoMessageText(message),
        time: normalizeText(message?.update_time || message?.create_time),
      };
    })
    .filter((item) => item.content);

  return dedupeMessages(mergeAdjacentMessages(messages));
}

function findDoubaoConversationScrollContainer() {
  const rootCandidates = [
    ...Array.from(document.querySelectorAll('[data-role], [class*="ChatMessage"], [class*="MessageItem"], [class*="messageItem"], [class*="message-item"], [class*="reply"], [class*="answer"], [class*="assistant"]')),
    ...Array.from(document.querySelectorAll('main [class*="doc"], main [class*="editor"], main [class*="content"]')),
  ]
    .filter((node) => node && isVisible(node))
    .filter((node) => !node.closest('aside, nav, header, footer'));

  for (const node of rootCandidates) {
    let current = node;
    while (current && current !== document.body) {
      if (isScrollableElement(current)) {
        return current;
      }
      current = current.parentElement;
    }
  }

  const candidates = Array.from(
    document.querySelectorAll('main [class*="scroll"], main [class*="overflow"], main [data-testid], main section, main div')
  )
    .filter((node) => node && isVisible(node))
    .filter((node) => !node.closest('aside, nav, header, footer'))
    .filter((node) => isScrollableElement(node))
    .sort((left, right) => right.scrollHeight - left.scrollHeight);

  return candidates[0] || null;
}

async function loadMoreDoubaoConversation(conversationId, platform = null) {
  const cache = getDoubaoConversationCache(conversationId);
  if (!cache?.hasMore) {
    return;
  }

  const container = findDoubaoConversationScrollContainer();
  if (!container) {
    return;
  }

  const originalTop = container.scrollTop;
  let previousCount = getDoubaoCachedMessages(conversationId).length;
  let previousDomSignature = getConversationSignature(
    platform ? extractCurrentMessages(platform) : extractDoubaoMessages()
  );
  let stableRounds = 0;

  for (let round = 0; round < 12; round += 1) {
    container.scrollTop = 0;
    container.dispatchEvent(new Event('scroll', { bubbles: true }));
    await wait(250);

    await waitFor(async () => {
      const currentCount = getDoubaoCachedMessages(conversationId).length;
      const currentCache = getDoubaoConversationCache(conversationId);
      const currentDomSignature = getConversationSignature(
        platform ? extractCurrentMessages(platform) : extractDoubaoMessages()
      );
      return currentCount > previousCount ||
        currentDomSignature !== previousDomSignature ||
        currentCache?.hasMore === false;
    }, 4000, 250).catch(() => {});

    const currentCount = getDoubaoCachedMessages(conversationId).length;
    const currentCache = getDoubaoConversationCache(conversationId);
    const currentDomSignature = getConversationSignature(
      platform ? extractCurrentMessages(platform) : extractDoubaoMessages()
    );

    if (currentCount === previousCount && currentDomSignature === previousDomSignature) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
    }

    previousDomSignature = currentDomSignature;
    previousCount = currentCount;

    if (currentCache?.hasMore === false || stableRounds >= 2) {
      break;
    }
  }

  container.scrollTop = originalTop;
  container.dispatchEvent(new Event('scroll', { bubbles: true }));
  await wait(400);
}

function handleDoubaoApiPayload(detail) {
  if (!detail?.url || !detail?.responseText) {
    return;
  }

  let url;
  let json;
  let requestBody = {};
  try {
    url = new URL(detail.url, window.location.origin);
    json = JSON.parse(detail.responseText);
    requestBody = detail?.body ? JSON.parse(detail.body) : {};
  } catch {
    return;
  }

  const downlinkBody = json?.downlink_body || {};
  if (url.pathname.includes('/im/chain/recent_conv')) {
    const recent = downlinkBody?.pull_recent_conv_chain_downlink_body;
    const cells = Array.isArray(recent?.cells) ? recent.cells : [];
    cacheDoubaoHistoryItemsFromApi(cells);
    return;
  }

  if (url.pathname.includes('/im/conversation/info')) {
    const info = downlinkBody?.get_conv_info_downlink_body || {};
    const conversation = info?.conversation || {};
    const conversationId = normalizeText(conversation?.conversation_id);
    const title = normalizeText(conversation?.name);
    if (!conversationId) {
      return;
    }
    const cache = getDoubaoConversationCache(conversationId);
    if (title) {
      cache.title = title;
      cacheDoubaoHistoryItemsFromApi([{ conversation }]);
    }
    return;
  }

  if (url.pathname.includes('/im/chain/single')) {
    const single = downlinkBody?.pull_singe_chain_downlink_body || {};
    const requestInfo = requestBody?.uplink_body?.pull_singe_chain_uplink_body || {};
    const conversationId = normalizeText(
      requestInfo?.conversation_id ||
      single?.messages?.[0]?.conversation_id
    );
    if (!conversationId) {
      return;
    }

    cacheDoubaoSinglePage(conversationId, single, requestBody);
  }
}

function ensureDoubaoApiBridge() {
  if (!isDoubaoPage()) {
    return;
  }

  if (!doubaoApiCache.listenerBound) {
    window.addEventListener(DOUBAO_API_EVENT, (event) => {
      handleDoubaoApiPayload(event.detail);
    });
    doubaoApiCache.listenerBound = true;
  }

  if (doubaoApiCache.bridgeInjected || document.documentElement.dataset.ppfutureDoubaoBridge === '1') {
    doubaoApiCache.bridgeInjected = true;
    return;
  }

  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('bridges/doubao-page-bridge.js');
  (document.head || document.documentElement).appendChild(script);
  script.onload = () => script.remove();
  script.onerror = () => script.remove();
  document.documentElement.dataset.ppfutureDoubaoBridge = '1';
  doubaoApiCache.bridgeInjected = true;
}

function isKimiHistoryMetaLine(line) {
  const value = normalizeText(line);
  if (!value) return true;
  if (/^(今天|昨天|本周|本月|今年|更早|历史会话|搜索历史会话)$/u.test(value)) return true;
  if (/^星期[一二三四五六日天]$/u.test(value)) return true;
  if (/^\d{4}年\d{1,2}月(\d{1,2}日)?$/u.test(value)) return true;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/u.test(value)) return true;
  return false;
}

function isChatGlmNoiseLine(line) {
  const value = normalizeText(line);
  if (!value) return true;
  if (/^复制入框$/u.test(value)) return true;
  if (/^分享完整对话流$/u.test(value)) return true;
  if (/^以上内容均由AI生成,\s*仅供参考和借鉴$/u.test(value)) return true;
  if (/^ChatGLM(语音.*)?$/u.test(value)) return true;
  if (/^(语音|梦幻杰)$/u.test(value)) return true;
  return false;
}

function isQianwenNoiseLine(line) {
  const value = normalizeText(line);
  if (!value) return true;
  if (/^内容由AI生成，可能不准确，请注意核实$/u.test(value)) return true;
  if (/^(添加到对话|下载)$/u.test(value)) return true;
  if (/^(重新生成|重新回答|复制|分享|点赞|点踩|播放|暂停)$/u.test(value)) return true;
  if (/^(Qwen\d.*|Qwen-Image.*)$/u.test(value)) return true;
  if (/^(任务助理|深度思考|深度研究|代码|图像|更多|向千问提问)$/u.test(value)) return true;
  if (/^\{".*\}$/.test(value) && value.length > 60) return true;
  if (/^window\._hydrate_core/.test(value)) return true;
  if (/^\/\*# sourceMappingURL=/.test(value)) return true;
  return false;
}

function isVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getCleanText(el) {
  if (!el) return '';

  const clone = el.cloneNode(true);
  clone.querySelectorAll(
    'button, [role="button"], svg, input, textarea, select, ' +
    '[class*="btn"], [class*="action"], [class*="tool"], [class*="copy"], ' +
    '[class*="feedback"], [class*="icon"], [class*="toolbar"], [class*="operate"], ' +
    '[class*="suggest"], [class*="recommend"]'
  ).forEach((node) => node.remove());

  return cleanMessageText(clone.innerText);
}

function isSuggestionButton(el) {
  const text = normalizeText(el?.innerText);
  if (!text) return false;
  if (text.endsWith('→') || text.endsWith('>')) return true;
  if (['BUTTON', 'A'].includes(el.tagName)) return true;
  if (el.getAttribute('role') === 'button' && text.length < 32) return true;
  return false;
}

function getRoleByPosition(el) {
  const viewWidth = window.innerWidth || document.documentElement.clientWidth;
  const nodes = [el, ...Array.from(el.children || []).slice(0, 3)];

  for (const node of nodes) {
    const style = window.getComputedStyle(node);
    const parentStyle = node.parentElement ? window.getComputedStyle(node.parentElement) : null;

    if (style.alignSelf === 'flex-end' || style.marginLeft === 'auto' || style.float === 'right') {
      return '用户';
    }

    if (parentStyle?.justifyContent === 'flex-end') {
      return '用户';
    }

    const rect = node.getBoundingClientRect();
    if (node !== el && rect.width > 0 && rect.left > viewWidth * 0.55) {
      return '用户';
    }
  }

  const rect = el.getBoundingClientRect();
  if (rect.width > 0 && rect.left + rect.width / 2 > viewWidth * 0.62) {
    return '用户';
  }

  return 'AI';
}

function getRoleComprehensive(el) {
  let current = el;
  for (let depth = 0; depth < 6; depth += 1) {
    if (!current) break;

    const dataRole = current.getAttribute?.('data-role');
    if (dataRole === 'user') return '用户';
    if (dataRole === 'assistant' || dataRole === 'bot') return 'AI';

    const testId = current.getAttribute?.('data-testid') || '';
    if (/\buser\b|\bhuman\b/i.test(testId)) return '用户';
    if (/\bassistant\b|\bbot\b|\bai\b/i.test(testId)) return 'AI';

    const aria = current.getAttribute?.('aria-label') || '';
    if (/用户|我的/.test(aria)) return '用户';
    if (/助手|豆包|Kimi|AI/.test(aria)) return 'AI';

    current = current.parentElement;
  }

  const selfCls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
  const parentCls = typeof el.parentElement?.className === 'string'
    ? el.parentElement.className.toLowerCase()
    : '';
  const combined = `${selfCls} ${parentCls}`;

  const userWords = [
    'user-message',
    'usermessage',
    'humanmessage',
    'human-turn',
    'humanturn',
    'sender-message',
  ];
  const aiWords = [
    'assistant-message',
    'assistantmessage',
    'botmessage',
    'ai-message',
    'assistant-turn',
    'assistantturn',
    'modelmessage',
  ];

  if (userWords.some((word) => combined.includes(word))) return '用户';
  if (aiWords.some((word) => combined.includes(word))) return 'AI';

  return getRoleByPosition(el);
}

function getMessageTime(el) {
  const selectors = ['time', '[class*="time"]', '[class*="Time"]', '[class*="timestamp"]'];
  for (const selector of selectors) {
    const target = el.querySelector(selector) || el.parentElement?.querySelector(selector);
    const value = normalizeText(
      target?.getAttribute?.('datetime') ||
      target?.getAttribute?.('title') ||
      target?.innerText
    );
    if (value && value.length < 32) {
      return value;
    }
  }
  return '';
}

function filterLeafElements(elements) {
  return elements.filter((el) => !elements.some((other) => other !== el && el.contains(other)));
}

function filterRootElements(elements) {
  return elements.filter((el) => !elements.some((other) => other !== el && other.contains(el)));
}

function uniqueElements(elements) {
  return Array.from(new Set(elements));
}

function isScrollableElement(el) {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  const overflowY = style.overflowY || style.overflow;
  return /(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight + 40;
}

function findKimiHistoryScrollContainer() {
  const direct = document.querySelector('.history.mobile-adaptor');
  if (direct && isScrollableElement(direct)) {
    return direct;
  }

  const groups = Array.from(document.querySelectorAll('.group-list-container, .usage-content-transform, .content'));
  const scrollable = groups.find((node) => isScrollableElement(node));
  if (scrollable) {
    return scrollable;
  }

  const main = document.querySelector('main');
  if (!main) return null;

  let current = main;
  while (current) {
    if (isScrollableElement(current)) {
      return current;
    }
    current = current.parentElement;
  }

  return null;
}

function findChatGlmHistoryScrollContainer() {
  const direct = document.querySelector('.subjects.limitation');
  if (direct && isScrollableElement(direct)) {
    return direct;
  }

  const candidates = Array.from(document.querySelectorAll(
    '.aside-subjects, .history-list, .list, aside [class*="subject"], aside [class*="history"]'
  ));
  const scrollable = candidates.find((node) => isScrollableElement(node));
  if (scrollable) {
    return scrollable;
  }

  return null;
}

function findQianwenHistoryScrollContainer() {
  const direct = document.querySelector('.sider-scrollbar');
  if (direct && isScrollableElement(direct)) {
    return direct;
  }

  const candidates = Array.from(document.querySelectorAll(
    '[class*="overflow-y-auto"], [class*="sider"], [class*="sidebar"]'
  ));
  const scrollable = candidates.find((node) => isScrollableElement(node));
  if (scrollable) {
    return scrollable;
  }

  return null;
}

function getQianwenSelectedHistoryTitle() {
  return normalizeText(
    document.querySelector('.sider-scrollbar [class*="!bg-option"] [class*="text-ellipsis"]')?.innerText
  );
}

function getQianwenCurrentSessionId() {
  const match = window.location.pathname.match(/\/chat\/([a-z0-9]+)/i);
  return match?.[1] || '';
}

function getQianwenApiSearchParams() {
  const preferredEntries = performance.getEntriesByType('resource')
    .map((item) => item.name)
    .filter((name) => name.includes('chat2-api.qianwen.com/api/'));

  const fallback = new URLSearchParams();
  fallback.set('biz_id', 'ai_qwen');
  fallback.set('chat_client', 'h5');
  fallback.set('device', 'pc');
  fallback.set('fr', 'pc');
  fallback.set('pr', 'qwen');
  fallback.set('la', navigator.language || 'zh-CN');
  fallback.set('tz', Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai');

  const preferredPaths = [
    '/api/v2/session/page/list',
    '/api/v1/session/get',
    '/api/v1/session/top/list',
    '/api/v1/model/list',
  ];

  for (const path of preferredPaths) {
    const hit = preferredEntries.find((name) => name.includes(path));
    if (!hit) continue;

    const url = new URL(hit);
    const params = new URLSearchParams();
    ['biz_id', 'chat_client', 'device', 'fr', 'pr', 'ut', 'la', 'tz'].forEach((key) => {
      const value = url.searchParams.get(key);
      if (value) {
        params.set(key, value);
      }
    });

    if (params.get('ut')) {
      return params;
    }
  }

  const anyWithUt = preferredEntries.find((name) => name.includes('ut='));
  if (anyWithUt) {
    const url = new URL(anyWithUt);
    ['biz_id', 'chat_client', 'device', 'fr', 'pr', 'ut', 'la', 'tz'].forEach((key) => {
      const value = url.searchParams.get(key);
      if (value) {
        fallback.set(key, value);
      }
    });
  }

  return fallback;
}

function buildQianwenApiUrl(path, query = {}, withNonce = false) {
  const params = getQianwenApiSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.set(key, String(value));
  });

  if (withNonce) {
    params.set('nonce', Math.random().toString(36).slice(2, 12));
    params.set('timestamp', String(Date.now()));
  }

  return `${QIANWEN_API_ORIGIN}${path}?${params.toString()}`;
}

async function requestQianwenApi(path, options = {}) {
  const {
    method = 'GET',
    query = {},
    body,
    withNonce = false,
  } = options;

  const response = await fetch(buildQianwenApiUrl(path, query, withNonce), {
    method,
    credentials: 'include',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`千问接口请求失败（${response.status}）`);
  }

  const json = await response.json();
  if (json?.success === false) {
    throw new Error(json?.msg || '千问接口返回失败');
  }

  return json;
}

async function fetchQianwenHistoryItemsApi() {
  const seen = new Map();
  let nextToken = '';

  for (let round = 0; round < 20; round += 1) {
    const json = await requestQianwenApi('/api/v2/session/page/list', {
      method: 'POST',
      body: {
        limit: 50,
        next_token: nextToken,
        sort_field: 'modifiedTime',
        need_filter_tag: true,
      },
    });

    const list = Array.isArray(json?.data?.list) ? json.data.list : [];
    list.forEach((item) => {
      const title = normalizeText(item?.title);
      const sessionId = normalizeText(item?.session_id);
      if (!sessionId || !isLikelyHistoryTitle(title)) {
        return;
      }

      seen.set(sessionId, {
        id: sessionId,
        title,
        sessionId,
        sourceUrl: `https://www.qianwen.com/chat/${sessionId}`,
        element: null,
      });
    });

    nextToken = normalizeText(json?.data?.next_token);
    if (!list.length || !nextToken) {
      break;
    }
  }

  return Array.from(seen.values());
}

function extractQianwenRequestText(requestMessages = []) {
  const parts = [];

  requestMessages.forEach((item) => {
    const mimeType = normalizeText(item?.mime_type).toLowerCase();
    const content = cleanQianwenText(item?.content || '');

    if ((mimeType === 'text/plain' || mimeType === 'text/markdown') && content) {
      parts.push(content);
      return;
    }

    if (mimeType === 'image/url') {
      const resourceInfos = Array.isArray(item?.meta_data?.resource_infos)
        ? item.meta_data.resource_infos
        : [];
      const names = resourceInfos
        .map((resource) => normalizeText(resource?.name || resource?.file_name))
        .filter(Boolean);

      parts.push(names.length ? `[图片：${names.join('、')}]` : '[图片]');
    }
  });

  return cleanQianwenText(parts.join('\n'));
}

function extractQianwenResponseText(responseMessages = [], qwenResponseMessages = []) {
  const fragments = [];
  const allMessages = [
    ...(Array.isArray(responseMessages) ? responseMessages : []),
    ...(Array.isArray(qwenResponseMessages) ? qwenResponseMessages : []),
  ];

  allMessages.forEach((item) => {
    const mimeType = normalizeText(item?.mime_type || item?.contentType).toLowerCase();
    const role = normalizeText(item?.role).toLowerCase();

    if (role && role !== 'assistant') {
      return;
    }

    if (typeof item?.content !== 'string') {
      return;
    }

    const content = cleanQianwenText(
      item.content
        .replace(/\[\([^)]+\)\]/g, '')
        .replace(/\[ty-reference\]\(\d+\)/g, '')
        .trim()
    );

    if (!content) {
      return;
    }

    if (mimeType && (mimeType.startsWith('signal/') || mimeType.startsWith('bar/'))) {
      return;
    }

    if (mimeType === 'plugin' || mimeType === 'referencelink') {
      return;
    }

    if (!fragments.includes(content)) {
      fragments.push(content);
    }
  });

  return fragments.join('\n\n').trim();
}

async function fetchQianwenSessionMessages(sessionId) {
  const collected = [];
  let cursor = '';

  for (let round = 0; round < 40; round += 1) {
    const query = {
      return_response_messages: 'true',
      session_id: sessionId,
      event_filter: 'all',
      page_size: round === 0 ? 20 : 50,
    };

    if (cursor) {
      query.pos = cursor;
    }

    const json = await requestQianwenApi('/api/v1/session/msg/list', {
      query,
      withNonce: true,
    });

    const list = Array.isArray(json?.data?.list) ? json.data.list : [];
    if (!list.length) {
      break;
    }

    collected.push(...list);

    const nextCursor = normalizeText(
      json?.data?.next_pos || list[list.length - 1]?.pos
    );
    const hasNext = Boolean(json?.data?.have_next_page);

    if (!hasNext || !nextCursor || nextCursor === cursor) {
      break;
    }

    cursor = nextCursor;
  }

  const ordered = Array.from(
    new Map(
      collected.map((item) => [normalizeText(item?.pos || item?.req_id), item])
    ).values()
  ).sort((left, right) => {
    const leftPos = Number(left?.pos || 0);
    const rightPos = Number(right?.pos || 0);
    return leftPos - rightPos;
  });

  const messages = [];
  ordered.forEach((item) => {
    const requestContent = extractQianwenRequestText(item?.request_messages || []);
    if (requestContent) {
      messages.push({
        role: '用户',
        content: requestContent,
        time: normalizeText(item?.create_time || item?.request_timestamp),
      });
    }

    const responseContent = extractQianwenResponseText(
      item?.response_messages || [],
      item?.qwen_response_messages || []
    );
    if (responseContent) {
      messages.push({
        role: 'AI',
        content: responseContent,
        time: normalizeText(item?.update_time || item?.response_timestamp),
      });
    }
  });

  return dedupeMessages(mergeAdjacentMessages(messages));
}

async function fetchQianwenConversation(item) {
  const sessionId = normalizeText(
    item?.sessionId ||
    item?.id ||
    String(item?.sourceUrl || '').match(/\/chat\/([a-z0-9]+)/i)?.[1]
  );
  if (!sessionId) {
    throw new Error('缺少千问会话标识');
  }

  const messages = await fetchQianwenSessionMessages(sessionId);
  if (!messages.length) {
    throw new Error('未从千问接口提取到消息内容');
  }

  return {
    platform: '千问',
    title: item?.title || '未命名会话',
    sourceUrl: item?.sourceUrl || `https://www.qianwen.com/chat/${sessionId}`,
    exportedAt: new Date().toISOString(),
    messages,
  };
}

function getDeepSeekToken() {
  try {
    const raw = localStorage.getItem('userToken');
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return normalizeText(parsed?.value);
  } catch {
    return '';
  }
}

async function requestDeepSeekApi(path, query = {}) {
  const token = getDeepSeekToken();
  if (!token) {
    throw new Error('未找到 DeepSeek 登录令牌');
  }

  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.set(key, String(value));
  });

  const suffix = params.toString() ? `?${params.toString()}` : '';
  const response = await fetch(`${DEEPSEEK_API_ORIGIN}${path}${suffix}`, {
    credentials: 'include',
    headers: {
      authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error(`DeepSeek 接口请求失败（${response.status}）`);
  }

  const json = await response.json();
  if (json?.code !== 0) {
    throw new Error(json?.msg || 'DeepSeek 接口返回失败');
  }

  return json;
}

async function fetchDeepSeekHistoryItemsApi() {
  const json = await requestDeepSeekApi('/api/v0/chat_session/fetch_page', {
    'lte_cursor.pinned': 'false',
  });

  const sessions = Array.isArray(json?.data?.biz_data?.chat_sessions)
    ? json.data.biz_data.chat_sessions
    : [];

  return sessions
    .map((item) => {
      const sessionId = normalizeText(item?.id);
      const title = normalizeText(item?.title);
      if (!sessionId || !isLikelyHistoryTitle(title) || title === '<｜Assistant｜>') {
        return null;
      }

      return {
        id: sessionId,
        title,
        sessionId,
        sourceUrl: `https://chat.deepseek.com/a/chat/s/${sessionId}`,
        element: null,
      };
    })
    .filter(Boolean);
}

async function openDeepSeekDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('deepseek-chat');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getDeepSeekHistoryCacheEntry(sessionId) {
  const db = await openDeepSeekDb();
  return new Promise((resolve) => {
    const tx = db.transaction('history-message', 'readonly');
    const store = tx.objectStore('history-message');
    const request = store.get(sessionId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

function extractDeepSeekMessageFiles(files = []) {
  const names = files
    .map((file) => normalizeText(file?.file_name || file?.name))
    .filter(Boolean);

  if (!names.length) {
    return '';
  }

  return `[文件：${names.join('、')}]`;
}

function extractDeepSeekMessagesFromCacheEntry(entry) {
  const chatMessages = Array.isArray(entry?.data?.chat_messages)
    ? entry.data.chat_messages
    : [];

  const messages = [];
  chatMessages.forEach((message) => {
    const role = normalizeText(message?.role).toUpperCase();
    const fragments = Array.isArray(message?.fragments) ? message.fragments : [];
    const filePrefix = extractDeepSeekMessageFiles(message?.files || []);

    if (role === 'USER') {
      const requestParts = fragments
        .filter((fragment) => fragment?.type === 'REQUEST')
        .map((fragment) => cleanMessageText(fragment?.content || ''))
        .filter(Boolean);

      const content = cleanMessageText(
        [filePrefix, ...requestParts].filter(Boolean).join('\n')
      );

      if (content) {
        messages.push({
          role: '用户',
          content,
          time: normalizeText(message?.inserted_at),
        });
      }
      return;
    }

    if (role === 'ASSISTANT') {
      const responseParts = fragments
        .filter((fragment) => fragment?.type === 'RESPONSE')
        .map((fragment) => cleanMessageText(fragment?.content || ''))
        .filter(Boolean);

      const content = cleanMessageText(responseParts.join('\n\n'));
      if (content) {
        messages.push({
          role: 'AI',
          content,
          time: normalizeText(message?.inserted_at),
        });
      }
    }
  });

  return dedupeMessages(mergeAdjacentMessages(messages));
}

async function fetchDeepSeekConversation(item, platform) {
  const sessionId = normalizeText(
    item?.sessionId ||
    item?.id ||
    String(item?.sourceUrl || '').match(/\/a\/chat\/s\/([a-z0-9-]+)/i)?.[1]
  );
  if (!sessionId) {
    throw new Error('缺少 DeepSeek 会话标识');
  }

  let cacheEntry = await getDeepSeekHistoryCacheEntry(sessionId);
  let messages = extractDeepSeekMessagesFromCacheEntry(cacheEntry);

  if (!messages.length && platform) {
    const currentSessionId = getDeepSeekCurrentSessionId();
    if (currentSessionId === sessionId) {
      messages = extractDeepSeekMessages();
    }

    const deepSeekItems = scanDeepSeekHistoryItems();
    const latest = deepSeekItems.find((candidate) => candidate.id === sessionId) ||
      deepSeekItems.find((candidate) => candidate.title === item?.title);

    if (!messages.length && latest?.element) {
      const beforeUrl = window.location.href;
      const beforeSignature = getConversationSignature(extractCurrentMessages(platform));

      triggerClick(latest.element);
      await wait(350);
      await waitFor(() => {
        const urlChanged = window.location.href !== beforeUrl && window.location.href.includes(sessionId);
        const sessionChanged = getDeepSeekCurrentSessionId() === sessionId;
        const signatureChanged = getConversationSignature(extractCurrentMessages(platform)) !== beforeSignature;
        return urlChanged || sessionChanged || signatureChanged;
      }, 12000, 350).catch(async () => {
        await wait(1000);
      });

      await waitForStableConversation(platform, 1200, 12000).catch(() => {});
      cacheEntry = await getDeepSeekHistoryCacheEntry(sessionId);
      messages = extractDeepSeekMessagesFromCacheEntry(cacheEntry);

      if (!messages.length) {
        messages = extractDeepSeekMessages();
      }
    }
  }

  if (!messages.length) {
    throw new Error('未提取到 DeepSeek 会话内容');
  }

  const title = normalizeText(
    cacheEntry?.data?.chat_session?.title ||
    item?.title ||
    getCurrentConversationTitle()
  ) || '未命名会话';

  return {
    platform: 'DeepSeek',
    title,
    sourceUrl: item?.sourceUrl || `https://chat.deepseek.com/a/chat/s/${sessionId}`,
    exportedAt: new Date().toISOString(),
    messages,
  };
}

function processMessageElements(elements) {
  return filterLeafElements(Array.from(elements))
    .filter((el) => isVisible(el) && !isSuggestionButton(el))
    .map((el) => ({
      role: getRoleComprehensive(el),
      content: getCleanText(el),
      time: getMessageTime(el),
    }))
    .filter((item) => item.content);
}

function sortElementsInDomOrder(elements) {
  return [...elements].sort((left, right) => {
    if (left === right) return 0;
    const relation = left.compareDocumentPosition(right);
    if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
}

function dedupeMessages(messages) {
  return messages.filter((item, index) => {
    if (index === 0) return true;
    const prev = messages[index - 1];
    return !(prev.role === item.role && prev.content === item.content);
  });
}

function mergeAdjacentMessages(messages) {
  const merged = [];

  messages.forEach((item) => {
    const content = cleanMessageText(item.content);
    if (!content) {
      return;
    }

    const next = { ...item, content };
    const prev = merged[merged.length - 1];

    if (prev && prev.role === next.role) {
      if (!prev.content.includes(next.content)) {
        prev.content = `${prev.content}\n\n${next.content}`.trim();
      }
      if (!prev.time && next.time) {
        prev.time = next.time;
      }
      return;
    }

    merged.push(next);
  });

  return merged;
}

function scoreMessageSet(messages) {
  if (!messages.length) return -1;

  const aiCount = messages.filter((item) => item.role === 'AI').length;
  const endsWithAi = messages[messages.length - 1]?.role === 'AI' ? 1 : 0;
  const totalChars = messages.reduce((sum, item) => sum + item.content.length, 0);

  return (messages.length * 1000) + (aiCount * 120) + (endsWithAi * 180) + totalChars;
}

function chooseBestMessageSet(candidates) {
  const normalized = candidates
    .map((items) => dedupeMessages(items).filter((item) => item.content))
    .filter((items) => items.length >= 2);

  if (!normalized.length) {
    return [];
  }

  normalized.sort((left, right) => scoreMessageSet(right) - scoreMessageSet(left));
  return normalized[0];
}

function extractOrderedMessagesFromElements(elements) {
  return processMessageElements(sortElementsInDomOrder(elements));
}

function countRole(messages, role) {
  return messages.filter((item) => item.role === role).length;
}

function getTailAssistantCandidates() {
  const selectors = [
    '[data-role="assistant"]',
    '[data-role="bot"]',
    '[class*="assistant"]',
    '[class*="Assistant"]',
    '[class*="answer"]',
    '[class*="Answer"]',
    '[class*="reply"]',
    '[class*="Reply"]',
    '[class*="markdown"]',
    '[class*="Markdown"]',
    'article',
    'main section',
  ];

  const seen = new Set();
  const nodes = [];

  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((node) => {
      if (seen.has(node)) return;
      seen.add(node);
      nodes.push(node);
    });
  });

  return sortElementsInDomOrder(nodes)
    .filter((node) => isVisible(node))
    .filter((node) => !node.closest('aside, nav, footer, form'))
    .map((node) => ({
      node,
      role: getRoleComprehensive(node),
      content: getCleanText(node),
      time: getMessageTime(node),
      bottom: node.getBoundingClientRect().bottom,
    }))
    .filter((item) => item.role === 'AI')
    .filter((item) => item.content && item.content.length > 8)
    .filter((item) => !isSuggestionButton(item.node));
}

function recoverTrailingDoubaoAssistant(messages) {
  if (!messages.length) return messages;

  const userCount = countRole(messages, '用户');
  const aiCount = countRole(messages, 'AI');
  if (aiCount >= userCount) {
    return messages;
  }

  const existingContents = new Set(messages.map((item) => item.content));
  const candidates = getTailAssistantCandidates()
    .filter((item) => !existingContents.has(item.content))
    .sort((left, right) => right.bottom - left.bottom || right.content.length - left.content.length);

  if (!candidates.length) {
    return messages;
  }

  const candidate = candidates[0];
  return [
    ...messages,
    {
      role: 'AI',
      content: candidate.content,
      time: candidate.time,
    },
  ];
}

function applyAlternatingFallback(messages) {
  if (!messages.length) return messages;
  const roles = new Set(messages.map((item) => item.role));
  if (roles.size > 1) return messages;
  return messages.map((item, index) => ({
    ...item,
    role: index % 2 === 0 ? '用户' : 'AI',
  }));
}

function extractDoubaoMessages() {
  const candidates = [];

  const dataRoleNodes = document.querySelectorAll('[data-role]');
  if (dataRoleNodes.length >= 2) {
    const messages = Array.from(dataRoleNodes)
      .filter((el) => !isSuggestionButton(el))
      .map((el) => ({
        role: el.getAttribute('data-role') === 'user' ? '用户' : 'AI',
        content: getCleanText(el),
        time: getMessageTime(el),
      }))
      .filter((item) => item.content);

    candidates.push(messages);
  }

  for (const selector of PLATFORMS.doubao.messageSelectors) {
    const messages = processMessageElements(document.querySelectorAll(selector));
    if (messages.length >= 2) {
      candidates.push(messages);
    }
  }

  const mixedNodes = new Set([
    ...document.querySelectorAll('[data-role="user"]'),
    ...document.querySelectorAll('[data-role="assistant"]'),
    ...document.querySelectorAll('[data-role="bot"]'),
    ...document.querySelectorAll('[class*="ChatMessage"]'),
    ...document.querySelectorAll('[class*="MessageItem"]'),
    ...document.querySelectorAll('[class*="messageItem"]'),
    ...document.querySelectorAll('[class*="message-item"]'),
    ...document.querySelectorAll('[class*="reply"]'),
    ...document.querySelectorAll('[class*="Reply"]'),
    ...document.querySelectorAll('[class*="answer"]'),
    ...document.querySelectorAll('[class*="Answer"]'),
    ...document.querySelectorAll('[class*="assistant"]'),
    ...document.querySelectorAll('[class*="Assistant"]'),
  ]);

  const mixedMessages = extractOrderedMessagesFromElements(Array.from(mixedNodes));
  if (mixedMessages.length >= 2) {
    candidates.push(mixedMessages);
  }

  const best = chooseBestMessageSet(candidates);
  const base = best.length ? best : extractByPositionFallback();
  return recoverTrailingDoubaoAssistant(base);
}

async function fetchDoubaoConversation(item, platform) {
  ensureDoubaoApiBridge();

  const conversationId = normalizeText(
    item?.conversationId ||
    item?.id ||
    String(item?.sourceUrl || '').match(/\/chat\/(\d+)/)?.[1] ||
    getDoubaoCurrentConversationId()
  );
  if (!conversationId) {
    throw new Error('缺少豆包会话标识');
  }

  const initialDomMessages = platform
    ? dedupeMessages(mergeAdjacentMessages(extractDoubaoMessages()))
    : [];

  await waitFor(() => {
    const messages = extractDoubaoMessagesFromApi(conversationId);
    return messages.length || (platform ? extractDoubaoMessages().length : 0);
  }, 8000, 250).catch(() => {});

  await loadMoreDoubaoConversation(conversationId, platform).catch(() => {});

  const apiMessages = extractDoubaoMessagesFromApi(conversationId);
  const domMessages = platform
    ? dedupeMessages(mergeAdjacentMessages(extractDoubaoMessages()))
    : [];
  let messages = apiMessages;
  if (!messages.length || scoreMessageSet(domMessages) > scoreMessageSet(messages)) {
    messages = domMessages;
  }
  if (!messages.length || scoreMessageSet(initialDomMessages) > scoreMessageSet(messages)) {
    messages = initialDomMessages;
  }

  if (!messages.length) {
    throw new Error('未提取到豆包会话内容');
  }

  const historyMeta = doubaoApiCache.histories.get(conversationId);
  const cache = getDoubaoConversationCache(conversationId);
  return {
    platform: '豆包',
    title: normalizeText(item?.title || cache?.title || historyMeta?.title || getCurrentConversationTitle()) || '未命名会话',
    sourceUrl: item?.sourceUrl || cache?.sourceUrl || historyMeta?.sourceUrl || buildDoubaoConversationUrl(conversationId),
    exportedAt: new Date().toISOString(),
    messages,
  };
}

function extractKimiMessages() {
  const candidates = [];

  for (const selector of PLATFORMS.kimi.messageSelectors) {
    const elements = Array.from(document.querySelectorAll(selector));
    const rootMessages = filterRootElements(elements)
      .filter((el) => isVisible(el) && !isSuggestionButton(el))
      .map((el) => ({
        role: getRoleComprehensive(el),
        content: getCleanText(el),
        time: getMessageTime(el),
      }))
      .filter((item) => item.content);

    if (rootMessages.length >= 2) {
      candidates.push(mergeAdjacentMessages(rootMessages));
    }

    const leafMessages = processMessageElements(elements);
    if (leafMessages.length >= 2) {
      candidates.push(mergeAdjacentMessages(leafMessages));
    }
  }

  const best = chooseBestMessageSet(candidates);
  return best.length ? best : mergeAdjacentMessages(extractByPositionFallback());
}

function extractDeepSeekMessages() {
  const candidates = [];

  const explicitRoots = filterRootElements(Array.from(document.querySelectorAll('.ds-message, .fbb737a4')));
  const explicitMessages = explicitRoots
    .filter((el) => isVisible(el))
    .map((el) => {
      const aiContent = el.querySelector('.ds-markdown, .ds-think-content');
      const role = aiContent ? 'AI' : '用户';
      const content = getCleanText(aiContent || el);
      return { role, content, time: getMessageTime(el) };
    })
    .filter((item) => item.content);

  if (explicitMessages.length >= 2) {
    candidates.push(mergeAdjacentMessages(explicitMessages));
  }

  const titleRoot = document.querySelector('.ds-virtual-list-visible-items, .ds-virtual-list-items');
  if (titleRoot) {
    const blockMessages = filterRootElements(Array.from(titleRoot.querySelectorAll(':scope > div')))
      .filter((el) => isVisible(el))
      .map((el) => {
        const aiContent = el.querySelector('.ds-markdown, .ds-think-content');
        const role = aiContent ? 'AI' : '用户';
        const content = getCleanText(aiContent || el);
        return { role, content, time: getMessageTime(el) };
      })
      .filter((item) => item.content);

    if (blockMessages.length >= 2) {
      candidates.push(mergeAdjacentMessages(blockMessages));
    }
  }

  const best = chooseBestMessageSet(candidates);
  return best.length ? best : mergeAdjacentMessages(extractByPositionFallback());
}

function cleanChatGlmText(value, ignoredLines = []) {
  const ignored = ignoredLines
    .map((item) => normalizeText(item))
    .filter(Boolean)
    .map((item) => item.replace(/\s+/g, ''));

  const lines = String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u00A0/g, ' '))
    .map((line) => line.trim())
    .filter((line) => {
      const compact = normalizeText(line).replace(/\s+/g, '');
      if (!compact) return false;
      if (isUiNoiseLine(line) || isChatGlmNoiseLine(line)) return false;
      if (ignored.includes(compact)) return false;
      return true;
    });

  while (lines.length && /^ChatGLM(语音.*)?$/u.test(normalizeText(lines[0]))) {
    lines.shift();
  }

  return lines.join('\n').trim();
}

function cleanQianwenText(value) {
  const lines = String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u00A0/g, ' '))
    .map((line) => line.trim())
    .filter((line) => {
      const compact = normalizeText(line);
      if (!compact) return false;
      if (isUiNoiseLine(line) || isQianwenNoiseLine(line)) return false;
      return true;
    });

  return lines.join('\n').trim();
}

function extractQianwenMessages() {
  const roots = sortElementsInDomOrder(
    Array.from(document.querySelectorAll('.questionItem-u8_ahH, .answerItem-sQ6QT6'))
      .filter((node) => isVisible(node))
  );
  const messages = [];

  roots.forEach((root) => {
    if (root.matches('.questionItem-u8_ahH')) {
      const bubble = root.querySelector('.bubble-VIVxZ8') || root;
      const content = cleanQianwenText(bubble.innerText || root.innerText);
      if (content) {
        messages.push({
          role: '用户',
          content,
          time: getMessageTime(root),
        });
      }
      return;
    }

    const paragraphs = Array.from(root.querySelectorAll('.qk-md-paragraph'))
      .map((item) => cleanQianwenText(item.innerText))
      .filter(Boolean)
      .filter((item) => !/^\{".*\}$/.test(item));

    const markdownRoot = root.querySelector('.qk-markdown') || root.querySelector('.markdown-pc-special-class');
    const fallback = cleanQianwenText(markdownRoot?.innerText || root.innerText);
    const content = paragraphs.length ? paragraphs.join('\n\n') : fallback;

    if (content) {
      messages.push({
        role: 'AI',
        content,
        time: getMessageTime(root),
      });
    }
  });

  return mergeAdjacentMessages(messages);
}

function extractChatGlmMessages() {
  const items = filterRootElements(Array.from(document.querySelectorAll('.item.conversation-item')))
    .filter((el) => isVisible(el));

  if (!items.length) {
    return mergeAdjacentMessages(extractByPositionFallback());
  }

  const messages = [];

  items.forEach((item) => {
    const time = getMessageTime(item);

    const questionRoot = item.querySelector('.conversation.question');
    if (questionRoot) {
      const userName = normalizeText(questionRoot.querySelector('.user-name')?.innerText);
      const question = cleanChatGlmText(questionRoot.innerText, [userName]);
      if (question) {
        messages.push({ role: '用户', content: question, time });
      }
    }

    const answerRoot = item.querySelector('.answer-content, .answer .panel, .answer');
    if (answerRoot) {
      const assistantName = normalizeText(item.querySelector('.assistant-name')?.innerText);
      const answer = cleanChatGlmText(answerRoot.innerText, [assistantName, 'ChatGLM']);
      if (answer) {
        messages.push({ role: 'AI', content: answer, time });
      }
    }
  });

  return mergeAdjacentMessages(messages);
}

async function fetchChatGlmConversation(item, platform) {
  ensureChatGlmApiBridge();

  const conversationId = normalizeText(
    item?.conversationId ||
    item?.id ||
    String(item?.sourceUrl || '').match(/[?&]cid=([^&]+)/i)?.[1] ||
    getChatGlmCurrentConversationId()
  );
  if (!conversationId) {
    throw new Error('缺少智谱清言会话标识');
  }

  let cached = getChatGlmCachedConversation(conversationId);
  if (!cached?.messages?.length && platform && getChatGlmCurrentConversationId() === conversationId) {
    await waitFor(() => {
      const latest = getChatGlmCachedConversation(conversationId);
      return latest?.messages?.length || extractChatGlmMessages().length;
    }, 6000, 250).catch(() => {});
    cached = getChatGlmCachedConversation(conversationId);
  }

  const messages = cached?.messages?.length
    ? cached.messages
    : dedupeMessages(mergeAdjacentMessages(extractChatGlmMessages()));
  if (!messages.length) {
    throw new Error('未提取到智谱清言会话内容');
  }

  const historyMeta = chatGlmApiCache.histories.get(conversationId);
  return {
    platform: '智谱清言',
    title: normalizeText(item?.title || cached?.title || historyMeta?.title || getCurrentConversationTitle()) || '未命名会话',
    sourceUrl: item?.sourceUrl || cached?.sourceUrl || historyMeta?.sourceUrl || buildChatGlmConversationUrl(conversationId),
    exportedAt: new Date().toISOString(),
    messages,
  };
}

function extractBySelectors(selectors) {
  for (const selector of selectors) {
    const messages = processMessageElements(document.querySelectorAll(selector));
    if (messages.length >= 2) {
      return messages;
    }
  }
  return extractByPositionFallback();
}

function extractByPositionFallback() {
  const candidateSelectors = [
    '[class*="message"]',
    '[class*="bubble"]',
    '[class*="turn"]',
    '[class*="dialog"]',
  ];

  for (const selector of candidateSelectors) {
    const candidates = filterLeafElements(Array.from(document.querySelectorAll(selector)))
      .filter((el) => {
        const text = normalizeText(el.innerText);
        return isVisible(el) && text && text.length < 8000 && !isSuggestionButton(el);
      });

    if (candidates.length >= 2) {
      const messages = candidates.map((el) => ({
        role: getRoleComprehensive(el),
        content: getCleanText(el),
        time: getMessageTime(el),
      })).filter((item) => item.content);

      if (messages.length > 0) {
        return messages;
      }
    }
  }

  return [];
}

function extractCurrentMessages(platform) {
  if (!platform) return [];
  let raw = [];
  if (platform.name === '豆包') {
    raw = extractDoubaoMessages();
  } else if (platform.name === 'Kimi') {
    raw = extractKimiMessages();
  } else if (platform.name === '千问') {
    raw = extractQianwenMessages();
  } else if (platform.name === '智谱清言') {
    raw = extractChatGlmMessages();
  } else if (platform.name === 'DeepSeek') {
    raw = extractDeepSeekMessages();
  }
  const deduped = dedupeMessages(mergeAdjacentMessages(raw));
  return applyAlternatingFallback(deduped);
}

function getConversationSignature(messages) {
  if (!messages.length) return 'empty';
  const first = messages[0]?.content?.slice(0, 40) || '';
  const last = messages[messages.length - 1]?.content?.slice(0, 40) || '';
  return `${messages.length}:${first}:${last}`;
}

function getCurrentConversationTitle() {
  const selectors = [
    '.sider-scrollbar [class*="!bg-option"] [class*="text-ellipsis"]',
    '.sider-scrollbar [class*="text-ellipsis"]',
    '.history-item.selected .title',
    'h1',
    'title',
    '.ds-page-title',
    '[data-testid*="title"]',
    '[class*="title"]',
    '[class*="Title"]',
    'header h2',
  ];

  for (const selector of selectors) {
    const nodes = Array.from(document.querySelectorAll(selector)).filter(isVisible);
    for (const node of nodes) {
      const rawText = node.tagName === 'TITLE' ? document.title : node.innerText;
      const text = normalizeText(rawText);
      const cleaned = text
        .replace(/\s*-\s*DeepSeek$/u, '')
        .replace(/\s*-\s*通义千问$/u, '')
        .replace(/\s*-\s*千问$/u, '')
        .replace(/\s*-\s*智谱清言$/u, '')
        .trim();
      const candidate = cleaned || text;
      if (isLikelyHistoryTitle(candidate)) {
        return candidate;
      }
    }
  }

  return '';
}

function getFallbackConversationTitle(platform) {
  const title = getCurrentConversationTitle();
  if (title) return title;

  const messages = extractCurrentMessages(platform);
  const firstUser = messages.find((item) => item.role === '用户' && item.content);
  if (firstUser?.content) {
    return firstUser.content.slice(0, 32);
  }

  return '当前会话';
}

function scanDeepSeekHistoryItems() {
  const seen = new Map();
  const roots = sortElementsInDomOrder(
    Array.from(document.querySelectorAll('a[href^="/a/chat/s/"]'))
      .map(resolveClickable)
      .filter((node) => node && isVisible(node))
  );

  roots.forEach((node, index) => {
    const title = normalizeText(
      node.getAttribute?.('title') ||
      node.getAttribute?.('aria-label') ||
      node.innerText
    );

    if (!isLikelyHistoryTitle(title)) return;
    if (title === '<｜Assistant｜>') return;

    const href = node.getAttribute('href') || '';
    const sessionId = href.match(/\/a\/chat\/s\/([a-z0-9-]+)/i)?.[1] || '';
    const id = sessionId || buildHistoryId(node, index, title);
    if (!seen.has(id)) {
      seen.set(id, { id, title, sessionId: sessionId || id, element: node, sourceUrl: sessionId ? `https://chat.deepseek.com/a/chat/s/${sessionId}` : '' });
    }
  });

  return Array.from(seen.values());
}

function scanChatGlmHistoryItems() {
  const seen = new Map();
  const roots = sortElementsInDomOrder(
    Array.from(document.querySelectorAll('.history-item'))
      .map(resolveClickable)
      .filter((node) => node && isVisible(node))
  );

  roots.forEach((node, index) => {
    const titleNode = node.querySelector('.title');
    const title = extractTitleFromBlockText(
      titleNode?.innerText ||
      node.getAttribute?.('title') ||
      node.getAttribute?.('aria-label') ||
      node.innerText
    );

    if (!title) return;

    const id = buildHistoryId(node, index, title);
    if (!seen.has(id)) {
      seen.set(id, { id, title, element: node });
    }
  });

  return Array.from(seen.values());
}

function scanQianwenHistoryItems() {
  const seen = new Map();
  const roots = sortElementsInDomOrder(
    Array.from(document.querySelectorAll(
      '.sider-scrollbar [data-react-window-index] > [class*="cursor-pointer"][class*="rounded-8"], ' +
      '.sider-scrollbar [class*="cursor-pointer"][class*="rounded-8"]'
    ))
      .filter((node) => node && isVisible(node))
  );

  roots.forEach((node, index) => {
    const titleNode = node.querySelector('[class*="text-ellipsis"]');
    const title = extractTitleFromBlockText(
      titleNode?.innerText ||
      node.getAttribute?.('title') ||
      node.getAttribute?.('aria-label') ||
      node.innerText
    );

    if (!title) return;
    if (/^(最近对话|对话分组|我的空间)$/u.test(title)) return;

    const virtualIndex = node.parentElement?.getAttribute?.('data-react-window-index');
    const id = virtualIndex ? `qianwen_${virtualIndex}_${title}` : buildHistoryId(node, index, title);
    if (!seen.has(id)) {
      seen.set(id, { id, title, element: node });
    }
  });

  return Array.from(seen.values());
}

function extractTitleFromBlockText(text) {
  const lines = String(text || '')
    .split('\n')
    .map((line) => normalizeText(line))
    .filter(Boolean);

  for (const line of lines) {
    if (isKimiHistoryMetaLine(line)) continue;
    if (!isLikelyHistoryTitle(line)) continue;
    return line;
  }

  return '';
}

function resolveClickable(node) {
  if (!node) return null;
  if (node.matches?.('a, button, [role="button"]')) return node;
  return node.closest?.('a, button, [role="button"], [class*="item"], [class*="card"], [class*="row"]') || node;
}

function isLikelyHistoryTitle(text) {
  const value = normalizeText(text);
  if (!value) return false;
  if (value.length < 2 || value.length > 120) return false;
  if (HISTORY_EXCLUDE_WORDS.has(value)) return false;
  if (/^查看全部$/u.test(value)) return false;
  if (/^(AI\s*创作|云盘)(\s|[-·•:：].*)?$/u.test(value)) return false;
  if (/^(返回|更多|设置|帮助|清空|删除)$/u.test(value)) return false;
  if (value.split(' ').length > 14) return false;
  return true;
}

function buildHistoryId(el, index, title) {
  const href = el.getAttribute?.('href') || el.closest?.('a')?.getAttribute?.('href') || '';
  const attrId = el.getAttribute?.('data-id') ||
    el.getAttribute?.('data-chat-id') ||
    el.getAttribute?.('data-session-id') ||
    el.getAttribute?.('data-conversation-id');

  return attrId || href || `${title}__${index}`;
}

function getKimiConversationIdFromHref(href = '') {
  const match = String(href || '').match(/\/chat\/([^/?]+)/i);
  return normalizeText(match?.[1]);
}

function scanKimiHistoryPageItems() {
  const roots = sortElementsInDomOrder(
    Array.from(document.querySelectorAll('.history-item-container a.history-link, .history-item-container .history-link'))
      .map(resolveClickable)
      .filter((node) => node && isVisible(node))
  );
  const seen = new Map();

  roots.forEach((node, index) => {
    const titleNode = node.querySelector('.title') || node.querySelector('[class*="title"]');
    const title = extractTitleFromBlockText(
      titleNode?.innerText ||
      node.getAttribute?.('title') ||
      node.getAttribute?.('aria-label') ||
      node.innerText
    );

    if (!title) return;

    const href = node.getAttribute?.('href') || node.closest?.('a')?.getAttribute?.('href') || '';
    const conversationId = getKimiConversationIdFromHref(href);
    const id = conversationId || buildHistoryId(node, index, title);
    if (!seen.has(id)) {
      seen.set(id, {
        id,
        title,
        conversationId: conversationId || id,
        sourceUrl: conversationId ? buildKimiConversationUrl(conversationId) : '',
        element: node,
      });
    }
  });

  return Array.from(seen.values());
}

function mergeKimiHistoryItems(apiItems = [], domItems = []) {
  const domByConversationId = new Map();
  const domByTitle = new Map();

  domItems.forEach((item) => {
    const conversationId = normalizeText(item?.conversationId || item?.id);
    const title = normalizeText(item?.title);
    if (conversationId) {
      domByConversationId.set(conversationId, item);
    }
    if (title && !domByTitle.has(title)) {
      domByTitle.set(title, item);
    }
  });

  const merged = apiItems.map((item) => {
    const conversationId = normalizeText(item?.conversationId || item?.id);
    const title = normalizeText(item?.title);
    const domMatch = domByConversationId.get(conversationId) || domByTitle.get(title) || null;

    return {
      ...item,
      conversationId: conversationId || normalizeText(domMatch?.conversationId),
      sourceUrl: item?.sourceUrl || domMatch?.sourceUrl || '',
      element: item?.element || domMatch?.element || null,
    };
  });

  domItems.forEach((item) => {
    const conversationId = normalizeText(item?.conversationId || item?.id);
    const alreadyExists = merged.some((candidate) =>
      normalizeText(candidate?.conversationId || candidate?.id) === conversationId
    );
    if (!alreadyExists) {
      merged.push(item);
    }
  });

  return merged;
}

async function collectKimiHistoryPageItems() {
  const container = findKimiHistoryScrollContainer();
  if (!container) {
    return scanKimiHistoryPageItems();
  }

  const originalTop = container.scrollTop;
  const seen = new Map();
  let previousCount = -1;
  let stableRounds = 0;

  container.scrollTop = 0;
  await wait(120);

  for (let round = 0; round < 80; round += 1) {
    const items = scanKimiHistoryPageItems();
    items.forEach((item) => {
      if (!seen.has(item.id)) {
        seen.set(item.id, item);
      }
    });

    if (seen.size === previousCount) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
      previousCount = seen.size;
    }

    const reachedBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 12;
    if (reachedBottom && stableRounds >= 2) {
      break;
    }

    container.scrollTop = Math.min(
      container.scrollTop + Math.max(280, Math.floor(container.clientHeight * 0.9)),
      container.scrollHeight
    );
    await wait(180);
  }

  container.scrollTop = originalTop;
  await wait(80);

  return Array.from(seen.values());
}

async function collectChatGlmHistoryItems() {
  const container = findChatGlmHistoryScrollContainer();
  if (!container) {
    return scanChatGlmHistoryItems();
  }

  const originalTop = container.scrollTop;
  const seen = new Map();
  let previousCount = -1;
  let stableRounds = 0;

  container.scrollTop = 0;
  await wait(120);

  for (let round = 0; round < 60; round += 1) {
    const items = scanChatGlmHistoryItems();
    items.forEach((item) => {
      if (!seen.has(item.id)) {
        seen.set(item.id, item);
      }
    });

    if (seen.size === previousCount) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
      previousCount = seen.size;
    }

    const reachedBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 12;
    if (reachedBottom && stableRounds >= 2) {
      break;
    }

    container.scrollTop = Math.min(
      container.scrollTop + Math.max(280, Math.floor(container.clientHeight * 0.9)),
      container.scrollHeight
    );
    await wait(180);
  }

  container.scrollTop = originalTop;
  await wait(80);

  return Array.from(seen.values());
}

function mergeChatGlmHistoryItems(apiItems, domItems) {
  const domByTitle = new Map(
    domItems.map((item) => [normalizeText(item.title), item])
  );
  const merged = new Map();

  apiItems.forEach((item) => {
    const normalizedTitle = normalizeText(item.title);
    const domMatch = domByTitle.get(normalizedTitle);
    merged.set(item.id, {
      ...item,
      element: item.element || domMatch?.element || null,
    });
  });

  domItems.forEach((item) => {
    const existing = Array.from(merged.values()).find((candidate) =>
      normalizeText(candidate.title) === normalizeText(item.title)
    );
    if (existing) {
      if (!existing.element && item.element) {
        existing.element = item.element;
      }
      return;
    }
    merged.set(item.id, item);
  });

  return Array.from(merged.values());
}

async function collectQianwenHistoryItems() {
  try {
    const apiItems = await fetchQianwenHistoryItemsApi();
    if (apiItems.length) {
      return apiItems;
    }
  } catch {
    // 千问接口异常时回退到 DOM 扫描，避免整个列表直接不可用。
  }

  const container = findQianwenHistoryScrollContainer();
  if (!container) {
    return scanQianwenHistoryItems();
  }

  const originalTop = container.scrollTop;
  const seen = new Map();
  let previousCount = -1;
  let stableRounds = 0;

  container.scrollTop = 0;
  await wait(120);

  for (let round = 0; round < 60; round += 1) {
    const items = scanQianwenHistoryItems();
    items.forEach((item) => {
      if (!seen.has(item.id)) {
        seen.set(item.id, item);
      }
    });

    if (seen.size === previousCount) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
      previousCount = seen.size;
    }

    const reachedBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 12;
    if (reachedBottom && stableRounds >= 2) {
      break;
    }

    container.scrollTop = Math.min(
      container.scrollTop + Math.max(280, Math.floor(container.clientHeight * 0.9)),
      container.scrollHeight
    );
    await wait(180);
  }

  container.scrollTop = originalTop;
  await wait(80);

  return Array.from(seen.values());
}

async function listHistoryItems(platform) {
  if (platform?.name === 'Kimi') {
    try {
      const apiItems = await fetchKimiHistoryItemsApi();
      if (isKimiHistoryPage()) {
        const domItems = await collectKimiHistoryPageItems();
        const merged = mergeKimiHistoryItems(apiItems, domItems);
        if (merged.length >= 1) {
          return merged;
        }
      }
      if (apiItems.length >= 1) {
        return apiItems;
      }
    } catch {
      // Kimi API 不可用时回退到 DOM 列表。
    }
  }

  if (platform?.name === '豆包') {
    ensureDoubaoApiBridge();
    const domItems = scanHistoryItems(platform);
    const domByTitle = new Map(domItems.map((item) => [normalizeText(item.title), item]));
    const apiItems = getDoubaoCachedHistoryItems();
    if (apiItems.length) {
      const merged = apiItems.map((item) => ({
        ...item,
        element: item.element || domByTitle.get(normalizeText(item.title))?.element || null,
      }));
      if (merged.length >= 1) {
        return merged;
      }
    }
  }

  if (platform?.name === 'DeepSeek') {
    try {
      const apiItems = await fetchDeepSeekHistoryItemsApi();
      if (apiItems.length >= 1) {
        return apiItems;
      }
    } catch {
      // DeepSeek 接口异常时回退 DOM 列表。
    }
  }

  if (platform?.name === '千问' && isQianwenPage()) {
    const items = await collectQianwenHistoryItems();
    if (items.length >= 1) {
      return items;
    }
  }

  if (platform?.name === '智谱清言' && isChatGlmPage()) {
    ensureChatGlmApiBridge();
    const domItems = await collectChatGlmHistoryItems();
    const apiItems = getChatGlmCachedHistoryItems();
    const items = apiItems.length
      ? mergeChatGlmHistoryItems(apiItems, domItems)
      : domItems;
    if (items.length >= 1) {
      return items;
    }
  }

  if (platform?.name === 'DeepSeek') {
    const items = scanDeepSeekHistoryItems();
    if (items.length >= 1) {
      return items;
    }

    if (!isDeepSeekSignInPage()) {
      return [{
        id: '__current__',
        title: getFallbackConversationTitle(platform),
        element: null,
        syntheticCurrent: true,
      }];
    }
  }

  if (platform?.name === 'Kimi' && isKimiHistoryPage()) {
    const historyPageItems = await collectKimiHistoryPageItems();
    if (historyPageItems.length >= 2) {
      return historyPageItems;
    }
  }

  return scanHistoryItems(platform);
}

function scanHistoryItems(platform) {
  const selectors = platform?.historySelectors || [];

  for (const selector of selectors) {
    const seen = new Map();
    const nodes = Array.from(document.querySelectorAll(selector))
      .map(resolveClickable)
      .filter((node) => node && isVisible(node));

    nodes.forEach((node, index) => {
      const title = normalizeText(
        node.getAttribute?.('title') ||
        node.getAttribute?.('aria-label') ||
        node.innerText
      );

      if (!isLikelyHistoryTitle(title)) {
        return;
      }

      const id = buildHistoryId(node, index, title);
      if (!seen.has(id)) {
        seen.set(id, { id, title, element: node });
      }
    });

    if (seen.size >= 2) {
      return Array.from(seen.values());
    }
  }

  const sidebarCandidates = Array.from(document.querySelectorAll('aside, nav, [class*="sidebar"]'))
    .filter(isVisible);

  for (const root of sidebarCandidates) {
    const seen = new Map();
    const nodes = Array.from(root.querySelectorAll('a, button, [role="button"]'))
      .filter(isVisible);

    nodes.forEach((node, index) => {
      const title = normalizeText(
        node.getAttribute?.('title') ||
        node.getAttribute?.('aria-label') ||
        node.innerText
      );

      if (!isLikelyHistoryTitle(title)) {
        return;
      }

      const id = buildHistoryId(node, index, title);
      if (!seen.has(id)) {
        seen.set(id, { id, title, element: node });
      }
    });

    if (seen.size >= 2) {
      return Array.from(seen.values());
    }
  }

  return [];
}

function triggerClick(element) {
  element.scrollIntoView({ block: 'center' });
  const eventOptions = { bubbles: true, cancelable: true, view: window };
  element.dispatchEvent(new MouseEvent('mouseenter', eventOptions));
  element.dispatchEvent(new MouseEvent('mousedown', eventOptions));
  element.dispatchEvent(new MouseEvent('mouseup', eventOptions));
  element.click();
}

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs = 15000, intervalMs = 300) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await predicate();
    if (result) return result;
    await wait(intervalMs);
  }
  throw new Error('等待页面内容加载超时');
}

async function waitForStableConversation(platform, minimumStableMs = 1200, timeoutMs = 18000) {
  let lastSignature = '';
  let lastChangeAt = Date.now();

  await waitFor(() => {
    const messages = extractCurrentMessages(platform);
    if (!messages.length) {
      return false;
    }

    const signature = getConversationSignature(messages);
    if (signature !== lastSignature) {
      lastSignature = signature;
      lastChangeAt = Date.now();
      return false;
    }

    return Date.now() - lastChangeAt >= minimumStableMs;
  }, timeoutMs, 350);

  return extractCurrentMessages(platform);
}

function findHistoryItemById(platform, id) {
  return scanHistoryItems(platform).find((item) => item.id === id) || null;
}

async function findHistoryItemByIdAsync(platform, id) {
  const items = await listHistoryItems(platform);
  return items.find((item) => item.id === id) || null;
}

async function openHistoryItem(platform, item) {
  if (item.syntheticCurrent || item.id === '__current__') {
    await waitForStableConversation(platform);
    return;
  }

  if (platform.name === 'Kimi') {
    const currentConversationId = getKimiCurrentConversationId();
    if (currentConversationId && currentConversationId === normalizeText(item.conversationId || item.id)) {
      await waitForStableConversation(platform);
      return;
    }
  }

  let latest = await findHistoryItemByIdAsync(platform, item.id) ||
    scanHistoryItems(platform).find((candidate) => candidate.title === item.title);

  if (!latest?.element && platform.name === '智谱清言') {
    latest = (await collectChatGlmHistoryItems()).find((candidate) => candidate.title === item.title) || latest;
  }

  if (!latest?.element && platform.name === '豆包') {
    latest = scanHistoryItems(platform).find((candidate) => candidate.title === item.title) || latest;
  }

  if (!latest?.element && platform.name === 'Kimi' && isKimiHistoryPage()) {
    latest = (await collectKimiHistoryPageItems()).find((candidate) =>
      normalizeText(candidate.conversationId || candidate.id) === normalizeText(item.conversationId || item.id) ||
      normalizeText(candidate.title) === normalizeText(item.title)
    ) || latest;
  }

  if (!latest?.element) {
    if (platform.name === 'Kimi') {
      throw new Error('Kimi 历史项未绑定到页面卡片，请在历史页面刷新列表后重试');
    }
    throw new Error('未在页面中找到对应的历史会话');
  }

  const beforeMessages = extractCurrentMessages(platform);
  const beforeSignature = getConversationSignature(beforeMessages);
  const beforeUrl = window.location.href;
  const beforeSelectedTitle = platform.name === '千问' ? getQianwenSelectedHistoryTitle() : '';

  triggerClick(latest.element);
  await wait(500);

  await waitFor(() => {
    const currentMessages = extractCurrentMessages(platform);
    if (currentMessages.length === 0) return false;
    const currentSignature = getConversationSignature(currentMessages);

    if (platform.name === '千问') {
      const selectedTitle = getQianwenSelectedHistoryTitle();
      const selectionChanged = selectedTitle && selectedTitle === normalizeText(item.title);
      return selectionChanged && (currentSignature !== beforeSignature || window.location.href !== beforeUrl || selectedTitle !== beforeSelectedTitle);
    }

    return currentSignature !== beforeSignature || window.location.href !== beforeUrl;
  }, 18000, 500).catch(async () => {
    // 某些平台点击当前会话时不会变化，至少等一轮异步渲染完成。
    await wait(1200);
  });

  await waitForStableConversation(platform);
}

async function returnToKimiHistoryPage() {
  if (isKimiHistoryPage()) {
    return;
  }

  window.history.back();
  await waitFor(() => isKimiHistoryPage(), 12000, 350);
  await wait(250);
}

function getExportConversation(platform, preferredTitle) {
  const messages = extractCurrentMessages(platform);
  if (!messages.length) {
    throw new Error('当前会话未提取到消息内容');
  }

  return {
    platform: platform.name,
    title: preferredTitle || getCurrentConversationTitle() || '未命名会话',
    sourceUrl: window.location.href,
    exportedAt: new Date().toISOString(),
    messages,
  };
}

function sendRuntimeMessage(payload) {
  try {
    chrome.runtime.sendMessage(payload);
  } catch {
    // side panel 关闭时允许静默失败
  }
}

async function exportSelectedHistories(sessionId, ids) {
  const platform = detectPlatform();
  if (!platform) {
    throw new Error('当前页面不是受支持的平台');
  }

  const startedFromKimiHistoryPage = platform.name === 'Kimi' && isKimiHistoryPage();

  const available = await listHistoryItems(platform);
  const targets = ids
    .map((id) => available.find((item) => item.id === id))
    .filter(Boolean);

  if (!targets.length) {
    throw new Error('未找到可导出的历史会话');
  }

  for (let index = 0; index < targets.length; index += 1) {
    const item = targets[index];
    const current = index + 1;

    sendRuntimeMessage({
      type: 'ppfuture:export-progress',
      sessionId,
      current,
      total: targets.length,
      title: item.title,
      statusText: '正在打开会话',
    });

    try {
      let conversation;

      if (platform.name === '千问' && (item.sessionId || /^[a-z0-9]{24,}$/i.test(item.id))) {
        sendRuntimeMessage({
          type: 'ppfuture:export-progress',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          statusText: '正在读取千问会话',
        });

        conversation = await fetchQianwenConversation(item);
      } else if (platform.name === '豆包') {
        ensureDoubaoApiBridge();
        await openHistoryItem(platform, item);

        sendRuntimeMessage({
          type: 'ppfuture:export-progress',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          statusText: '正在读取豆包会话',
        });

        conversation = await fetchDoubaoConversation({
          ...item,
          conversationId: getDoubaoCurrentConversationId() || item.conversationId || item.id,
          sourceUrl: buildDoubaoConversationUrl(getDoubaoCurrentConversationId() || item.conversationId || item.id),
        }, platform);
      } else if (platform.name === '智谱清言') {
        ensureChatGlmApiBridge();
        await openHistoryItem(platform, item);

        const conversationId = getChatGlmCurrentConversationId();
        if (!conversationId) {
          throw new Error('未找到智谱清言会话标识');
        }

        sendRuntimeMessage({
          type: 'ppfuture:export-progress',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          statusText: '正在读取智谱清言会话',
        });

        await waitFor(() => {
          const cached = getChatGlmCachedConversation(conversationId);
          return cached?.messages?.length || extractChatGlmMessages().length;
        }, 12000, 300).catch(async () => {
          await waitForStableConversation(platform, 1200, 8000).catch(() => {});
        });

        conversation = await fetchChatGlmConversation({
          ...item,
          id: conversationId,
          conversationId,
          sourceUrl: buildChatGlmConversationUrl(conversationId),
        }, platform);
      } else if (platform.name === 'DeepSeek' && (item.sessionId || /^[a-z0-9-]{24,}$/i.test(item.id))) {
        sendRuntimeMessage({
          type: 'ppfuture:export-progress',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          statusText: '正在读取 DeepSeek 会话',
        });

        conversation = await fetchDeepSeekConversation(item, platform);
      } else {
        await openHistoryItem(platform, item);

        sendRuntimeMessage({
          type: 'ppfuture:export-progress',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          statusText: '正在提取内容',
        });

        const stableMessages = await waitForStableConversation(platform, 1400, 12000);
        conversation = {
          ...getExportConversation(platform, item.title),
          title: item.title || getCurrentConversationTitle() || '未命名会话',
          messages: stableMessages,
        };
      }

      sendRuntimeMessage({
        type: 'ppfuture:export-conversation',
        sessionId,
        current,
        total: targets.length,
        conversation,
      });
    } catch (error) {
      sendRuntimeMessage({
        type: 'ppfuture:export-item-failed',
        sessionId,
        current,
        total: targets.length,
        title: item.title,
        error: error.message || '导出失败',
      });
    }

    if (startedFromKimiHistoryPage && current < targets.length) {
      sendRuntimeMessage({
        type: 'ppfuture:export-progress',
        sessionId,
        current,
        total: targets.length,
        title: item.title,
        statusText: '正在返回历史页',
      });

      try {
        await returnToKimiHistoryPage();
      } catch (error) {
        sendRuntimeMessage({
          type: 'ppfuture:export-item-failed',
          sessionId,
          current,
          total: targets.length,
          title: item.title,
          error: `返回历史页失败：${error.message || error}`,
        });
        break;
      }
    }
  }

  sendRuntimeMessage({
    type: 'ppfuture:export-complete',
    sessionId,
    total: targets.length,
  });
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (!request?.action) return undefined;

  const platform = detectPlatform();

  if (request.action === 'ppfuture:listHistories') {
    if (!platform) {
      sendResponse({ success: false, error: '请先打开 Kimi、豆包、DeepSeek、智谱清言或千问页面' });
      return true;
    }

    if (platform.name === 'DeepSeek' && isDeepSeekSignInPage()) {
      sendResponse({ success: false, error: '请先登录 DeepSeek 并打开一个对话页面' });
      return true;
    }

    listHistoryItems(platform)
      .then((items) => {
        sendResponse({
          success: true,
          platform: platform.name,
          histories: items.map(({ id, title }) => ({ id, title })),
        });
      })
      .catch((error) => {
        sendResponse({ success: false, error: error.message || '读取历史会话失败' });
      });
    return true;
  }

  if (request.action === 'ppfuture:extractCurrent') {
    if (!platform) {
      sendResponse({ success: false, error: '当前页面不在支持列表中' });
      return true;
    }

    if (platform.name === '千问') {
      const sessionId = getQianwenCurrentSessionId();
      if (!sessionId) {
        sendResponse({ success: false, error: '当前千问页面未打开具体会话' });
        return true;
      }

      fetchQianwenConversation({
        id: sessionId,
        sessionId,
        title: getCurrentConversationTitle() || '当前会话',
        sourceUrl: window.location.href,
      })
        .then((conversation) => sendResponse({ success: true, conversation }))
        .catch((error) => sendResponse({ success: false, error: error.message || '当前会话提取失败' }));
      return true;
    }

    if (platform.name === '豆包') {
      ensureDoubaoApiBridge();
      const conversationId = getDoubaoCurrentConversationId();
      if (!conversationId) {
        sendResponse({ success: false, error: '当前豆包页面未打开具体会话' });
        return true;
      }

      fetchDoubaoConversation({
        id: conversationId,
        conversationId,
        title: getCurrentConversationTitle() || '当前会话',
        sourceUrl: buildDoubaoConversationUrl(conversationId),
      }, platform)
        .then((conversation) => sendResponse({ success: true, conversation }))
        .catch((error) => sendResponse({ success: false, error: error.message || '当前会话提取失败' }));
      return true;
    }

    if (platform.name === 'DeepSeek') {
      const sessionId = getDeepSeekCurrentSessionId();
      if (!sessionId) {
        sendResponse({ success: false, error: '当前 DeepSeek 页面未打开具体会话' });
        return true;
      }

      fetchDeepSeekConversation({
        id: sessionId,
        sessionId,
        title: getCurrentConversationTitle() || '当前会话',
        sourceUrl: window.location.href,
      }, platform)
        .then((conversation) => sendResponse({ success: true, conversation }))
        .catch((error) => sendResponse({ success: false, error: error.message || '当前会话提取失败' }));
      return true;
    }

    if (platform.name === '智谱清言') {
      ensureChatGlmApiBridge();
      const conversationId = getChatGlmCurrentConversationId();
      if (!conversationId) {
        sendResponse({ success: false, error: '当前智谱清言页面未打开具体会话' });
        return true;
      }

      fetchChatGlmConversation({
        id: conversationId,
        conversationId,
        title: getCurrentConversationTitle() || '当前会话',
        sourceUrl: buildChatGlmConversationUrl(conversationId),
      }, platform)
        .then((conversation) => sendResponse({ success: true, conversation }))
        .catch((error) => sendResponse({ success: false, error: error.message || '当前会话提取失败' }));
      return true;
    }

    try {
      const conversation = getExportConversation(platform, getCurrentConversationTitle());
      sendResponse({ success: true, conversation });
    } catch (error) {
      sendResponse({ success: false, error: error.message || '当前会话提取失败' });
    }
    return true;
  }

  if (request.action === 'ppfuture:exportSelected') {
    if (!platform) {
      sendResponse({ success: false, error: '当前页面不在支持列表中' });
      return true;
    }

    sendResponse({ success: true });

    exportSelectedHistories(request.sessionId, request.ids || [])
      .catch((error) => {
        sendRuntimeMessage({
          type: 'ppfuture:export-fatal',
          sessionId: request.sessionId,
          error: error.message || '批量导出失败',
        });
      });

    return false;
  }

  return undefined;
});

if (isChatGlmPage()) {
  ensureChatGlmApiBridge();
}

if (isDoubaoPage()) {
  ensureDoubaoApiBridge();
}
