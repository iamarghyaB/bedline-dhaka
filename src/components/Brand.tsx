export function Brand({small = false}: {small?: boolean}) {
  return <span className={'brand'+(small?' small':'')}><span aria-hidden="true" className="brand-symbol"><i/><i/><i/><b/></span><span>Bedline<span className="brand-period">.</span></span></span>;
}
