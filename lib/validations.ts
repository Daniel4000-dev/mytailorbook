import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPw: z.string().min(1, 'Please confirm your password'),
  acceptTerms: z.boolean().refine((val) => val === true, {
    message: 'Please confirm you are 18+ and agree to our Terms and Privacy Policy',
  }),
  marketingOptIn: z.boolean().optional(),
}).refine((data) => data.password === data.confirmPw, {
  message: "Passwords don't match",
  path: ['confirmPw'],
});

export type SignupInput = z.infer<typeof signupSchema>;

export const resetPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const updatePasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPw: z.string().min(1, 'Please confirm your password'),
}).refine((data) => data.password === data.confirmPw, {
  message: "Passwords don't match",
  path: ['confirmPw'],
});

export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;

import { validatePhoneNumber } from './phoneValidation';

export const customerSchema = z.object({
  fullName: z.string().min(2, 'Client name must be at least 2 characters'),
  phone: z.string().superRefine((val, ctx) => {
    const res = validatePhoneNumber(val);
    if (!res.isValid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: res.error || 'Enter a valid phone number with complete required digits',
      });
    }
  }),
  address: z.string().optional(),
  gender: z.enum(['male', 'female']),
  preferredStyles: z.array(z.string()).optional(),
  measurementNotes: z.string().optional(),
  birthdate: z.string().optional(),
});

export type CustomerInput = z.infer<typeof customerSchema>;

export const MAX_SHOP_NAME_LENGTH = 60;
export const MAX_ORDER_AMOUNT = 999_999_999;

export function isValidOrderAmount(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= MAX_ORDER_AMOUNT;
}

export const onboardingSchema = z.object({
  shopName: z
    .string()
    .trim()
    .min(2, 'Shop name is too short')
    .max(MAX_SHOP_NAME_LENGTH, `Shop name must be ${MAX_SHOP_NAME_LENGTH} characters or less`),
  name: z.string().optional(),
  goal: z.string().optional(),
  businessMode: z.enum(['bespoke', 'rtw', 'hybrid']),
  weeklyCapacity: z.string().optional(),
  rtwSourcingMethod: z.enum(['in-house', 'wholesale', 'both']).optional(),
  monthlyRevenueTarget: z.number().optional(),
  teamSize: z.string().optional(),
  apprenticeNames: z.string().optional(),
  marketingOptIn: z.boolean().optional(),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const orderUnitSchema = z.object({
  key: z.string(),
  styleName: z.string(),
  details: z.string().min(1, 'Description is required'),
  totalBill: z.string().min(1, 'Total bill is required'),
  depositPaid: z.string(),
  dueDate: z.string(),
  assignedTo: z.string(),
  inspirationImages: z.array(z.string()),
  materialSuppliedBy: z.enum(['shop', 'customer']),
  materialCost: z.string(),
  otherCosts: z.string(),
});

export const newOrderBatchSchema = z.object({
  units: z.array(orderUnitSchema),
  priority: z.enum(['normal', 'urgent', 'rush']),
});

export type NewOrderBatchInput = z.infer<typeof newOrderBatchSchema>;
