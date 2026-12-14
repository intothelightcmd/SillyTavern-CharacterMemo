const MODULE_NAME = 'character_memo';
const EXTENSION_PATH = 'third-party/SillyTavern-CharacterMemo';

const CLASSIC_GAMES = Object.freeze({
    galaga: { clear: 'RESET', save: 'FIRE / 저장' },
    pacman: { clear: 'GAME RESET', save: '저장' },
    bubble: { clear: '방울 비우기', save: 'POP! 저장' },
    mines: { clear: '새 게임', save: '저장' },
    gameboy: { clear: 'B · 비우기', save: 'A · 저장' },
});

// These ten designs use a fixed heading and a separate, live character label.
const RECORD_THEMES = Object.freeze({
    powerpuff: {
        title: 'POWERPUFF GIRLS', caption: 'TOWNSVILLE // GIRLS ON DUTY',
        tag: "TODAY'S MISSION", save: '저장!',
    },
    sims: {
        title: 'LIVE MODE', caption: 'THE SIMS // ACTIVE HOUSEHOLD',
        tag: 'SIM PROFILE', save: '저장',
    },
    pixel: {
        title: 'CHARACTER_NOTE.TXT', caption: 'MEMO_OS // SLOT_01',
        tag: 'QUEST LOG', save: 'SAVE',
    },
    modernwarfare: {
        title: 'CHARPAD // FIELD NOTES', caption: 'TASK FORCE · OPERATOR DOSSIER',
        role: 'CALLSIGN', save: 'SAVE INTEL',
    },
    hydra: {
        title: 'HYDRA CENTRAL', caption: 'LEVEL OMEGA · COMPLIANCE RECORD',
        role: 'ASSET', save: 'SEAL FILE',
    },
    biohazard: {
        title: 'UMBRELLA CONTAINMENT', caption: 'BIOHAZARD RESEARCH TERMINAL',
        role: 'SPECIMEN', save: 'LOG DATA',
    },
    halflife: {
        title: 'BLACK MESA // HEV AUX', caption: 'ANOMALOUS MATERIALS LABORATORY',
        role: 'PERSONNEL', save: 'ARCHIVE',
    },
    fallout: {
        title: 'VAULT-TEC PERSONAL LOG', caption: 'OVERSEER APPROVED // VAULT 13',
        role: 'RESIDENT', save: 'STORE LOG',
    },
    deadspace: {
        title: 'RIG // PERSONAL LOG', caption: 'CONCORDANCE EXTRACTION CORP.',
        role: 'CREW', save: 'SYNC RIG',
    },
    intothelight: {
        title: 'INTO THE LIGHT', caption: 'OCCULT CASE NOTES',
        role: 'CASE FILE', save: 'SEAL NOTE',
    },
});

export const THEME_VALUES = Object.freeze([
    'st',
    'smoke',
    'ink',
    'matrix',
    'cloud',
    'milk',
    'notebook',
    'desktop',
    'typewriter',
    'editor',
    'eink',
    'aqua',
    'prism',
    'gryffindor',
    'slytherin',
    'ravenclaw',
    'hufflepuff',
    'darkmark',
    'riddle',
    'shield',
    'nightcity',
    'powerpuff',
    'rowdyruff',
    'sims',
    'pixel',
    'modernwarfare',
    'hydra',
    'biohazard',
    'halflife',
    'fallout',
    'deadspace',
    'intothelight',
    ...Object.keys(CLASSIC_GAMES),
]);

const THEME_SET = new Set(THEME_VALUES);
const BLOCKED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: 1,
    theme: 'st',
    collapsed: false,
    notes: {},
    layout: {
        panel: { left: null, top: null, width: null, height: null },
        launcher: { left: null, top: null },
    },
});

let initialized = false;
let context = null;
let settings = null;
let currentIdentity = null;
let dirty = false;
let panelDrag = null;
let launcherDrag = null;
let resizeStart = null;
let suppressLauncherClick = false;
let refs = {};

function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteOrNull(value) {
    return Number.isFinite(value) ? value : null;
}

