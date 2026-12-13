import { z } from 'zod';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  RESERVED_USERNAMES,
  USERNAME_MAX,
  USERNAME_MIN,
  isAvatarId,
  isTitleId,
} from '../shared/catalog';
import { isValidRecoveryCodeShape, normalizeRecoveryCode } from './security';

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN, `اسم المستخدم يجب ألا يقل عن ${USERNAME_MIN} أحرف.`)
  .max(USERNAME_MAX, `اسم المستخدم يجب ألا يزيد عن ${USERNAME_MAX} حرفًا.`)
  .regex(/^[\p{L}][\p{L}\p{N}_]*$/u, 'ابدأ بحرف؛ واستخدم الحروف والأرقام والشرطة السفلية فقط.')
  .refine((value) => !RESERVED_USERNAMES.has(value.toLowerCase()), 'اسم المستخدم هذا محجوز.');

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `كلمة المرور يجب ألا تقل عن ${PASSWORD_MIN} أحرف.`)
  .max(PASSWORD_MAX, `كلمة المرور يجب ألا تزيد عن ${PASSWORD_MAX} حرفًا.`)
  .refine((value) => /\p{L}/u.test(value) && /\d/.test(value), 'يجب أن تحتوي كلمة المرور على حرف ورقم.');

export const registerSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
});

export const ownerBootstrapSchema = z.object({
  password: passwordSchema,
});

export const adminRoleChangeSchema = z.object({
  role: z.enum(['student', 'teacher']),
  reason: z.string().trim().min(3, 'اكتب سببًا واضحًا (3 أحرف على الأقل).').max(500, 'السبب طويل جدًا.'),
});

export const createClassroomSchema = z.object({
  name: z.string().trim().min(2, 'اسم الصف يجب أن يكون حرفين على الأقل.').max(80, 'اسم الصف طويل جدًا.'),
});

export const addClassroomStudentSchema = z.object({
  username: usernameSchema,
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'أدخل اسم المستخدم.').max(USERNAME_MAX + 10),
  password: z.string().min(1, 'أدخل كلمة المرور.').max(PASSWORD_MAX),
});

export const recoverSchema = z.object({
  username: z.string().trim().min(1, 'أدخل اسم المستخدم.').max(USERNAME_MAX + 10),
  recoveryCode: z
    .string()
    .min(1, 'أدخل كود الاسترداد.')
    .transform(normalizeRecoveryCode)
    .refine(isValidRecoveryCodeShape, 'كود الاسترداد غير صالح.'),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'أدخل كلمة المرور الحالية.').max(PASSWORD_MAX),
  newPassword: passwordSchema,
});

export const regenerateRecoverySchema = z.object({
  password: z.string().min(1, 'أدخل كلمة المرور للمتابعة.').max(PASSWORD_MAX),
});

export const updateProfileSchema = z.object({
  avatar: z.string().refine(isAvatarId, 'اختر شخصية صالحة.').optional(),
  title: z.string().refine(isTitleId, 'اختر لقبًا صالحًا.').optional(),
});

export const updateSettingsSchema = z
  .object({
    language: z.enum(['ar', 'en']).optional(),
    soundEnabled: z.boolean().optional(),
    musicEnabled: z.boolean().optional(),
    reducedMotion: z.boolean().optional(),
    showOnline: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'اختر إعدادًا واحدًا على الأقل للتحديث.');

export const submitAnswerSchema = z.object({
  questionKey: z.string().trim().min(1, 'حدّد السؤال.').max(20),
  answer: z.string().trim().min(1, 'اكتب إجابتك أولًا.').max(80, 'الإجابة طويلة جدًا.'),
});

export const friendRequestSchema = z.object({
  username: usernameSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RecoverInput = z.infer<typeof recoverSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
