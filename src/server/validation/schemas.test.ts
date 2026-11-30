import { describe, expect, it } from 'vitest';

const schemasModulePath = './schemas.js';
const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const parseProfilePic = async (profilePic: string) => {
  const { profileUpdateSchema } = await import(schemasModulePath);
  return profileUpdateSchema.safeParse({ profilePic });
};

const imageDataUrl = (mimeType: string, bytes: Buffer) =>
  `data:image/${mimeType};base64,${bytes.toString('base64')}`;

const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const webpBytes = Buffer.from('RIFF0000WEBP');

describe('profile photo validation', () => {
  it.each([
    ['jpeg', jpegBytes],
    ['png', pngBytes],
    ['webp', webpBytes]
  ])('accepts a correctly encoded %s image data URL', (mimeType, bytes) => {
    return expect(parseProfilePic(imageDataUrl(mimeType, bytes))).resolves.toMatchObject({
      success: true
    });
  });

  it.each([
    'data:image/png;base64,',
    'data:image/png;base64,not base64!',
    'data:image/png;base64,abc',
    'data:image/gif;base64,R0lGODlh',
    imageDataUrl('png', jpegBytes),
    'data:image/png;utf8,not-base64'
  ])('rejects malformed or unsupported image data URL %s', profilePic => {
    return expect(parseProfilePic(profilePic)).resolves.toMatchObject({ success: false });
  });

  it('accepts a data URL with exactly the maximum decoded image size', async () => {
    const bytes = Buffer.alloc(MAX_PROFILE_IMAGE_SIZE_BYTES);
    pngBytes.copy(bytes);

    expect(await parseProfilePic(imageDataUrl('png', bytes))).toMatchObject({ success: true });
  });

  it('rejects an encoded image larger than the maximum decoded size', async () => {
    const bytes = Buffer.alloc(MAX_PROFILE_IMAGE_SIZE_BYTES + 1);
    pngBytes.copy(bytes);

    expect(await parseProfilePic(imageDataUrl('png', bytes))).toMatchObject({ success: false });
  });

  it('accepts HTTPS image URLs and the existing empty-string clear value', async () => {
    expect(await parseProfilePic('https://example.test/avatar.png')).toMatchObject({ success: true });
    expect(await parseProfilePic('')).toMatchObject({ success: true });
  });

  it.each([
    'http://example.test/avatar.png',
    'javascript:alert(1)',
    'https://user:password@example.test/avatar.png',
    'https://',
    ' https://example.test/avatar.png'
  ])('rejects unsafe profile image URL %s', profilePic => {
    return expect(parseProfilePic(profilePic)).resolves.toMatchObject({ success: false });
  });
});
