import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { THEME_VALUES, getPanelHeading, normalizeSettings, parseBackupPayload } from '../index.js';

const designs = [
    ['powerpuff', 'POWERPUFF GIRLS', ''],
    ['sims', 'LIVE MODE', ''],
    ['pixel', 'CHARACTER_NOTE.TXT', ''],
    ['modernwarfare', 'CHARPAD // FIELD NOTES', 'CALLSIGN'],
    ['hydra', 'HYDRA CENTRAL', 'ASSET'],
    ['biohazard', 'UMBRELLA CONTAINMENT', 'SPECIMEN'],
    ['halflife', 'BLACK MESA // HEV AUX', 'PERSONNEL'],
    ['fallout', 'VAULT-TEC PERSONAL LOG', 'RESIDENT'],
    ['deadspace', 'RIG // PERSONAL LOG', 'CREW'],
    ['intothelight', 'INTO THE LIGHT', 'CASE FILE'],
];

test('only the ten restored themes replace the character-name heading', () => {
    const name = 'A & B 메모';
    const others = THEME_VALUES.filter((value) => !designs.some(([key]) => key === value));
    assert.equal(others.length, 27);
    assert.ok(others.includes('rowdyruff'));

    for (const theme of others) {
        for (const collapsed of [false, true]) {
            assert.deepEqual(getPanelHeading(theme, name, collapsed), {
                title: name + ' 메모', caption: '', owner: '',
            });
        }
    }
});

test('record headings keep the full name on character switches, renames and collapse', () => {
    for (const [theme, title, role] of designs) {
        for (const name of ['한글 이름', 'A <tag> & B', '긴 이름 '.repeat(20), '이름에 포함된 메모']) {
            const header = getPanelHeading(theme, name);
            const owner = role ? role + ' // ' + name : name;
            assert.equal(header.title, title);
            assert.equal(header.owner, owner);
            assert.ok(header.caption && header.caption !== owner);
            assert.deepEqual(getPanelHeading(theme, name, true), { title, caption: owner, owner });
        }
        assert.deepEqual(getPanelHeading(theme, null, true), {
            title: 'CHARPAD', caption: '개별 캐릭터 채팅을 선택해 주세요.', owner: '',
        });
    }
});

test('the record labels are independent of the shared plain text field', async () => {
    const panel = await readFile(new URL('../panel.html', import.meta.url), 'utf8');
    assert.equal(panel.match(/<textarea\b/gu)?.length, 1);
    assert.match(panel, /id="cm-record-name"/u);
    assert.match(panel, /id="cm-record-tag"/u);
    assert.match(panel, /I COMMAND THEE/u);
    assert.doesNotMatch(panel, /APT 4B|WARD ACTIVE/iu);
    for (const [theme, , role] of designs) {
        if (role) {
            assert.ok(panel.includes('cm-meta-' + theme + '"><span class="cm-owner"></span>'), theme);
        }
        const text = 'ㄱ\n새 줄\n  공백  ';
        const data = normalizeSettings({ theme, notes: { 'avatar:example.png': { text } } });
        const restored = parseBackupPayload({ format: 'sillytavern-character-memo', data });
        assert.equal(restored.theme, theme);
        assert.equal(restored.notes['avatar:example.png'].text, text);
    }
});
