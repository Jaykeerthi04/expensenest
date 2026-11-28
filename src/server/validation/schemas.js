import { z } from 'zod';

export const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const MAX_PROFILE_IMAGE_BASE64_LENGTH = 4 * Math.ceil(MAX_PROFILE_IMAGE_SIZE_BYTES / 3);
const MAX_PROFILE_PICTURE_URL_LENGTH = 2048;
const PROFILE_IMAGE_PREFIX_LENGTH = 'data:image/webp;base64,'.length;

const isValidProfileImageDataUrl = value => {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;

  const [, mimeType, encodedImage] = match;
  if (
    encodedImage.length > MAX_PROFILE_IMAGE_BASE64_LENGTH ||
    encodedImage.length % 4 !== 0
  ) {
    return false;
  }

  const imageBytes = Buffer.from(encodedImage, 'base64');
  if (
    imageBytes.length > MAX_PROFILE_IMAGE_SIZE_BYTES ||
    imageBytes.toString('base64') !== encodedImage
  ) {
    return false;
  }

  if (mimeType === 'jpeg') {
    return imageBytes.length >= 3 &&
      imageBytes[0] === 0xff &&
      imageBytes[1] === 0xd8 &&
      imageBytes[2] === 0xff;
  }
  if (mimeType === 'png') {
    return imageBytes.length >= 8 &&
      imageBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return imageBytes.length >= 12 &&
    imageBytes.toString('ascii', 0, 4) === 'RIFF' &&
    imageBytes.toString('ascii', 8, 12) === 'WEBP';
};

const isValidProfilePicture = value => {
  if (value === '') return true;
  if (value.length > MAX_PROFILE_IMAGE_BASE64_LENGTH + PROFILE_IMAGE_PREFIX_LENGTH) {
    return false;
  }
  if (value.startsWith('data:')) return isValidProfileImageDataUrl(value);
  if (value.length > MAX_PROFILE_PICTURE_URL_LENGTH || value !== value.trim()) return false;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
};

// Register schema
export const registerSchema = z.object({
  username: z.string()
    .min(1, 'Username is required')
    .trim(),
  email: z.string()
    .min(1, 'Email is required')
    .email('Email must be a valid email address')
    .trim()
    .toLowerCase(),
  password: z.string()
    .min(1, 'Password is required')
    .min(8, 'Password must be at least 8 characters long')
});

// Login schema
export const loginSchema = z.object({
  email: z.string()
    .min(1, 'Email is required')
    .email('Email must be a valid email address')
    .trim()
    .toLowerCase(),
  password: z.string()
    .min(1, 'Password is required')
});

// Expense schema for creation and update
export const expenseSchema = z.object({
  amount: z.number()
    .min(0.01, 'Amount must be greater than 0')
    .refine(val => !isNaN(val), 'Amount must be a valid number'),
  category: z.string()
    .min(1, 'Category is required')
    .trim(),
  date: z.string()
    .min(1, 'Date is required')
    .refine(val => !isNaN(Date.parse(val)), 'Date must be a valid date'),
  notes: z.string()
    .optional()
    .default('')
});

export const profileUpdateSchema = z.object({
  username: z.string()
    .trim()
    .min(1, 'Username cannot be empty')
    .optional(),
  profilePic: z.string()
    .refine(isValidProfilePicture, 'Profile photo must be a supported image data URL or HTTPS URL.')
    .optional()
}).refine(
  profile => profile.username !== undefined || profile.profilePic !== undefined,
  'At least one profile field is required'
);
