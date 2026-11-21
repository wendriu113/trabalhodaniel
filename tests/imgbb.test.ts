import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { isImgBBImageUrl, uploadImageToImgBB } from '../src/services/imgbb';

const originalKey = process.env.EXPO_PUBLIC_IMGBB_API_KEY;
afterEach(() => {
  mock.restoreAll();
  if (originalKey === undefined) delete process.env.EXPO_PUBLIC_IMGBB_API_KEY;
  else process.env.EXPO_PUBLIC_IMGBB_API_KEY = originalKey;
});

test('ImgBB envia imagem e chave no corpo POST e retorna somente a URL de exibição', async () => {
  process.env.EXPO_PUBLIC_IMGBB_API_KEY = 'test-imgbb-key';
  const body = new FormData();
  body.append('image', new Blob(['photo'], { type: 'image/png' }), 'reparo.png');
  mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, 'https://api.imgbb.com/1/upload');
    assert.equal(request.method, 'POST');
    assert.equal(request.body, body);
    assert.equal(body.get('key'), 'test-imgbb-key');
    assert.ok(body.get('image') instanceof Blob);
    return Response.json({ success: true, data: { url: 'https://i.ibb.co/example/reparo.png', delete_url: 'private-delete-link' } });
  });
  assert.equal(await uploadImageToImgBB(body), 'https://i.ibb.co/example/reparo.png');
});

test('ImgBB recusa configuração ausente, falha de rede e respostas inválidas', async () => {
  delete process.env.EXPO_PUBLIC_IMGBB_API_KEY;
  const fetchMock = mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  await assert.rejects(uploadImageToImgBB(new FormData()), /Configure a chave/);
  assert.equal(fetchMock.mock.callCount(), 0);
  process.env.EXPO_PUBLIC_IMGBB_API_KEY = 'test-imgbb-key';
  await assert.rejects(uploadImageToImgBB(new FormData()), /conectar ao ImgBB/);
  for (const response of [
    Response.json({ success: false }, { status: 400 }),
    new Response('invalid json'),
    Response.json({ success: true, data: { url: 'https://evil.test/photo.png' } }),
    Response.json({ success: true }),
  ]) {
    fetchMock.mock.mockImplementation(async () => response);
    await assert.rejects(uploadImageToImgBB(new FormData()), /ImgBB/);
  }
});

test('URL ImgBB exige HTTPS, host exato e comprimento limitado', () => {
  assert.equal(isImgBBImageUrl('https://i.ibb.co/abc/reparo.png'), true);
  for (const url of [undefined, '', 'http://i.ibb.co/abc/photo.png', 'https://i.ibb.co.evil.test/photo.png', 'https://i.ibb.co@evil.test/photo.png', 'https://i.ibb.co/', 'https://i.ibb.co/abc/photo.png\n', `https://i.ibb.co/${'a'.repeat(2048)}`]) assert.equal(isImgBBImageUrl(url), false);
});
