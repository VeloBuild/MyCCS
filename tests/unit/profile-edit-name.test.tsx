import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ProfileHeroContent } from '../../src/components/IdentityCard';
import type { PublicProfileDto } from '../../shared/auth';

const STUDENT_ID = '11111111-2222-3333-4444-555555555555';

function buildProfile(fullName = 'Juan Dela Cruz'): PublicProfileDto {
  return {
    id: STUDENT_ID,
    email: 'dev.student@lpunetwork.edu.ph',
    fullName,
    role: 'student',
    qrToken: `v1.${STUDENT_ID}.0123456789abcdef01234567`,
    keyVersion: 1,
  };
}

describe('ProfileHeroContent name editing', () => {
  it('opens the edit modal from the pencil trigger and saves a new name', async () => {
    const onUpdateProfileName = jest.fn(async (fullName: string): Promise<PublicProfileDto> => buildProfile())
      .mockResolvedValue(buildProfile('Maria Dela Cruz'));
    const screen = await render(
      <ProfileHeroContent
        profile={buildProfile()}
        onUpdateProfileName={onUpdateProfileName}
      />
    );

    await fireEvent.press(screen.getByTestId('profile-edit-name-button'));
    const input = screen.getByTestId('edit-name-input');
    expect(input.props.value).toBe('Juan Dela Cruz');

    await fireEvent.changeText(input, 'Maria Dela Cruz');
    await fireEvent.press(screen.getByTestId('edit-name-save-button'));

    await waitFor(() => {
      expect(onUpdateProfileName).toHaveBeenCalledWith('Maria Dela Cruz');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('edit-name-modal')).toBeNull();
    });
  });

  it('rejects a too-short name with an inline error without calling the handler', async () => {
    const onUpdateProfileName = jest.fn(async (fullName: string): Promise<PublicProfileDto> => buildProfile())
      .mockResolvedValue(buildProfile());
    const screen = await render(
      <ProfileHeroContent
        profile={buildProfile()}
        onUpdateProfileName={onUpdateProfileName}
      />
    );

    await fireEvent.press(screen.getByTestId('profile-edit-name-button'));
    await fireEvent.changeText(screen.getByTestId('edit-name-input'), 'J');
    await fireEvent.press(screen.getByTestId('edit-name-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('edit-name-error')).toBeTruthy();
    });
    expect(screen.getByTestId('edit-name-error').props.children).toContain(
      'Full name is required.'
    );
    expect(onUpdateProfileName).not.toHaveBeenCalled();
    expect(screen.queryByTestId('edit-name-modal')).toBeTruthy();
  });

  it('shows an actionable error when the server rejects the update', async () => {
    const onUpdateProfileName = jest.fn(async (fullName: string): Promise<PublicProfileDto> => buildProfile())
      .mockRejectedValue(
        new Error('Full name must be between 2 and 120 characters')
      );
    const screen = await render(
      <ProfileHeroContent
        profile={buildProfile()}
        onUpdateProfileName={onUpdateProfileName}
      />
    );

    await fireEvent.press(screen.getByTestId('profile-edit-name-button'));
    await fireEvent.changeText(
      screen.getByTestId('edit-name-input'),
      'Maria Dela Cruz'
    );
    await fireEvent.press(screen.getByTestId('edit-name-save-button'));

    await waitFor(() => {
      expect(screen.getByTestId('edit-name-error').props.children).toContain(
        'Full name must be between 2 and 120 characters'
      );
    });
    expect(screen.queryByTestId('edit-name-modal')).toBeTruthy();
  });

  it('does not render the pencil trigger when name editing is unavailable', async () => {
    const screen = await render(<ProfileHeroContent profile={buildProfile()} />);
    expect(screen.queryByTestId('profile-edit-name-button')).toBeNull();
    expect(screen.getByText('Juan Dela Cruz')).toBeTruthy();
  });
});
