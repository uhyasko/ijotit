// ijotit background: adds the right-click "add to ijotit" item for selected text.
const MENU_ID = 'ijotit-add';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: 'add to ijotit', contexts: ['selection'] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;
  const source = tab?.url || info.pageUrl || '';
  const text = source ? `${info.selectionText}\n\nfrom: ${source}` : info.selectionText;
  const now = Date.now();
  const note = { id: now.toString(36) + Math.random().toString(36).slice(2, 7), text, created: now, updated: now };

  const data = await chrome.storage.local.get(['notes']);
  const notes = Array.isArray(data.notes) ? data.notes : [];
  notes.push(note);
  await chrome.storage.local.set({ notes, currentId: note.id });

  // a quick "+1" on the toolbar icon so you know it worked
  await chrome.action.setBadgeBackgroundColor({ color: '#000080' });
  await chrome.action.setBadgeText({ text: '+1' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2500);
});
