// Only included in a direct checkout, e.g. GitHub Pages "Deploy from a branch".
// Keep generated URLs in memory, never in a saved lineup, invite or shared link.
(() => {
  if (!/^https?:$/.test(location.protocol)) return;
  const pending = new Map();
  const matches = path => /^assets\/cup26\/(?:(?:blue|red)-\d+|legacy-\d+-(?:home|away)|coach|final-\d+|memory-\d+-(?:home|away|front|side))\.webp$/.test(path);
  async function read(path) {
    const response = await fetch('./media/' + path.slice('assets/'.length) + '.b64');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const text = (await response.text()).trim();
    if (text.length > 4000000 || !text.startsWith('UklGR')) throw new Error('Unexpected artwork');
    const binary = atob(text);
    if (binary.slice(8,12) !== 'WEBP') throw new Error('Invalid WebP');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], {type: 'image/webp'}));
    try {
      const probe = new Image();
      probe.src = url;
      await probe.decode();
      return { url, dataUrl: 'data:image/webp;base64,' + text };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
  function load(path) {
    if (!matches(path)) throw new Error('Unknown artwork');
    if (!pending.has(path)) {
      pending.set(path, read(path).catch(error => { pending.delete(path); throw error; }));
    }
    return pending.get(path);
  }
  // A self-contained SVG displays in <img> but some browsers then block
  // canvas export. Extract only the bundled WebP for downloadable posters.
  async function preview(tile) {
    if(typeof tile!=='string' || !/^media\/pages\/[a-f0-9]{16}\.svg$/.test(tile))throw Error('Unknown preview');
    const response=await fetch('./'+tile,{redirect:'error'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const svg=await response.text();
    const payload=svg.length<=1000000 && svg.match(/xlink:href="(data:image\/webp;base64,UklGR[A-Za-z0-9+/=]+)"/);
    if(!payload)throw Error('Invalid preview');
    return payload[1];
  }
  window.LaoheSourcePhotos = {matches, load, preview};
})();
