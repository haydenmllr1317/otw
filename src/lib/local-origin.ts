// Run before hydration so local aliases use the same cookie and callback host.
// Production does not emit this script. POST origin validation is unchanged.
export function localOriginScript(
  site: string,
  development: boolean,
): string | null {
  if (!development) return null;
  const target = new URL(site);
  if (
    target.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(target.hostname)
  )
    return null;
  return `(()=>{const target=new URL(${JSON.stringify(target.origin)});const current=new URL(window.location.href);if(current.protocol===target.protocol&&current.port===target.port&&["localhost","127.0.0.1"].includes(current.hostname)&&current.origin!==target.origin){target.pathname=current.pathname;target.search=current.search;target.hash=current.hash;window.location.replace(target.href);}})();`;
}
