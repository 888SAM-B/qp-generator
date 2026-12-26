import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractApiError } from '../../api/client.js';
import { registerFormSchema } from '../../utils/validation.js';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Alert } from '../../components/ui/Alert.jsx';

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      name: '',
      email: '',
      institutionName: '',
      department: '',
      designation: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const { confirmPassword: _ignored, ...payload } = values;
      await registerUser(payload);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setServerError(extractApiError(err, 'Unable to create account.').message);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6">
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-800 text-white shadow-xs">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Create your faculty account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Set up your workspace for structured academic question paper generation.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8">
          {serverError && (
            <Alert variant="error" className="mb-5">
              {serverError}
            </Alert>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Full Name"
                placeholder="Dr. Ananya Rao"
                required
                error={errors.name?.message}
                {...register('name')}
              />
              <Input
                label="Institutional Email"
                type="email"
                autoComplete="email"
                placeholder="ananya@university.edu"
                required
                error={errors.email?.message}
                {...register('email')}
              />
            </div>

            <Input
              label="Institution Name"
              placeholder="e.g., National Institute of Technology"
              error={errors.institutionName?.message}
              {...register('institutionName')}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Department"
                placeholder="Computer Science"
                error={errors.department?.message}
                {...register('department')}
              />
              <Input
                label="Designation"
                placeholder="Assistant Professor"
                error={errors.designation?.message}
                {...register('designation')}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Password"
                type="password"
                autoComplete="new-password"
                hint="Min 8 chars, upper, lower & number."
                required
                error={errors.password?.message}
                {...register('password')}
              />
              <Input
                label="Confirm Password"
                type="password"
                autoComplete="new-password"
                required
                error={errors.confirmPassword?.message}
                {...register('confirmPassword')}
              />
            </div>

            <Button type="submit" loading={isSubmitting} className="w-full" size="lg">
              Create account
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-brand-800 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
