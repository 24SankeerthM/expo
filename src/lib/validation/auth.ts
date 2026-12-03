import { z } from "zod";
import { SIGNUP_ROLES } from "@/lib/roles";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .regex(/[A-Za-z]/, "Include a letter")
    .regex(/[0-9]/, "Include a number"),
  displayName: z.string().trim().min(2, "Enter your name").max(100),
  role: z.enum(SIGNUP_ROLES),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;

export const magicLinkSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  // Only used if the email is new; ignored for existing accounts.
  role: z.enum(SIGNUP_ROLES).default("buyer"),
  displayName: z.string().trim().max(100).default(""),
});
