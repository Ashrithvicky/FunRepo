import { z } from 'zod';

export const profileUpdateSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(30),
});

// Used by the API and the apps so both enforce the same rules.
export const STRONG_PASSWORD_RULE = /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,128}$/;
export const STRONG_PASSWORD_HINT = 'Min 8 characters with an uppercase letter, a number and one of !@#$%^&*';
export const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const newPasswordSchema = z.string().min(8).max(128).regex(/[A-Za-z]/).regex(/[0-9]/);

export const tenantApplicationSchema = z.strictObject({
  code: z.string().trim().min(20).max(100),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(5).max(50),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().regex(STRONG_PASSWORD_RULE),
  idType: z.string().trim().min(1).max(50),
  idDetail: z.string().trim().min(1).max(100),
});