function normalizeNote(value) {
    if (typeof value === 'string') {
        return { text: value, name: '', avatar: '', updatedAt: '' };
    }

    if (!isRecord(value) || typeof value.text !== 'string') {
        return null;
    }

    return {
        text: value.text,
        name: typeof value.name === 'string' ? value.name : '',
        avatar: typeof value.avatar === 'string' ? value.avatar : '',
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '',
    };
}

function normalizeNotes(value) {
    const notes = {};
    if (!isRecord(value)) {
        return notes;
    }

    for (const [key, rawNote] of Object.entries(value)) {
        if (!key || BLOCKED_OBJECT_KEYS.has(key)) {
            continue;
        }

        const note = normalizeNote(rawNote);
        if (note) {
            notes[key] = note;
        }
    }

    return notes;
}

export function normalizeSettings(value) {
    const raw = isRecord(value) ? value : {};
    const rawLayout = isRecord(raw.layout) ? raw.layout : {};
    const rawPanel = isRecord(rawLayout.panel) ? rawLayout.panel : {};
    const rawLauncher = isRecord(rawLayout.launcher) ? rawLayout.launcher : {};

    return {
        schemaVersion: 1,
        theme: THEME_SET.has(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
        collapsed: Boolean(raw.collapsed),
        notes: normalizeNotes(raw.notes),
        layout: {
            panel: {
                left: finiteOrNull(rawPanel.left),
                top: finiteOrNull(rawPanel.top),
                width: finiteOrNull(rawPanel.width),
                height: finiteOrNull(rawPanel.height),
            },
            launcher: {
                left: finiteOrNull(rawLauncher.left),
                top: finiteOrNull(rawLauncher.top),
            },
        },
    };
}

export function createCharacterIdentity(sourceContext) {
    if (!sourceContext || sourceContext.groupId) {
        return null;
    }

    const rawId = sourceContext.characterId;
    if (rawId === undefined || rawId === null || rawId === '') {
        return null;
    }

    const index = Number(rawId);
    const character = Number.isInteger(index) ? sourceContext.characters?.[index] : null;
    if (!character) {
        return null;
    }

    const avatar = String(character.avatar ?? character.data?.avatar ?? '').trim();
    const name = String(character.name ?? character.data?.name ?? sourceContext.name2 ?? '이름 없는 캐릭터').trim();
    if (!avatar && !name) {
        return null;
    }

    return {
        key: avatar ? `avatar:${avatar}` : `name:${name}`,
        avatar,
        name: name || '이름 없는 캐릭터',
    };
}

export function migrateCharacterNoteForRename(notes, oldAvatar, newAvatar) {
    if (!isRecord(notes)) {
        return false;
    }

    const previousAvatar = String(oldAvatar ?? '').trim();
    const nextAvatar = String(newAvatar ?? '').trim();
    if (!previousAvatar || !nextAvatar || previousAvatar === nextAvatar) {
        return false;
    }

    const previousKey = `avatar:${previousAvatar}`;
    const nextKey = `avatar:${nextAvatar}`;
    const note = normalizeNote(notes[previousKey]);
    if (!note) {
        return false;
    }

    notes[nextKey] = { ...note, avatar: nextAvatar };
    delete notes[previousKey];
    return true;
}

export function parseBackupPayload(payload) {
    if (!isRecord(payload)) {
        throw new Error('백업 파일의 최상위 값이 객체가 아닙니다.');
    }

    let data = payload;
    if (payload.format === 'sillytavern-character-memo') {
        if (!isRecord(payload.data)) {
            throw new Error('백업 파일에 data 객체가 없습니다.');
        }
        data = payload.data;
    }

    if (!isRecord(data.notes)) {
        throw new Error('백업 파일에 notes 객체가 없습니다.');
    }

    return {
        theme: THEME_SET.has(data.theme) ? data.theme : null,
        notes: normalizeNotes(data.notes),
    };
}

function getLiveContext() {
    return globalThis.SillyTavern?.getContext?.() ?? context;
}

function getSettings(sourceContext) {
    const normalized = normalizeSettings(sourceContext.extensionSettings?.[MODULE_NAME]);
    sourceContext.extensionSettings[MODULE_NAME] = normalized;
    return normalized;
}

function notify(type, message) {
    const notifier = globalThis.toastr?.[type];
    if (typeof notifier === 'function') {
        notifier(message);
    }
}

function requestSettingsSave() {
    try {
        const result = getLiveContext()?.saveSettingsDebounced?.();
        if (result && typeof result.catch === 'function') {
            result.catch(() => notify('error', 'CHARPAD 설정을 저장하지 못했습니다.'));
        }
    } catch {
        notify('error', 'CHARPAD 설정을 저장하지 못했습니다.');
    }
}

async function renderTemplate(name) {
    const liveContext = getLiveContext();
    if (typeof liveContext?.renderExtensionTemplateAsync === 'function') {
        return liveContext.renderExtensionTemplateAsync(EXTENSION_PATH, name);
    }

    const response = await fetch(`/scripts/extensions/${EXTENSION_PATH}/${name}.html`);
    if (!response.ok) {
        throw new Error(`템플릿을 불러오지 못했습니다: ${name}`);
    }
    return response.text();
}

async function waitForSettingsHost() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
        const host = document.querySelector('#extensions_settings2') ?? document.querySelector('#extensions_settings');
        if (host) {
            return host;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return null;
}

async function mountUi() {
    if (!document.querySelector('#cm-root')) {
        document.body.insertAdjacentHTML('beforeend', await renderTemplate('panel'));
    }

    if (!document.querySelector('#cm-settings')) {
        const host = await waitForSettingsHost();
        if (host) {
            host.insertAdjacentHTML('beforeend', await renderTemplate('settings'));
        }
    }

    refs = {
        root: document.querySelector('#cm-root'),
        launcher: document.querySelector('#cm-launcher'),
        panel: document.querySelector('#cm-panel'),
        dragHandle: document.querySelector('#cm-drag-handle'),
        title: document.querySelector('#cm-title'),
        caption: document.querySelector('#cm-caption'),
        recordTag: document.querySelector('#cm-record-tag'),
        recordName: document.querySelector('#cm-record-name'),
        textarea: document.querySelector('#cm-textarea'),
        lineNumbers: document.querySelector('#cm-line-numbers'),
        editorTab: document.querySelector('#cm-editor-tab'),
        dirtyDot: document.querySelector('#cm-dirty-dot'),
        status: document.querySelector('#cm-status'),
        save: document.querySelector('#cm-save'),
        clear: document.querySelector('#cm-clear'),
        copy: document.querySelector('#cm-copy'),
        collapse: document.querySelector('#cm-collapse'),
        close: document.querySelector('#cm-close'),
        themeSelect: document.querySelector('#cm-theme-select'),
        resetLayout: document.querySelector('#cm-reset-layout'),
        exportButton: document.querySelector('#cm-export'),
        importButton: document.querySelector('#cm-import'),
        importFile: document.querySelector('#cm-import-file'),
    };

    if (!refs.root || !refs.panel || !refs.launcher || !refs.textarea) {
        throw new Error('CHARPAD UI를 만들지 못했습니다.');
    }
}

function formatSavedTime(value) {
    if (!value) {
        return '';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '';
    }

    return new Intl.DateTimeFormat('ko-KR', {
        hour: 'numeric',
        minute: '2-digit',
    }).format(date);
}

function slugifyName(value) {
    const slug = String(value || 'character')
        .toLowerCase()
        .replace(/[^a-z0-9가-힣]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug || 'character';
}

function updateLineNumbers() {
    const count = Math.max(1, refs.textarea.value.split('\n').length);
    refs.lineNumbers.textContent = Array.from({ length: count }, (_, index) => index + 1).join('\n');
}

function updateEditorTab() {
    const name = currentIdentity?.name ?? 'character';
    const textNode = [...refs.editorTab.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
    if (textNode) {
        textNode.textContent = `${slugifyName(name)}.md `;
    }
}

function setDirty(nextDirty) {
    dirty = Boolean(nextDirty && currentIdentity);
    refs.status.classList.toggle('is-dirty', dirty);
    refs.dirtyDot.classList.toggle('is-active', dirty);
    if (dirty) {
        refs.status.textContent = '저장 안 됨';
    }
}

function updateAvailability(enabled) {
    refs.textarea.disabled = !enabled;
    refs.save.disabled = !enabled;
    refs.clear.disabled = !enabled;
    refs.copy.disabled = !enabled;
}

export function getPanelHeading(theme, name, collapsed = false) {
    const design = THEME_SET.has(theme) && RECORD_THEMES[theme];
    if (!name) {
        return { title: 'CHARPAD', caption: '개별 캐릭터 채팅을 선택해 주세요.', owner: '' };
    }
    if (!design) {
        return { title: `${name} 메모`, caption: '', owner: '' };
    }

    const owner = design.role ? `${design.role} // ${name}` : name;
    return { title: design.title, caption: collapsed ? owner : design.caption, owner };
}

// Updating labels must never reload the textarea or clear a pending edit.
function updatePanelHeading() {
    const { title, caption, owner } = getPanelHeading(settings.theme, currentIdentity?.name, settings.collapsed);
    refs.title.textContent = title;
    refs.caption.textContent = caption;
    refs.panel.setAttribute('aria-label', owner ? `${title} · ${owner}` : '캐릭터별 메모장');
    if (refs.owner) {
        refs.owner.textContent = owner;
        refs.owner.title = owner;
    }
    if (currentIdentity) {
        refs.textarea.placeholder = `${currentIdentity.name}에 관해 기억해둘 내용을 적어두세요...`;
    }
}

function loadIdentity(identity) {
    currentIdentity = identity;
    dirty = false;
    refs.status.classList.remove('is-dirty');
    refs.dirtyDot.classList.remove('is-active');

    updatePanelHeading();
    if (!identity) {
        refs.textarea.value = '';
        refs.textarea.placeholder = '그룹 채팅과 캐릭터 미선택 화면에서는 메모를 사용할 수 없습니다.';
        refs.status.textContent = '캐릭터 없음';
        updateAvailability(false);
        updateLineNumbers();
        updateEditorTab();
        return;
    }

    const note = settings.notes[identity.key];
    refs.textarea.value = note?.text ?? '';
    refs.status.textContent = note?.updatedAt ? `저장됨 · ${formatSavedTime(note.updatedAt)}` : '새 메모';
    updateAvailability(true);
    updateLineNumbers();
    updateEditorTab();
}

function persistCurrentNote({ showToast = true } = {}) {
    if (!currentIdentity) {
        return false;
    }

    const text = refs.textarea.value;
    const updatedAt = new Date().toISOString();
    if (text.length === 0) {
        delete settings.notes[currentIdentity.key];
    } else {
        settings.notes[currentIdentity.key] = {
            text,
            name: currentIdentity.name,
            avatar: currentIdentity.avatar,
            updatedAt,
        };
    }

    dirty = false;
    refs.status.classList.remove('is-dirty');
    refs.dirtyDot.classList.remove('is-active');
    refs.status.textContent = text.length === 0 ? '빈 메모' : `저장됨 · ${formatSavedTime(updatedAt)}`;
    requestSettingsSave();

    if (showToast) {
        notify('success', '메모를 저장했습니다.');
    }
    return true;
}

function syncCharacter({ promptOnChange = true } = {}) {
    const identity = createCharacterIdentity(getLiveContext());
    if (identity?.key === currentIdentity?.key) {
        if (identity && identity.name !== currentIdentity.name) {
            currentIdentity = identity;
            updatePanelHeading();
            updateEditorTab();
        }
        return;
    }

    if (dirty && currentIdentity && promptOnChange) {
        const shouldSave = globalThis.confirm(
            `"${currentIdentity.name}" 메모가 저장되지 않았습니다.\n\n확인: 저장하고 전환\n취소: 저장하지 않고 전환`,
        );
        if (shouldSave) {
            persistCurrentNote({ showToast: false });
        }
    }

    loadIdentity(identity);
}

function applyTheme(theme) {
    const nextTheme = THEME_SET.has(theme) ? theme : 'st';
    const game = CLASSIC_GAMES[nextTheme];
    settings.theme = nextTheme;
    refs.root.dataset.theme = nextTheme;
    refs.panel.dataset.theme = nextTheme;
    refs.root.classList.toggle('cm-classic-game', Boolean(game));
    refs.clear.textContent = game?.clear ?? '비우기';
    const design = RECORD_THEMES[nextTheme];
    refs.root.classList.toggle('cm-record', Boolean(design));
    refs.root.classList.toggle('cm-tagged', Boolean(design?.tag));
    refs.root.classList.toggle('cm-inset', Boolean(design?.role));
    refs.recordTag.textContent = design?.tag ?? '';
    if (refs.owner) {
        refs.owner.textContent = '';
        refs.owner.removeAttribute('title');
    }
    refs.owner = design?.role
        ? refs.root.querySelector(`.cm-meta-${nextTheme} .cm-owner`)
        : design?.tag ? refs.recordName : null;
    refs.save.textContent = design?.save ?? game?.save ?? '저장';
    if (design) {
        refs.save.title = '메모 저장 (Ctrl+S)';
        refs.save.setAttribute('aria-label', `${design.save} · 메모 저장`);
    } else {
        refs.save.removeAttribute('title');
        refs.save.removeAttribute('aria-label');
    }
    updatePanelHeading();
    if (game) {
        refs.clear.title = '현재 캐릭터의 메모 비우기';
        refs.clear.setAttribute('aria-label', `${game.clear} · 메모 비우기`);
    } else {
        refs.clear.removeAttribute('title');
        refs.clear.removeAttribute('aria-label');
    }
    if (refs.themeSelect) {
        refs.themeSelect.value = nextTheme;
    }
}

function applyCollapsedState() {
    refs.panel.classList.toggle('is-collapsed', settings.collapsed);
    updatePanelHeading();
    const icon = refs.collapse.querySelector('i');
    if (icon) {
        icon.className = settings.collapsed ? 'fa-solid fa-window-maximize' : 'fa-solid fa-window-minimize';
    }
    refs.collapse.title = settings.collapsed ? '펼치기' : '접기';
    refs.collapse.setAttribute('aria-label', settings.collapsed ? '메모 펼치기' : '메모 접기');
}

function applyStoredLayout() {
    const panel = settings.layout.panel;
    if (panel.left !== null) {
        refs.panel.style.left = `${panel.left}px`;
        refs.panel.style.right = 'auto';
    }
    if (panel.top !== null) {
        refs.panel.style.top = `${panel.top}px`;
    }
    if (panel.width !== null) {
        refs.panel.style.width = `${Math.max(300, panel.width)}px`;
    }
    if (panel.height !== null) {
        refs.panel.style.height = `${Math.max(250, panel.height)}px`;
    }

    const launcher = settings.layout.launcher;
    if (launcher.left !== null) {
        refs.launcher.style.left = `${launcher.left}px`;
        refs.launcher.style.right = 'auto';
    }
    if (launcher.top !== null) {
        refs.launcher.style.top = `${launcher.top}px`;
        refs.launcher.style.bottom = 'auto';
    }
}

function clampFixedElement(element, margin = 8) {
    if (element.hidden) {
        return;
    }

    const rect = element.getBoundingClientRect();
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    const left = Math.min(maxLeft, Math.max(margin, rect.left));
    const top = Math.min(maxTop, Math.max(margin, rect.top));

    if (Math.abs(left - rect.left) > 0.5 || Math.abs(top - rect.top) > 0.5) {
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
        element.style.right = 'auto';
        element.style.bottom = 'auto';
    }
}

function openPanel() {
    syncCharacter({ promptOnChange: true });
    refs.panel.hidden = false;
    refs.launcher.hidden = true;
    requestAnimationFrame(() => {
        clampFixedElement(refs.panel);
        if (!settings.collapsed) {
            refs.textarea.focus();
        }
    });
}

function closePanel() {
    if (dirty) {
        const shouldSave = globalThis.confirm('저장하지 않은 메모가 있습니다. 저장하고 닫을까요?');
        if (!shouldSave) {
            return;
        }
        persistCurrentNote({ showToast: false });
    }

    refs.panel.hidden = true;
    refs.launcher.hidden = false;
    requestAnimationFrame(() => clampFixedElement(refs.launcher));
}

async function copyMemo() {
    if (!currentIdentity) {
        return;
    }

    const text = refs.textarea.value;
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.append(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
    }
    notify('success', '메모를 복사했습니다.');
}

function clearMemo() {
    if (!currentIdentity) {
        return;
    }

    if (!globalThis.confirm(`"${currentIdentity.name}" 메모를 완전히 비울까요?`)) {
        return;
    }

    refs.textarea.value = '';
    delete settings.notes[currentIdentity.key];
    dirty = false;
    refs.status.classList.remove('is-dirty');
    refs.dirtyDot.classList.remove('is-active');
    refs.status.textContent = '빈 메모';
    updateLineNumbers();
    requestSettingsSave();
    notify('success', '메모를 비웠습니다.');
}

function resetLayout() {
    settings.layout = structuredClone(DEFAULT_SETTINGS.layout);
    settings.collapsed = false;

    for (const property of ['left', 'top', 'right', 'bottom', 'width', 'height']) {
        refs.panel.style.removeProperty(property);
        refs.launcher.style.removeProperty(property);
    }

    applyCollapsedState();
    requestSettingsSave();
    notify('success', '메모장 위치와 크기를 초기화했습니다.');
}

function exportBackup() {
    if (dirty) {
        const shouldSave = globalThis.confirm('현재 메모가 저장되지 않았습니다. 먼저 저장하고 백업을 내보낼까요?');
        if (!shouldSave) {
            return;
        }
        persistCurrentNote({ showToast: false });
    }

    const payload = {
        format: 'sillytavern-character-memo',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
            theme: settings.theme,
            notes: settings.notes,
        },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `character-memo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    notify('success', 'CHARPAD 백업을 내보냈습니다.');
}

async function importBackup(file) {
    if (!file) {
        return;
    }
    if (dirty) {
        const shouldSave = globalThis.confirm('현재 메모가 저장되지 않았습니다. 먼저 저장하고 백업을 불러올까요?');
        if (!shouldSave) {
            return;
        }
        persistCurrentNote({ showToast: false });
    }
    if (file.size > 5 * 1024 * 1024) {
        throw new Error('백업 파일이 5MB보다 큽니다.');
    }

    const payload = JSON.parse(await file.text());
    const imported = parseBackupPayload(payload);
    const count = Object.keys(imported.notes).length;
    const shouldImport = globalThis.confirm(
        `${count}개 캐릭터의 메모를 불러옵니다.\n같은 캐릭터의 기존 메모는 백업 내용으로 덮어씁니다. 계속할까요?`,
    );
    if (!shouldImport) {
        return;
    }

    settings.notes = { ...settings.notes, ...imported.notes };
    if (imported.theme) {
        applyTheme(imported.theme);
    }
    requestSettingsSave();
    loadIdentity(createCharacterIdentity(getLiveContext()));
    notify('success', `${count}개 캐릭터의 메모를 불러왔습니다.`);
}

function persistPanelPosition(left, top) {
    settings.layout.panel.left = Math.round(left);
    settings.layout.panel.top = Math.round(top);
    requestSettingsSave();
}

function persistPanelSize() {
    const rect = refs.panel.getBoundingClientRect();
    settings.layout.panel.width = Math.round(rect.width);
    settings.layout.panel.height = Math.round(rect.height);
    requestSettingsSave();
}

function persistLauncherPosition(left, top) {
    settings.layout.launcher.left = Math.round(left);
    settings.layout.launcher.top = Math.round(top);
    requestSettingsSave();
}

function updateDragTarget(drag, event, element) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.targetLeft = drag.left + dx;
    drag.targetTop = drag.top + dy;
    if (Math.abs(dx) + Math.abs(dy) > 3) {
        drag.moved = true;
    }
    // Direct pointer feedback is intentional: rAF batching in v0.1.2 felt slower in live use.
    element.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
}

function finishDrag(element, drag, { clearBottom = false } = {}) {
    element.style.transform = '';
    element.classList.remove('is-dragging');
    if (!drag.moved) {
        return;
    }

    const maxLeft = Math.max(8, window.innerWidth - drag.width - 8);
    const maxTop = Math.max(8, window.innerHeight - drag.height - 8);
    drag.targetLeft = Math.min(maxLeft, Math.max(8, drag.targetLeft));
    drag.targetTop = Math.min(maxTop, Math.max(8, drag.targetTop));
    element.style.left = `${drag.targetLeft}px`;
    element.style.top = `${drag.targetTop}px`;
    element.style.right = 'auto';
    if (clearBottom) {
        element.style.bottom = 'auto';
    }
}

function bindDragging() {
    refs.dragHandle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || event.target.closest('button') || window.matchMedia('(max-width: 700px)').matches) {
            return;
        }
        const rect = refs.panel.getBoundingClientRect();
        panelDrag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            targetLeft: rect.left,
            targetTop: rect.top,
            moved: false,
        };
        refs.panel.classList.add('is-dragging');
        refs.dragHandle.setPointerCapture(event.pointerId);
    });

    refs.dragHandle.addEventListener('pointermove', (event) => {
        if (!panelDrag || event.pointerId !== panelDrag.pointerId) {
            return;
        }
        updateDragTarget(panelDrag, event, refs.panel);
    });

    const finishPanelDrag = (event) => {
        if (!panelDrag || event.pointerId !== panelDrag.pointerId) {
            return;
        }
        const completedDrag = panelDrag;
        if (event.type === 'pointerup') {
            updateDragTarget(completedDrag, event, refs.panel);
        }
        finishDrag(refs.panel, completedDrag);
        if (completedDrag.moved) {
            persistPanelPosition(completedDrag.targetLeft, completedDrag.targetTop);
        }
        panelDrag = null;
    };
    refs.dragHandle.addEventListener('pointerup', finishPanelDrag);
    refs.dragHandle.addEventListener('pointercancel', finishPanelDrag);

    refs.launcher.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || window.matchMedia('(max-width: 700px)').matches) {
            return;
        }
        const rect = refs.launcher.getBoundingClientRect();
        launcherDrag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            targetLeft: rect.left,
            targetTop: rect.top,
            moved: false,
        };
        refs.launcher.classList.add('is-dragging');
        refs.launcher.setPointerCapture(event.pointerId);
    });

    refs.launcher.addEventListener('pointermove', (event) => {
        if (!launcherDrag || event.pointerId !== launcherDrag.pointerId) {
            return;
        }
        updateDragTarget(launcherDrag, event, refs.launcher);
    });

    const finishLauncherDrag = (event) => {
        if (!launcherDrag || event.pointerId !== launcherDrag.pointerId) {
            return;
        }
        const completedDrag = launcherDrag;
        if (event.type === 'pointerup') {
            updateDragTarget(completedDrag, event, refs.launcher);
        }
        suppressLauncherClick = completedDrag.moved;
        finishDrag(refs.launcher, completedDrag, { clearBottom: true });
        if (completedDrag.moved) {
            persistLauncherPosition(completedDrag.targetLeft, completedDrag.targetTop);
        }
        launcherDrag = null;
    };
    refs.launcher.addEventListener('pointerup', finishLauncherDrag);
    refs.launcher.addEventListener('pointercancel', finishLauncherDrag);

    refs.panel.addEventListener('pointerdown', () => {
        resizeStart = { width: refs.panel.offsetWidth, height: refs.panel.offsetHeight };
    });
    document.addEventListener('pointerup', () => {
        if (!resizeStart || settings.collapsed || refs.panel.hidden) {
            resizeStart = null;
            return;
        }
        const resized = Math.abs(refs.panel.offsetWidth - resizeStart.width) > 1
            || Math.abs(refs.panel.offsetHeight - resizeStart.height) > 1;
        if (resized) {
            persistPanelSize();
        }
        resizeStart = null;
    });
}

function bindUiEvents() {
    refs.textarea.addEventListener('input', () => {
        setDirty(true);
        updateLineNumbers();
    });

    refs.save.addEventListener('click', () => persistCurrentNote());
    refs.clear.addEventListener('click', clearMemo);
    refs.copy.addEventListener('click', copyMemo);
    refs.close.addEventListener('click', closePanel);
    refs.collapse.addEventListener('click', () => {
        settings.collapsed = !settings.collapsed;
        applyCollapsedState();
        requestSettingsSave();
    });

    refs.launcher.addEventListener('click', () => {
        if (suppressLauncherClick) {
            suppressLauncherClick = false;
            return;
        }
        openPanel();
    });

    refs.themeSelect?.addEventListener('change', () => {
        applyTheme(refs.themeSelect.value);
        requestSettingsSave();
    });
    refs.resetLayout?.addEventListener('click', resetLayout);
    refs.exportButton?.addEventListener('click', exportBackup);
    refs.importButton?.addEventListener('click', () => refs.importFile?.click());
    refs.importFile?.addEventListener('change', async () => {
        try {
            await importBackup(refs.importFile.files?.[0]);
        } catch (error) {
            notify('error', error instanceof Error ? error.message : '백업 파일을 불러오지 못했습니다.');
        } finally {
            refs.importFile.value = '';
        }
    });

    document.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'm') {
            event.preventDefault();
            refs.panel.hidden ? openPanel() : closePanel();
            return;
        }
        if (!refs.panel.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            persistCurrentNote();
            return;
        }
        if (!refs.panel.hidden && event.key === 'Escape') {
            closePanel();
        }
    });

    window.addEventListener('beforeunload', (event) => {
        if (!dirty) {
            return;
        }
        event.preventDefault();
        event.returnValue = '';
    });

    window.addEventListener('resize', () => {
        requestAnimationFrame(() => {
            clampFixedElement(refs.panel);
            clampFixedElement(refs.launcher);
        });
    });

    bindDragging();
}

function bindSillyTavernEvents() {
    const liveContext = getLiveContext();
    const eventSource = liveContext?.eventSource;
    const eventTypes = liveContext?.event_types ?? liveContext?.eventTypes ?? {};
    if (!eventSource?.on) {
        return;
    }

    const scheduleSync = () => setTimeout(() => syncCharacter(), 0);
    for (const eventName of ['CHAT_CHANGED', 'CHARACTER_SELECTED']) {
        const eventType = eventTypes[eventName];
        if (eventType) {
            eventSource.on(eventType, scheduleSync);
        }
    }

    const characterRenamed = eventTypes.CHARACTER_RENAMED;
    if (characterRenamed) {
        eventSource.on(characterRenamed, (oldAvatar, newAvatar) => {
            const previousAvatar = String(oldAvatar ?? '').trim();
            const nextAvatar = String(newAvatar ?? '').trim();
            if (!previousAvatar || !nextAvatar || previousAvatar === nextAvatar) {
                return;
            }

            const previousKey = `avatar:${previousAvatar}`;
            const nextKey = `avatar:${nextAvatar}`;
            const noteMoved = migrateCharacterNoteForRename(settings.notes, previousAvatar, nextAvatar);

            if (currentIdentity?.key === previousKey) {
                currentIdentity = {
                    ...currentIdentity,
                    key: nextKey,
                    avatar: nextAvatar,
                };
            }

            if (noteMoved) {
                requestSettingsSave();
            }
        });
    }
}

export async function init() {
    if (initialized || document.querySelector('#cm-root')) {
        return;
    }

    context = globalThis.SillyTavern?.getContext?.();
    if (!context?.extensionSettings) {
        return;
    }

    settings = getSettings(context);
    await mountUi();
    applyTheme(settings.theme);
    applyCollapsedState();
    applyStoredLayout();
    bindUiEvents();
    bindSillyTavernEvents();
    syncCharacter({ promptOnChange: false });
    refs.panel.hidden = true;
    refs.launcher.hidden = false;
    requestAnimationFrame(() => clampFixedElement(refs.launcher));
    initialized = true;
}

export function onActivate() {
    const liveContext = globalThis.SillyTavern?.getContext?.();
    const appReady = liveContext?.event_types?.APP_READY ?? liveContext?.eventTypes?.APP_READY;

    const start = () => {
        void init().catch((error) => {
            notify('error', 'CHARPAD를 시작하지 못했습니다.');
            globalThis.console?.error?.('[CHARPAD] initialization failed', error);
        });
    };

    if (liveContext?.eventSource?.on && appReady) {
        liveContext.eventSource.on(appReady, start);
        return;
    }

    setTimeout(start, 0);
}
