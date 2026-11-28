import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const loadProfile = (updatedProfile = { ...profile, username: 'Saved name' }) => {
  localStorage.setItem('token', 'test-token');
  vi.mocked(global.fetch)
    .mockResolvedValueOnce(jsonResponse(profile))
    .mockResolvedValueOnce(jsonResponse(updatedProfile));
  render(<Profile />);
};

describe('Profile draft editing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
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
});
