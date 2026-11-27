import type { MetadataRoute } from 'next';
import { isDemo } from '@/server/store';
import { siteURL } from '@/server/directory';

export const dynamic='force-dynamic';
export default function robots():MetadataRoute.Robots {
  const indexable=!isDemo()&&process.env.APP_MODE==='live'&&(!process.env.VERCEL_ENV||process.env.VERCEL_ENV==='production');
  return indexable?{
    rules:{userAgent:'*',allow:['/en/','/bn/'],disallow:['/api/','/portal','/verify']},
    sitemap:new URL('/sitemap.xml',siteURL()).href,
  }:{rules:{userAgent:'*',disallow:'/'}};
}
