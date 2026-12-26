import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { authApi } from '../../api/auth.api.js';
import { extractApiError } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { passwordFormSchema, profileFormSchema } from '../../utils/validation.js';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge, Card } from '../../components/ui/Card.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';

export function SettingsPage() {
  const { user, updateUser } = useAuth();
  const [profileStatus, setProfileStatus] = useState({ type: '', message: '' });
  const [passwordStatus, setPasswordStatus] = useState({ type: '', message: '' });

  const profileForm = useForm({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: user?.name || '',
      institutionName: user?.institutionName || '',
      department: user?.department || '',
      designation: user?.designation || '',
    },
  });

  useEffect(() => {
    if (!user) return;
    profileForm.reset({
      name: user.name || '',
      institutionName: user.institutionName || '',
      department: user.department || '',
      designation: user.designation || '',
    });
  }, [user, profileForm]);

  const passwordForm = useForm({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  const handleProfileSubmit = async (values) => {
    setProfileStatus({ type: '', message: '' });
    try {
      const data = await authApi.updateProfile(values);
      updateUser(data.user);
      setProfileStatus({ type: 'success', message: 'Profile updated successfully.' });
    } catch (err) {
      setProfileStatus({
        type: 'error',
        message: extractApiError(err, 'Failed to update profile.').message,
      });
    }
  };

  const handlePasswordSubmit = async (values) => {
    setPasswordStatus({ type: '', message: '' });
    try {
      await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      setPasswordStatus({ type: 'success', message: 'Password updated successfully.' });
    } catch (err) {
      setPasswordStatus({
        type: 'error',
        message: extractApiError(err, 'Failed to update password.').message,
      });
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Account Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Update your academic profile defaults and manage account security.
        </p>
      </div>

      <Card className="p-6">
        <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Profile Information</h2>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <Badge variant="brand" className="capitalize">
            {user?.role}
          </Badge>
        </div>

        {profileStatus.message && (
          <Alert variant={profileStatus.type} className="mb-4">
            {profileStatus.message}
          </Alert>
        )}

        <form onSubmit={profileForm.handleSubmit(handleProfileSubmit)} className="space-y-4">
          <Input
            label="Full Name"
            required
            error={profileForm.formState.errors.name?.message}
            {...profileForm.register('name')}
          />
          <Input
            label="Default Institution Name"
            hint="Pre-filled when creating subjects and exporting question papers."
            error={profileForm.formState.errors.institutionName?.message}
            {...profileForm.register('institutionName')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Department"
              error={profileForm.formState.errors.department?.message}
              {...profileForm.register('department')}
            />
            <Input
              label="Designation"
              error={profileForm.formState.errors.designation?.message}
              {...profileForm.register('designation')}
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" loading={profileForm.formState.isSubmitting}>
              Save Profile
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-6">
        <div className="mb-5 border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">Change Password</h2>
          <p className="text-xs text-slate-500">
            Use a strong password with uppercase, lowercase, and numeric characters.
          </p>
        </div>

        {passwordStatus.message && (
          <Alert variant={passwordStatus.type} className="mb-4">
            {passwordStatus.message}
          </Alert>
        )}

        <form onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)} className="space-y-4">
          <Input
            label="Current Password"
            type="password"
            autoComplete="current-password"
            required
            error={passwordForm.formState.errors.currentPassword?.message}
            {...passwordForm.register('currentPassword')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="New Password"
              type="password"
              autoComplete="new-password"
              required
              error={passwordForm.formState.errors.newPassword?.message}
              {...passwordForm.register('newPassword')}
            />
            <Input
              label="Confirm New Password"
              type="password"
              autoComplete="new-password"
              required
              error={passwordForm.formState.errors.confirmNewPassword?.message}
              {...passwordForm.register('confirmNewPassword')}
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" loading={passwordForm.formState.isSubmitting}>
              Update Password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
