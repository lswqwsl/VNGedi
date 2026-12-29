import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Tauri window close capability', () => {
  it('keeps core:window:allow-destroy so Window.onCloseRequested can close the window', () => {
    const raw = readFileSync(resolve(__dirname, '../src-tauri/capabilities/default.json'), 'utf8');
    const config = JSON.parse(raw) as { permissions: string[] };
    expect(config.permissions).toContain('core:window:allow-destroy');
  });
});
