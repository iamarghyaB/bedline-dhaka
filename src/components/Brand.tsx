import { APP_NAME } from '@/lib/brand';

export function Brand() {
  return <span className="brand"><span aria-hidden="true" className="brand-symbol"><i/><i/><i/><b/></span><span>{APP_NAME}</span></span>;
}
