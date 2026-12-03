import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MailCheck, Send } from 'lucide-react';
import { api, errorMessage } from '../../lib/api.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Form.jsx';
import AuthShell from './AuthShell.jsx';

const schema = z.object({ email: z.string().trim().min(1, 'Enter your email').pipe(z.email('Enter a valid email address')) });

export default function ForgotPassword() {
  useDocumentTitle('Forgot password');
  const [result, setResult] = useState(null);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const res = await api.post('/auth/forgot-password', values);
      setResult(res.data);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we will send you a link to choose a new one."
      footer={<Link to="/login" className="font-semibold text-brand-600 hover:underline">Back to sign in</Link>}
    >
      {result ? (
        <div className="space-y-4 rounded-2xl bg-success-soft p-5 text-sm">
          <p className="flex items-start gap-2 font-medium text-emerald-900"><MailCheck className="mt-0.5 h-5 w-5 shrink-0" />{result.message}</p>
          {/* Only present when the server runs without email in development. */}
          {result.devResetLink && (
            <p className="break-all rounded-xl bg-white p-3 text-xs text-slate-700">
              Development mode (no email server configured): <a className="font-semibold text-brand-600 underline" href={result.devResetLink}>open the reset link</a>
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">{serverError}</p>}
          <Input label="Email" type="email" autoComplete="email" inputMode="email" error={errors.email} {...register('email')} />
          <Button type="submit" size="lg" icon={Send} loading={isSubmitting} className="w-full">Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
