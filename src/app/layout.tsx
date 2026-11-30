import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/brand';
import '@fontsource-variable/dm-sans';
import './globals.css';

export const metadata: Metadata = {
  title: {default:APP_NAME,template:'%s · '+APP_NAME},
  applicationName: APP_NAME,
  description:'Find hospital care units, see verified bed reports, and contact admissions desks in Dhaka.',
  metadataBase:new URL(process.env.SITE_URL || 'http://localhost:3000'),
  robots:{index:false,follow:false},
  icons:{icon:'/bedline.svg'},
};

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
