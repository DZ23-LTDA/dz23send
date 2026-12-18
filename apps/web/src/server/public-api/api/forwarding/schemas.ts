import { z } from "@hono/zod-openapi";

export const ForwardingDestinationSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  verifiedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});

export const ForwardingAliasDestinationSchema = ForwardingDestinationSchema;

export const ForwardingAliasSchema = z.object({
  id: z.string(),
  address: z.string().email(),
  enabled: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  destinations: z.array(ForwardingAliasDestinationSchema),
});

export type ForwardingDestinationResponse = z.infer<
  typeof ForwardingDestinationSchema
>;

export type ForwardingAliasResponse = z.infer<typeof ForwardingAliasSchema>;
