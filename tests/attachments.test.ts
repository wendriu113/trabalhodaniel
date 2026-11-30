import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { Bytes, Timestamp } from 'firebase/firestore';
import { requireText } from '../src/utils/domain';

test('anexos Android enviam File compatível com Expo e preservam notas e validações', async () => {
  const { convertFormDataAsync } = await import(new URL('../node_modules/expo/src/winter/fetch/convertFormData.ts', import.meta.url).href);
  const content = new Uint8Array([65, 66, 67]);
  let actualSize = content.length, uploads = 0, commits = 0, localFetches = 0;
  const writes: { value: Record<string, unknown> }[] = [];
  class NativeFile {
    name = 'foto.jpg'; type = 'image/jpeg';
    get size() { return actualSize; }
    async bytes() { return content; }
    async arrayBuffer() { return content.buffer; }
  }
  class NativeFormData {
    parts: [string, unknown][] = [];
    append(name: string, value: unknown) { this.parts.push([name, value]); }
    entries() { return this.parts.values(); }
  }
  const batch = {
    update() {}, set(_ref: unknown, value: Record<string, unknown>) { writes.push({ value }); },
    async commit() { commits++; },
  };
  const modules: Record<string, unknown> = {
    'react-native': { Platform: { OS: 'android' }, Linking: {} },
    'firebase/firestore': {
      Bytes, Timestamp, collection: () => ({}), doc: (_db: unknown, ...path: string[]) => ({ id: 'attachment-id', path: path.join('/') }),
      getDoc: async (ref: { path: string }) => ({
        ref, exists: () => ref.path.startsWith('serviceOrders/'),
        data: () => ref.path.startsWith('serviceOrders/') ? { customerId: 'customer', paidCents: 0 } : {},
      }),
      serverTimestamp: () => 'timestamp', writeBatch: () => batch,
    },
    'firebase/storage': {},
    '../config/firebase': { firebase: () => ({ db: {}, auth: { currentUser: { getIdTokenResult: async () => ({ claims: { admin: true } }) } } }) },
    '../utils/domain': { requireText },
    'expo-file-system': { File: NativeFile },
    './imgbb': { uploadImageToImgBB: async (body: NativeFormData) => {
      const image = body.parts.find(([name]) => name === 'image')?.[1];
      assert.ok(image instanceof NativeFile, 'a foto deve usar o arquivo nativo, sem descritor URI');
      const multipart = await convertFormDataAsync(body);
      const encoded = new TextDecoder().decode(multipart.body);
      assert.match(encoded, /filename="foto.jpg"/); assert.match(encoded, /image\/jpeg/); assert.match(encoded, /ABC\r\n/);
      uploads++; return 'https://i.ibb.co/example/foto.jpg';
    } },
  };
  const output = { exports: {} as { uploadAttachment: (...args: unknown[]) => Promise<void> } };
  const source = readFileSync(new URL('../src/services/attachments.ts', import.meta.url), 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module: output, exports: output.exports, require: (name: string) => {
      assert.ok(name in modules, `Módulo inesperado: ${name}`); return modules[name];
    },
    process: { env: { EXPO_PUBLIC_IMGBB_API_KEY: 'test-key' } }, FormData: NativeFormData, Blob, Uint8Array,
    fetch: async () => { localFetches++; throw new Error('O Android deve ler pelo File, sem fetch(uri).blob().'); },
  });
  const upload = (kind: 'foto' | 'nota', caption = 'Reparo concluído') => output.exports.uploadAttachment('admin', 'order', kind,
    { uri: 'file:///cache/foto.jpg', name: 'foto.jpg', contentType: 'image/jpeg' }, caption, new Date());
  await upload('foto');
  assert.equal(uploads, 1); assert.equal(commits, 1); assert.equal(writes[0]?.value.size, content.length);
  await upload('nota');
  assert.equal(uploads, 1); assert.equal(commits, 2);
  assert.equal(writes[1]?.value.size, content.length);
  assert.deepEqual((writes[2]?.value.data as Bytes).toUint8Array(), content);
  actualSize = 6 * 1024 * 1024;
  await assert.rejects(upload('foto'), /5 MB/);
  await assert.rejects(upload('nota'), /750 KB/);
  await assert.rejects(upload('foto', ''), /Descrição do anexo/);
  assert.equal(uploads, 1); assert.equal(commits, 2); assert.equal(localFetches, 0);
});
