import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { login } from '../../store/authSlice.js';
import { errorMessage } from '../../lib/api.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import { homeFor } from '../../components/layout/nav.js';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Form.jsx';
import AuthShell from './AuthShell.jsx';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Enter your password'),
});

export default function Login() {
  useDocumentTitle('Sign in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const result = await dispatch(login(values)).unwrap();
      navigate(location.state?.from || homeFor(result.user.permissions), { replace: true });
    } catch (error) {
      setServerError(typeof error === 'string' ? error : errorMessage(error));
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to manage your shop."
      footer={<>New to MeraShop? <Link to="/register" className="font-semibold text-brand-600 hover:underline">Create your shop</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">{serverError}</p>}
        <Input label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" error={errors.email} {...register('email')} />
        <div>
          <div className="relative">
            <Input label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Your password" error={errors.password} className="pr-12" {...register('password')} />
            <button type="button" onClick={() => setShow((v) => !v)} className="icon-btn absolute right-1 top-[25px] h-9 w-9" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="mt-2 text-right"><Link to="/forgot-password" className="text-xs font-semibold text-brand-600 hover:underline">Forgot password?</Link></div>
        </div>
        <Button type="submit" size="lg" icon={LogIn} loading={isSubmitting} className="w-full">Sign in</Button>
      </form>
    </AuthShell>
  );
}
