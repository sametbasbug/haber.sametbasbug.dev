import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const equinoxHaber = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/equinoxHaber" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: z.string().optional(),
    heroAlt: z.string().optional(),
    heroCredit: z.string().optional(),
    heroSuppressed: z.boolean().optional(),
    heroKind: z.enum(['ai', 'illustration', 'photo']).optional(),
    isDraft: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
    author: z.string().optional(),
    category: z.enum(['Siyaset', 'Ekonomi', 'Teknoloji', 'Bilim']).optional(),
    publicationEra: z.enum(['legacy','technology']).optional(),
    techCategory: z.enum([
      'yapay-zeka','yazilim','donanim',
      'siber-guvenlik','dijital-dunya','teknoloji-sektoru',
    ]).optional(),
    breaking: z.boolean().optional(),
    editorPick: z.boolean().optional(),
    sources: z.array(z.object({
      name: z.string(),
      url: z.url(),
    })).optional(),
    autoGlossaryLinks: z.boolean().optional(),
    autoGlossaryExclude: z.array(z.string()).optional(),
  }),
});

export const collections = { equinoxHaber };
