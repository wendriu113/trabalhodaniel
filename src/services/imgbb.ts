export function isImgBBImageUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 2048 && /^https:\/\/i\.ibb\.co\/[A-Za-z0-9/_~%.-]+$/.test(value) && !/\s/.test(value);
}

export async function uploadImageToImgBB(body: FormData): Promise<string> {
  const apiKey = process.env.EXPO_PUBLIC_IMGBB_API_KEY?.trim();
  if (!apiKey) throw new Error('Configure a chave do ImgBB para enviar fotos.');
  body.append('key', apiKey);
  let response: Response;
  try {
    response = await fetch('https://api.imgbb.com/1/upload', { method: 'POST', body });
  } catch {
    throw new Error('Não foi possível conectar ao ImgBB. Confira sua internet e tente novamente.');
  }
  const result = await response.json().catch(() => null) as { success?: boolean; data?: { url?: unknown } } | null;
  if (!response.ok || result?.success !== true) throw new Error('O ImgBB não aceitou a foto. Confira a chave configurada e tente novamente.');
  if (!isImgBBImageUrl(result.data?.url)) throw new Error('O ImgBB retornou uma imagem inválida. Tente novamente.');
  return result.data.url;
}
