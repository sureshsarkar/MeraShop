import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Store } from 'lucide-react';
import toast from 'react-hot-toast';
import { register as registerShop } from '../../store/authSlice.js';
import { errorMessage } from '../../lib/api.js';
import { useDocumentTitle } from '../../lib/hooks.js';
import Button from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Form.jsx';
import AuthShell from './AuthShell.jsx';

export const passwordRule = z.string().min(8, 'Use at least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
export const phoneRule = z.string().trim().refine((v) => !v || /^[+\d][\d\s-]{6,17}$/.test(v), 'Enter a valid phone number').optional();

const schema = z.object({
  shopName: z.string().trim().min(2, 'Enter your shop name').max(120),
  name: z.string().trim().min(2, 'Enter your name').max(120),
  email: z.string().trim().min(1, 'Enter your email').pipe(z.email('Enter a valid email address')),
  phone: phoneRule,
  password: passwordRule,
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export default function Register() {
  useDocumentTitle('Create your shop');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async ({ confirm, phone, ...values }) => {
    setServerError('');
    try {
      await dispatch(registerShop({ ...values, phone: phone || undefined })).unwrap();
      toast.success('Your shop is ready. Add products to get started.');
      navigate('/products', { replace: true });
    } catch (error) {
      setServerError(typeof error === 'string' ? error : errorMessage(error));
    }
  };

  return (
    <AuthShell
      title="Create your shop"
      subtitle="Set up MeraShop in a minute. You will be the shop owner."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-brand-600 hover:underline">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">{serverError}</p>}
        <Input label="Shop name" required placeholder="e.g. Sharma General Store" error={errors.shopName} {...register('shopName')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Your name" required autoComplete="name" error={errors.name} {...register('name')} />
          <Input label="Phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="Optional" error={errors.phone} {...register('phone')} />
        </div>
        <Input label="Email" required type="email" autoComplete="email" inputMode="email" error={errors.email} {...register('email')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Password" required type="password" autoComplete="new-password" hint="8+ characters, a letter and a number" error={errors.password} {...register('password')} />
          <Input label="Confirm password" required type="password" autoComplete="new-password" error={errors.confirm} {...register('confirm')} />
        </div>
        <Button type="submit" size="lg" icon={Store} loading={isSubmitting} className="w-full">Create my shop</Button>
      </form>
    </AuthShell>
  );
}
