import assert from 'node:assert/strict';
import test from 'node:test';

import {
    createCharacterIdentity,
    migrateCharacterNoteForRename,
    normalizeSettings,
    parseBackupPayload,
} from '../index.js';

test('normalizeSettings fills defaults and keeps valid notes', () => {
    const result = normalizeSettings({
        theme: 'matrix',
        collapsed: 1,
        notes: {
            'avatar:john.png': {
                text: 'remember this',
                name: 'John',
                avatar: 'john.png',
                updatedAt: '2026-12-04T00:00:00.000Z',
            },
            broken: { text: 42 },
        },
        layout: {
            panel: { left: 20, top: 30, width: 420, height: 500 },
            launcher: { left: 800, top: 600 },
        },
    });

    assert.equal(result.theme, 'matrix');
    assert.equal(result.collapsed, true);
    assert.equal(result.notes['avatar:john.png'].text, 'remember this');
    assert.equal(Object.hasOwn(result.notes, 'broken'), false);
    assert.deepEqual(result.layout.panel, { left: 20, top: 30, width: 420, height: 500 });
});

test('normalizeSettings rejects unknown themes and invalid geometry', () => {
    const result = normalizeSettings({
        theme: 'princess-soda',
        layout: {
            panel: { left: '20', top: NaN, width: Infinity },
        },
    });

    assert.equal(result.theme, 'st');
    assert.deepEqual(result.layout.panel, { left: null, top: null, width: null, height: null });
});

test('createCharacterIdentity keys notes by avatar instead of chat', () => {
    const context = {
        characterId: 0,
        groupId: null,
        name2: 'Fallback',
        characters: [{ name: 'John Constantine', avatar: 'John_Constantine.png' }],
        chatId: 'branch-17',
    };

    assert.deepEqual(createCharacterIdentity(context), {
        key: 'avatar:John_Constantine.png',
        avatar: 'John_Constantine.png',
        name: 'John Constantine',
    });

    context.chatId = 'branch-18';
    assert.equal(createCharacterIdentity(context).key, 'avatar:John_Constantine.png');
});

test('createCharacterIdentity separates duplicated cards and ignores groups', () => {
    const context = {
        characterId: 1,
        groupId: null,
        characters: [
            { name: 'Neo', avatar: 'Neo.png' },
            { name: 'Neo', avatar: 'Neo_1.png' },
        ],
    };

    assert.equal(createCharacterIdentity(context).key, 'avatar:Neo_1.png');
    context.groupId = 'group-1';
    assert.equal(createCharacterIdentity(context), null);
});

test('migrateCharacterNoteForRename moves a memo to the renamed avatar key', () => {
    const notes = {
        'avatar:Neo.png': {
            text: 'Follow the white rabbit.',
            name: 'Neo',
            avatar: 'Neo.png',
            updatedAt: '2026-12-12T00:00:00.000Z',
        },
    };

    assert.equal(migrateCharacterNoteForRename(notes, 'Neo.png', 'Thomas_Anderson.png'), true);
    assert.equal(Object.hasOwn(notes, 'avatar:Neo.png'), false);
    assert.deepEqual(notes['avatar:Thomas_Anderson.png'], {
        text: 'Follow the white rabbit.',
        name: 'Neo',
        avatar: 'Thomas_Anderson.png',
        updatedAt: '2026-12-12T00:00:00.000Z',
    });
});

test('parseBackupPayload reads the supported envelope', () => {
    const parsed = parseBackupPayload({
        format: 'sillytavern-character-memo',
        version: 1,
        data: {
            theme: 'editor',
            notes: {
                'avatar:neo.png': 'plain legacy text',
            },
        },
    });

    assert.equal(parsed.theme, 'editor');
    assert.equal(parsed.notes['avatar:neo.png'].text, 'plain legacy text');
});

test('parseBackupPayload rejects unrelated JSON', () => {
    assert.throws(() => parseBackupPayload({ hello: 'world' }), /notes/);
});
