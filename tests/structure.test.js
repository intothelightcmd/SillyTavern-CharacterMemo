import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { THEME_VALUES, normalizeSettings, parseBackupPayload } from '../index.js';

const projectUrl = new URL('../', import.meta.url);
const classicGames = ['galaga', 'pacman', 'bubble', 'mines', 'gameboy'];

test('all CHARPAD selectors referenced by index.js exist in templates', async () => {
    const [source, panel, settings] = await Promise.all([
        readFile(new URL('index.js', projectUrl), 'utf8'),
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('settings.html', projectUrl), 'utf8'),
    ]);

    const markup = `${panel}\n${settings}`;
    const selectors = [...source.matchAll(/querySelector\('\#(cm-[^']+)'\)/g)].map((match) => match[1]);
    const uniqueSelectors = [...new Set(selectors)];

    for (const id of uniqueSelectors) {
        assert.match(markup, new RegExp(`id=["']${id}["']`), `Missing template id: ${id}`);
    }
});

test('settings and CSS cover every declared theme', async () => {
    const [settings, css] = await Promise.all([
        readFile(new URL('settings.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);

    for (const theme of THEME_VALUES) {
        assert.match(settings, new RegExp(`value=["']${theme}["']`), `Missing theme option: ${theme}`);
        assert.match(css, new RegExp(`data-theme=[\\"']${theme}[\\"']`), `Missing theme CSS: ${theme}`);
    }
});

test('theme catalogue groups all 37 themes and special themes have local artwork', async () => {
    const [settings, panel, css] = await Promise.all([
        readFile(new URL('settings.html', projectUrl), 'utf8'),
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);
    const specialThemes = [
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
        ...classicGames,
    ];

    assert.equal(new Set(THEME_VALUES).size, 37);
    const options = [...settings.matchAll(/<option value="([^"]+)"/gu)].map(([, value]) => value);
    assert.deepEqual(options.sort(), [...THEME_VALUES].sort());
    for (const label of ['기본 테마', '마법·오컬트 세계', '카툰·픽셀 세계', '작전·연구소 세계', '폐허·미래 세계', '고전 게임']) {
        assert.match(settings, new RegExp(`<optgroup label=["']${label}["']`));
    }
    for (const theme of specialThemes) {
        assert.match(panel, new RegExp(`cm-symbol-${theme}`), `Missing special artwork: ${theme}`);
        assert.match(panel, new RegExp(`cm-meta-${theme}`), `Missing special metadata: ${theme}`);
        assert.match(css, new RegExp(`data-theme=["']${theme}["']\\] \\.cm-symbol-${theme}`), `Artwork is not activated: ${theme}`);
        assert.match(css, new RegExp(`data-theme=["']${theme}["']\\] \\.cm-meta-${theme}`), `Metadata is not activated: ${theme}`);
    }
    assert.doesNotMatch(panel, /(?:src|href)=["']https?:/u);
});

test('vector theme artwork is embedded directly without SVG use references', async () => {
    const panel = await readFile(new URL('panel.html', projectUrl), 'utf8');
    const vectorThemes = [
        'gryffindor',
        'slytherin',
        'ravenclaw',
        'hufflepuff',
        'darkmark',
        'shield',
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
        ...classicGames,
    ];

    assert.doesNotMatch(panel, /<use\b/u);
    for (const theme of vectorThemes) {
        const artwork = new RegExp(`<svg class=["']cm-theme-symbol cm-symbol-${theme}["'][^>]*viewBox=["']0 0 100 100["'][^>]*>\\s*<(?:path|circle|rect)\\b`, 'g');
        assert.equal(
            [...panel.matchAll(artwork)].length,
            2,
            `Artwork must be embedded in both launcher and header for ${theme}`,
        );
    }
});

test('the four restored launchers keep their own artwork when the panel is closed', async () => {
    const panel = await readFile(new URL('panel.html', projectUrl), 'utf8');
    const launcher = panel.match(/<button id="cm-launcher"[^>]*>([\s\S]*?)<\/button>/u)[1];
    const symbols = new Map(
        [...launcher.matchAll(/<svg class="cm-theme-symbol cm-symbol-([\w-]+)"[^>]*>([\s\S]*?)<\/svg>/gu)]
            .map(([, theme, svg]) => [theme, svg]),
    );

    for (const theme of ['powerpuff', 'rowdyruff']) {
        const accents = [...symbols.get(theme).matchAll(/class="cm-icon-accent-([abc])"/gu)];
        assert.deepEqual(accents.map((match) => match[1]), ['a', 'b', 'c']);
    }
    assert.equal(symbols.get('powerpuff').match(/<ellipse class="cm-icon-main"/gu)?.length, 3);
    assert.match(symbols.get('modernwarfare'), /<circle\b[^>]*fill="none"/u);
    assert.match(symbols.get('deadspace'), /<path\b[^>]*fill="none"/u);
    assert.match(symbols.get('deadspace'), /<circle class="cm-icon-accent-b"/u);
});

test('classic game themes survive settings normalization and backup import with the same note', () => {
    const key = 'avatar:player.png';
    const text = 'ㄱ\n두 번째 줄';
    for (const theme of classicGames) {
        const data = normalizeSettings({ theme, notes: { [key]: { text } } });
        assert.equal(data.theme, theme);
        const restored = parseBackupPayload({ format: 'sillytavern-character-memo', data });
        assert.equal(restored.theme, theme);
        assert.equal(restored.notes[key].text, text);
    }
});

test('Minesweeper keeps tiles outside the shared plain memo field', async () => {
    const [panel, css] = await Promise.all([
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);
    assert.equal(panel.match(/<textarea\b/gu)?.length, 1);
    const frame = panel.match(/<div class="cm-mine-decor" aria-hidden="true">([\s\S]*?)<\/div>/u)?.[1];
    assert.ok(frame);
    assert.doesNotMatch(frame, /<textarea/u);
    for (const side of ['top', 'left', 'right', 'bottom']) {
        assert.ok(frame.includes(`cm-mine-${side}`));
    }
    assert.match(css, /data-theme="mines"\] \.cm-mine-decor\s*\{[^}]*pointer-events:\s*none/u);
    assert.match(css, /data-theme="mines"\]\s*\{[^}]*--cm-editor:\s*#d5d5d5;/u);
    assert.match(css, /data-theme="mines"\] \.cm-textarea\s*\{[^}]*background:\s*var\(--cm-editor\) !important;/u);
});

test('mockup-restored themes keep their defining artwork and Umbrella label', async () => {
    const [settings, panel, css] = await Promise.all([
        readFile(new URL('settings.html', projectUrl), 'utf8'),
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);

    assert.match(settings, /<option value="biohazard">엄브렐라<\/option>/u);
    assert.match(panel, /cm-symbol-powerpuff[^>]*>[\s\S]*?<circle class="cm-icon-accent-a"/u);
    assert.match(css, /data-theme="pixel"\] \.cm-prism-strip\s*\{[^}]*display:\s*block/u);
});

test('Umbrella uses the same red and white canopy in the header and transparent launcher', async () => {
    const [panel, css] = await Promise.all([
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);
    const symbol = /<svg class="cm-theme-symbol cm-symbol-biohazard"[^>]*>([\s\S]*?)<\/svg>/u;
    const artwork = (markup) => markup.match(symbol)[1].replace(/\s+/gu, ' ').trim();
    const launcher = artwork(panel.match(/<button id="cm-launcher"[^>]*>[\s\S]*?<\/button>/u)[0]);
    const header = artwork(panel.match(/<header\b[\s\S]*?<\/header>/u)[0]);
    assert.equal(launcher, header);
    assert.match(launcher, /fill="#fff"/u);
    assert.match(launcher, /fill="currentColor"/u);
    assert.equal(launcher.match(/M50 50\b/gu)?.length, 4);
    assert.doesNotMatch(launcher, /<circle\b|cm-icon-frame/u);

    const button = css.match(/data-theme="biohazard"\] \.cm-launcher\s*\{([^}]*)\}/u)[1];
    assert.match(button, /background:\s*transparent;/u);
    assert.match(button, /border:\s*0;/u);
    assert.doesNotMatch(button, /clip-path:|(?:width|height):/u);
});

test('Rowdyruff matches the approved restrained dossier mockup', async () => {
    const [panel, css] = await Promise.all([
        readFile(new URL('panel.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);

    assert.match(panel, /cm-meta-rowdyruff"><span>RAMPAGE LOG<\/span><span>BRICK · BOOMER · BUTCH<\/span>/u);
    assert.match(panel, /class="cm-editor-tag">DO NOT DELETE<\/span>/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-header\s*\{[^}]*background:\s*#17191c/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-header\s*\{[^}]*border-image:\s*linear-gradient\(90deg/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-prism-strip\s*\{[^}]*display:\s*none/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-editor-wrap\s*\{[^}]*repeating-linear-gradient\(135deg/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-editor-tag\s*\{[^}]*color:\s*#78d467/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-save-button\s*\{[^}]*color:\s*#78d467/u);
    assert.match(css, /data-theme="rowdyruff"\] \.cm-footer\s*\{[^}]*background:\s*#d4d7d3/u);
    assert.doesNotMatch(css, /data-theme="rowdyruff"\] \.cm-header\s*\{[^}]*linear-gradient\(118deg/u);
});

test('settings drawer leaves its collapsed display state to SillyTavern', async () => {
    const [settings, css] = await Promise.all([
        readFile(new URL('settings.html', projectUrl), 'utf8'),
        readFile(new URL('style.css', projectUrl), 'utf8'),
    ]);

    assert.match(settings, /<div class="inline-drawer-content">\s*<div class="cm-settings-body">/u);
    assert.doesNotMatch(css, /\.cm-settings\s+\.inline-drawer-content\s*\{[^}]*display\s*:/u);
    assert.match(css, /\.cm-settings\s+\.cm-settings-body\s*\{[^}]*display:\s*flex/u);
});

test('Prism launcher icon uses a readable cool dark color', async () => {
    const css = await readFile(new URL('style.css', projectUrl), 'utf8');

    assert.match(css, /#cm-root\[data-theme="prism"\]\s+\.cm-launcher\s*\{[^}]*color:\s*#40566a/u);
});

test('manifest lifecycle hook points to an exported function', async () => {
    const [manifestText, source] = await Promise.all([
        readFile(new URL('manifest.json', projectUrl), 'utf8'),
        readFile(new URL('index.js', projectUrl), 'utf8'),
    ]);
    const manifest = JSON.parse(manifestText);
    const hookName = manifest.hooks?.activate;

    assert.equal(typeof hookName, 'string');
    assert.match(source, new RegExp(`export\\s+function\\s+${hookName}\\s*\\(`));
});

test('typing only marks the memo dirty and never requests a settings save', async () => {
    const source = await readFile(new URL('index.js', projectUrl), 'utf8');
    const inputHandler = source.match(/refs\.textarea\.addEventListener\('input',[\s\S]*?\n\s*\}\);/u)?.[0];

    assert.ok(inputHandler, 'Missing textarea input handler');
    assert.match(inputHandler, /setDirty\(true\)/u);
    assert.doesNotMatch(inputHandler, /requestSettingsSave|saveSettingsDebounced/u);
});

test('dragging uses immediate compositor transforms without per-move layout work', async () => {
    const source = await readFile(new URL('index.js', projectUrl), 'utf8');
    const dragSection = source.match(/function updateDragTarget[\s\S]*?function bindUiEvents/u)?.[0];

    assert.ok(dragSection, 'Missing drag implementation');
    assert.match(dragSection, /translate3d/u);
    assert.doesNotMatch(dragSection, /requestAnimationFrame|cancelAnimationFrame/u);
    assert.doesNotMatch(dragSection, /pointermove[\s\S]{0,1000}offset(?:Width|Height)/u);
});

test('launcher has no shadow and panel shadows are suppressed only while dragging', async () => {
    const css = await readFile(new URL('style.css', projectUrl), 'utf8');

    assert.match(css, /\.cm-launcher\s*\{[\s\S]*?box-shadow:\s*none\s*!important;/u);
    assert.match(css, /\.cm-panel\.is-dragging\s*\{[\s\S]*?box-shadow:\s*none\s*!important;/u);
    assert.match(css, /\.cm-panel\s*\{[\s\S]*?box-shadow:\s*var\(--cm-shadow\);/u);
});
