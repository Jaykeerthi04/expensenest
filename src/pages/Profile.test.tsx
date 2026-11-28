import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Profile from './Profile';

const profile = {
  username: 'Current user',
  email: 'current@example.com',
  createdAt: '2024-01-01T00:00:00.000Z',
  profilePic: 'data:image/png;base64,b3JpZ2luYWw='
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const loadProfile = (
  updatedProfile = { ...profile, username: 'Saved name' },
  loadedProfile = profile
) => {
  localStorage.setItem('token', 'test-token');
  vi.mocked(global.fetch)
    .mockResolvedValueOnce(jsonResponse(loadedProfile))
    .mockResolvedValueOnce(jsonResponse(updatedProfile));
  render(<Profile />);
};

describe('Profile draft editing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('restores both the username and photo draft when editing is cancelled', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Draft name' } });
    const file = new File(['new photo'], 'new.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByAltText('Profile')).not.toHaveAttribute('src', profile.profilePic);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Current user')).toBeInTheDocument();
    expect(screen.getByAltText('Profile')).toHaveAttribute('src', profile.profilePic);
    expect(global.fetch).toHaveBeenCalledOnce();
  });

  it('saves edited username and profile photo through the existing profile API', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Saved name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    const [, options] = vi.mocked(global.fetch).mock.calls[1];
    expect(options?.method).toBe('PUT');
    expect(JSON.parse(String(options?.body))).toEqual({
      username: 'Saved name',
      profilePic: profile.profilePic
    });
    expect(await screen.findByText('Saved name')).toBeInTheDocument();
  });

  it('saves a selected photo and displays it after the profile update succeeds', async () => {
    const updatedPhoto = 'data:image/png;base64,bmV3IHBob3Rv';
    loadProfile({ ...profile, profilePic: updatedPhoto });
    await screen.findByRole('button', { name: 'Edit Profile' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const file = new File(['new photo'], 'new.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByAltText('Profile')).toHaveAttribute('src', updatedPhoto);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    const [, options] = vi.mocked(global.fetch).mock.calls[1];
    expect(options?.method).toBe('PUT');
    expect(JSON.parse(String(options?.body))).toEqual({
      username: profile.username,
      profilePic: updatedPhoto
    });
    await waitFor(() => {
      expect(screen.getByAltText('Profile')).toHaveAttribute('src', updatedPhoto);
    });
    expect(JSON.parse(localStorage.getItem('user') ?? '{}').profilePic).toBe(updatedPhoto);
  });

  it('makes photo selection keyboard accessible and unavailable outside edit mode', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    expect(screen.getByRole('button', { name: 'Edit profile to change photo' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    expect(screen.getByRole('button', { name: 'Choose profile photo' })).toBeEnabled();
  });

  it.each(['image/jpeg', 'image/png', 'image/webp'])(
    'previews an allowed %s file',
    async mimeType => {
      loadProfile();
      await screen.findByRole('button', { name: 'Edit Profile' });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
      fireEvent.change(screen.getByLabelText('Profile photo'), {
        target: { files: [new File(['image'], 'photo', { type: mimeType })] }
      });

      await waitFor(() => {
        expect(screen.getByAltText('Profile').getAttribute('src')).toMatch(
          new RegExp(`^data:${mimeType.replace('/', '\\/')};base64,`)
        );
      });
    }
  );

  it('rejects unsupported image MIME types without replacing the saved photo', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    fireEvent.change(screen.getByLabelText('Profile photo'), {
      target: { files: [new File(['image'], 'photo.gif', { type: 'image/gif' })] }
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a JPEG, PNG, or WebP image.');
    expect(screen.getByAltText('Profile')).toHaveAttribute('src', profile.profilePic);
  });

  it('accepts a file exactly 2 MB in size', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const readAsDataURL = vi.spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        Object.defineProperty(this, 'result', {
          configurable: true,
          value: 'data:image/png;base64,AAAA'
        });
        this.onload?.(new ProgressEvent('load') as ProgressEvent<FileReader>);
      });
    const exactLimitFile = new File([new Uint8Array(2 * 1024 * 1024)], 'photo.png', {
      type: 'image/png'
    });

    fireEvent.change(screen.getByLabelText('Profile photo'), {
      target: { files: [exactLimitFile] }
    });

    await waitFor(() => {
      expect(readAsDataURL).toHaveBeenCalledOnce();
      expect(screen.getByAltText('Profile')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    });
  });

  it('rejects a file larger than 2 MB without replacing the saved photo', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const readAsDataURL = vi.spyOn(FileReader.prototype, 'readAsDataURL');

    fireEvent.change(screen.getByLabelText('Profile photo'), {
      target: {
        files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })]
      }
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Profile photos must be 2 MB or smaller.');
    expect(screen.getByAltText('Profile')).toHaveAttribute('src', profile.profilePic);
    expect(readAsDataURL).not.toHaveBeenCalled();
  });

  it('shows FileReader failures and keeps the previously saved photo', async () => {
    loadProfile();
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    vi.spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementation(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>);
      });

    fireEvent.change(screen.getByLabelText('Profile photo'), {
      target: { files: [new File(['image'], 'photo.png', { type: 'image/png' })] }
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not read the selected photo. Please try another image.'
    );
    expect(screen.getByAltText('Profile')).toHaveAttribute('src', profile.profilePic);
  });

  it('shows profile update server errors without discarding the photo', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse(profile))
      .mockResolvedValueOnce(jsonResponse({ message: 'Unavailable' }, 500));
    render(<Profile />);
    await screen.findByRole('button', { name: 'Edit Profile' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Profile' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to update profile');
    expect(screen.getByAltText('Profile')).toHaveAttribute('src', profile.profilePic);
  });

  it('does not replace an explicitly cleared server photo with cached profile data', async () => {
    const cachedProfile = { ...profile };
    localStorage.setItem('user', JSON.stringify(cachedProfile));
    loadProfile({ ...profile, profilePic: '' }, { ...profile, profilePic: '' });

    await screen.findByRole('button', { name: 'Edit Profile' });

    expect(screen.queryByAltText('Profile')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('user') ?? '{}').profilePic).toBe('');
  });
});
