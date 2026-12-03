import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../../lib/api.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Form.jsx';
import AuthShell from './AuthShell.jsx';
import { passwordRule } from './Register.jsx';

const schema = z.object({ password: passwordRule, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export default function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async ({ password }) => {
    setServerError('');
    try {
      await api.post('/auth/reset-password', { token, password });
      toast.success('Password updated. Please sign in.');
      navigate('/login', { replace: true });
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  return (
    <AuthShell title="Choose a new password" footer={<Link to="/login" className="font-semibold text-brand-600 hover:underline">Back to sign in</Link>}>
      {!token ? (
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800">This reset link is incomplete. <Link to="/forgot-password" className="font-semibold underline">Request a new one</Link>.</p>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">{serverError}</p>}
          <Input label="New password" type="password" autoComplete="new-password" hint="8+ characters, a letter and a number" error={errors.password} {...register('password')} />
          <Input label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm} {...register('confirm')} />
          <Button type="submit" size="lg" icon={KeyRound} loading={isSubmitting} className="w-full">Update password</Button>
        </form>
      )}
    </AuthShell>
  );
}
